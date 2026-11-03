import { describe, expect, it, vi } from 'vitest';
import { GeminiProvider } from './gemini-provider.js';
import { readSseJson } from './sse.js';

const input = { message: 'Budovy?', system: 'Čti data.', tools: [] };
const candidate = (parts: unknown[], finishReason?: string) => ({
  candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }],
});
function stream(records: unknown[], split = false) {
  const text = records.map((record) => `data: ${JSON.stringify(record)}\r\n\r\n`).join('');
  const bytes = new TextEncoder().encode(text);
  return new Response(
    new ReadableStream({
      start(controller) {
        if (split) for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        else controller.enqueue(bytes);
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}

describe('native Gemini streaming', () => {
  it('bounds a pending provider request without aborting the caller or retrying', async () => {
    let providerSignal: AbortSignal | undefined;
    const fetcher = vi.fn<typeof fetch>((_url, init) => {
      providerSignal = init!.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        providerSignal!.addEventListener('abort', () => reject(providerSignal!.reason), { once: true });
      });
    });
    const caller = new AbortController();
    const provider = new GeminiProvider({
      apiKey: 'key',
      model: 'gemini-test',
      fetch: fetcher,
      timeoutMs: 25,
    });
    await expect(provider.createSession(input).next([], caller.signal)).rejects.toThrow(
      'AI_NETWORK_OR_TIMEOUT',
    );
    expect(providerSignal!.aborted).toBe(true);
    expect(caller.signal.aborted).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('respects caller cancellation before the provider deadline', async () => {
    const fetcher = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true });
        }),
    );
    const caller = new AbortController();
    const provider = new GeminiProvider({ apiKey: 'key', model: 'gemini-test', fetch: fetcher });
    const pending = provider.createSession(input).next([], caller.signal);
    caller.abort();
    await expect(pending).rejects.toThrow('AI_CANCELLED');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(() => new GeminiProvider({ apiKey: 'key', model: 'gemini-test', timeoutMs: 0 })).toThrow(
      'INVALID_AI_PROVIDER_TIMEOUT',
    );
  });

  it('streams Unicode deltas before the final turn and preserves signed calls', async () => {
    const deltas: string[] = [];
    const call = {
      functionCall: { id: 'fc-1', name: 'list_buildings', args: {} },
      thoughtSignature: 'opaque',
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(stream([candidate([call], 'STOP')]))
      .mockResolvedValueOnce(
        stream(
          [
            candidate([{ thought: true, text: 'hidden' }]),
            candidate([{ text: 'Učebna ' }]),
            candidate([{ text: 'Ž' }], 'STOP'),
          ],
          true,
        ),
      );
    const session = new GeminiProvider({
      apiKey: 'secret',
      model: 'gemini-test',
      fetch: fetcher,
    }).createSession(input);
    const turn = await session.next([], AbortSignal.timeout(5000), async (text) => {
      deltas.push(text);
    });
    expect(turn.calls[0].id).toBe('fc-1');
    const result = await session.next(
      [{ ...turn.calls[0], result: [] }],
      AbortSignal.timeout(5000),
      async (text) => {
        deltas.push(text);
      },
    );
    expect(deltas).toEqual(['Učebna ', 'Ž']);
    expect(result.text).toBe('Učebna Ž');
    expect(String(fetcher.mock.calls[0][0])).toContain(':streamGenerateContent?alt=sse');
    expect(JSON.parse(fetcher.mock.calls[1][1]!.body as string).contents[1].parts).toEqual([call]);
  });

  it.each([
    [candidate([{ text: 'unfinished' }])],
    [candidate([{ text: 'blocked' }], 'SAFETY')],
    [{ candidates: [] }],
  ])('rejects incomplete or blocked generation', async (records) => {
    const provider = new GeminiProvider({
      apiKey: 'key',
      model: 'gemini-test',
      fetch: vi.fn().mockResolvedValue(stream([records])),
    });
    await expect(
      provider.createSession(input).next([], AbortSignal.timeout(1000), async () => undefined),
    ).rejects.toThrow('AI_INVALID_RESPONSE');
  });

  it('does not accept an unterminated SSE record', async () => {
    const consume = async () => {
      for await (const _ of readSseJson(new Response('data: {}'), AbortSignal.timeout(1000))) {
        /* consume */
      }
    };
    await expect(consume()).rejects.toThrow('AI_INVALID_RESPONSE');
  });

  it('cancels an upstream body on abort', async () => {
    const cancelled = vi.fn();
    const response = new Response(new ReadableStream({ cancel: cancelled }));
    const controller = new AbortController();
    const consume = async () => {
      for await (const _ of readSseJson(response, controller.signal)) {
        /* consume */
      }
    };
    const pending = consume();
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it('bounds bytes and cancels a body when the request deadline expires', async () => {
    const consume = async (response: Response, signal: AbortSignal) => {
      for await (const _ of readSseJson(response, signal)) {
        /* consume */
      }
    };
    await expect(
      consume(new Response('x'.repeat(256 * 1024 + 1)), AbortSignal.timeout(1000)),
    ).rejects.toThrow('AI_RESPONSE_TOO_LARGE');
    const cancelled = vi.fn();
    await expect(
      consume(new Response(new ReadableStream({ cancel: cancelled })), AbortSignal.timeout(10)),
    ).rejects.toThrow();
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
