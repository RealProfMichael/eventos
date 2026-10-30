// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiStreamEvent } from '@eventos/shared';
import { tokenStorage } from '@/lib/api';
import { streamAiChat } from './chat-stream';

const id = '11111111-1111-4111-8111-111111111111';
const done = { type: 'done', conversationId: id };
const encode = (value: unknown) => `data: ${JSON.stringify(value)}\r\n\r\n`;
function response(text: string, split = false) {
  return new Response(
    new ReadableStream({
      start(controller) {
        const bytes = new TextEncoder().encode(text);
        if (split) for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        else controller.enqueue(bytes);
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );
}
beforeEach(() => tokenStorage.set('private-user-token'));
afterEach(() => {
  vi.unstubAllGlobals();
  tokenStorage.clear();
});
const options = (onEvent: (event: AiStreamEvent) => void = () => undefined) => ({
  token: 'private-user-token',
  signal: new AbortController().signal,
  onEvent,
});

describe('browser chat transport', () => {
  it('decodes split UTF-8 and CRLF records and sends only the user token', async () => {
    const events: AiStreamEvent[] = [];
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        response(': heartbeat\r\n\r\n' + encode({ type: 'text', delta: 'Učebna Ž' }) + encode(done), true),
      );
    vi.stubGlobal('fetch', fetcher);
    await streamAiChat(
      { message: '  Budovy?  ' },
      options((event) => events.push(event)),
    );
    expect(events).toEqual([{ type: 'text', delta: 'Učebna Ž' }, done]);
    expect(fetcher.mock.calls[0][0]).toBe('/api/ai/chat');
    expect(fetcher.mock.calls[0][1].headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer private-user-token',
    });
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ message: 'Budovy?' });
  });

  it.each([
    encode({ type: 'text', delta: 'partial' }),
    'data: {"type":"done"}',
    'data: invalid\n\n',
    encode({ type: 'unknown' }),
    encode({ type: 'done', conversationId: 'not-a-uuid' }),
  ])('rejects a malformed or incomplete stream without accepting success: %s', async (text) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(text)));
    await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.toThrow();
  });

  it('handles errors followed by done and cancels a response left open after done', async () => {
    const events: AiStreamEvent[] = [];
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(encode({ type: 'error', message: 'Kvóta' }) + encode(done)),
        );
      },
      cancel,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(body, { headers: { 'content-type': 'text/event-stream' } })),
    );
    await streamAiChat(
      { message: 'Budovy?' },
      options((event) => events.push(event)),
    );
    expect(events.map((event) => event.type)).toEqual(['error', 'done']);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('cancels an unread stream when the user stops', async () => {
    const cancel = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(new ReadableStream({ cancel }), { headers: { 'content-type': 'text/event-stream' } }),
        ),
    );
    const controller = new AbortController();
    const pending = streamAiChat({ message: 'Budovy?' }, { ...options(), signal: controller.signal });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('limits received bytes and rejects HTML instead of an event stream', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response('x'.repeat(520 * 1024 + 1)))
      .mockResolvedValueOnce(new Response('<html>private upstream body</html>'));
    vi.stubGlobal('fetch', fetcher);
    await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.toThrow();
    await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.toThrow();
  });

  it('sanitizes HTTP errors and expires only the matching authentication session', async () => {
    const unauthorized = vi.fn();
    window.addEventListener('eventos:unauthorized', unauthorized);
    try {
      const fetcher = vi
        .fn()
        .mockImplementation(() => Promise.resolve(new Response('secret provider body', { status: 401 })));
      vi.stubGlobal('fetch', fetcher);
      await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.toMatchObject({ status: 401 });
      expect(unauthorized).toHaveBeenCalledOnce();
      tokenStorage.set('new-session-token');
      await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.toThrow('Přihlášení');
      expect(unauthorized).toHaveBeenCalledOnce();
      fetcher.mockResolvedValueOnce(new Response('secret provider body', { status: 503 }));
      await expect(streamAiChat({ message: 'Budovy?' }, options())).rejects.not.toThrow('secret');
    } finally {
      window.removeEventListener('eventos:unauthorized', unauthorized);
    }
  });
});
