// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, tokenStorage } from '@/lib/api';
import type { ChatStreamOptions, ChatTransport } from './chat-stream';
import { useAiChat } from './useAiChat';

const id = '11111111-1111-4111-8111-111111111111';
beforeEach(() => tokenStorage.set('user-token'));
afterEach(() => {
  cleanup();
  tokenStorage.clear();
});

describe('chat lifecycle', () => {
  it('appends deltas, prevents double submission and carries the server conversation ID', async () => {
    let finish: () => void = () => undefined;
    let callbacks: ChatStreamOptions;
    const transport = vi.fn<ChatTransport>().mockImplementation((_body, options) => {
      callbacks = options;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const { result } = renderHook(() => useAiChat(transport));
    act(() => {
      void result.current.send('Budovy?');
      void result.current.send('Duplicate');
    });
    expect(transport).toHaveBeenCalledOnce();
    expect(result.current.busy).toBe(true);
    act(() => {
      callbacks.onEvent({ type: 'text', delta: 'Budova ' });
      callbacks.onEvent({ type: 'tool', name: 'list_buildings', result: [] });
      callbacks.onEvent({ type: 'text', delta: 'J' });
      callbacks.onEvent({ type: 'done', conversationId: id });
    });
    expect(result.current.messages[1].text).toBe('Budova J');
    expect(result.current.messages[1].tools).toHaveLength(1);
    await act(async () => finish());
    expect(result.current.messages[1].outcome).toBe('complete');
    act(() => {
      void result.current.send('A další?');
    });
    expect(transport.mock.calls[1][0]).toEqual({ message: 'A další?', conversationId: id });
    await act(async () => finish());
  });

  it('keeps partial text marked as cancelled and aborts on unmount', async () => {
    const signals: AbortSignal[] = [];
    const transport: ChatTransport = async (_body, options) => {
      signals.push(options.signal);
      options.onEvent({ type: 'text', delta: 'Částečná odpověď' });
      await new Promise<void>((_resolve, reject) =>
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }),
      );
    };
    const { result, unmount } = renderHook(() => useAiChat(transport));
    act(() => {
      void result.current.send('Budovy?');
    });
    act(() => result.current.stop());
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(result.current.messages[1]).toMatchObject({ text: 'Částečná odpověď', outcome: 'cancelled' });
    act(() => {
      void result.current.send('Další');
    });
    unmount();
    expect(signals[1].aborted).toBe(true);
  });

  it('ignores events from a cancelled old conversation after reset', async () => {
    const options: ChatStreamOptions[] = [];
    const transport: ChatTransport = async (_body, value) => {
      options.push(value);
      await new Promise<void>((resolve) =>
        value.signal.addEventListener('abort', () => resolve(), { once: true }),
      );
    };
    const { result } = renderHook(() => useAiChat(transport));
    act(() => {
      void result.current.send('První');
    });
    act(() => result.current.reset());
    act(() => {
      options[0].onEvent({ type: 'text', delta: 'Stará soukromá odpověď' });
      options[0].onEvent({ type: 'done', conversationId: id });
      void result.current.send('Nová');
    });
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[0].text).toBe('Nová');
    expect(result.current.messages[1].text).toBe('');
    expect(options[1].signal.aborted).toBe(false);
  });

  it('does not treat error followed by done as a successful answer', async () => {
    const transport: ChatTransport = async (_body, options) => {
      options.onEvent({ type: 'error', message: 'Provider dosáhl kvóty.' });
      options.onEvent({ type: 'done', conversationId: id });
    };
    const { result } = renderHook(() => useAiChat(transport));
    await act(async () => result.current.send('Budovy?'));
    expect(result.current.messages[1]).toMatchObject({ outcome: 'error', error: 'Provider dosáhl kvóty.' });
    expect(result.current.busy).toBe(false);
  });

  it('shows actionable HTTP errors without leaking arbitrary exceptions', async () => {
    const transport = vi
      .fn<ChatTransport>()
      .mockRejectedValueOnce(new ApiError(404, 'Konverzace vypršela.'))
      .mockRejectedValueOnce(new Error('secret token and private upstream URL'));
    const { result } = renderHook(() => useAiChat(transport));
    await act(async () => result.current.send('Budovy?'));
    expect(result.current.messages[1].error).toBe('Konverzace vypršela.');
    await act(async () => result.current.send('Znovu'));
    expect(result.current.messages[3].error).not.toContain('secret');
  });
});
