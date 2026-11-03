import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { describe, it, expect, vi } from 'vitest';
import { createAiStreamWriter, aiErrorMessage } from './ai-stream';

describe('AI SSE writer', () => {
  it('reserves error/done after output overflow and refuses events after done', async () => {
    const write = vi.fn(() => true);
    const emit = createAiStreamWriter(
      { destroyed: false, write } as unknown as Response,
      AbortSignal.timeout(1000),
    );
    await expect(emit({ type: 'text', delta: 'x'.repeat(512 * 1024) })).rejects.toThrow(
      'AI_OUTPUT_TOO_LARGE',
    );
    await emit({ type: 'error', message: 'Odpověď se nepodařilo dokončit.' });
    await emit({ type: 'done', conversationId: 'test' });
    await expect(emit({ type: 'text', delta: 'late' })).rejects.toThrow('AI_CANCELLED');
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('aborts pending backpressure without leaking event listeners', async () => {
    const controller = new AbortController();
    const response = Object.assign(new EventEmitter(), { destroyed: false, write: () => false });
    const emit = createAiStreamWriter(response as unknown as Response, controller.signal);
    const pending = emit({ type: 'text', delta: 'waiting' });
    expect(response.listenerCount('drain')).toBe(1);
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(response.listenerCount('drain')).toBe(0);
  });

  it('never exposes raw upstream credentials or exception text', () => {
    expect(aiErrorMessage(new Error('https://upstream/?key=secret Bearer token'))).not.toContain('secret');
    expect(aiErrorMessage(new Error('private stack'))).not.toContain('private stack');
  });

  it('uses the AI request deadline while the connected client stops reading', async () => {
    const request = new AbortController();
    const response = Object.assign(new EventEmitter(), { destroyed: false, write: () => false });
    const emit = createAiStreamWriter(response as unknown as Response, new AbortController().signal);
    const pending = emit({ type: 'text', delta: 'waiting' }, request.signal);
    expect(response.listenerCount('drain')).toBe(1);
    request.abort(new DOMException('AI deadline', 'TimeoutError'));
    await expect(pending).rejects.toThrow();
    expect(response.listenerCount('drain')).toBe(0);
    expect(response.listenerCount('error')).toBe(0);
  });

  it('bounds terminal event delivery even without a request deadline', async () => {
    // AbortSignal.timeout uses native timers; stub its signal instead of waiting five seconds.
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    try {
      const response = Object.assign(new EventEmitter(), { destroyed: false, write: () => false });
      const emit = createAiStreamWriter(response as unknown as Response, new AbortController().signal);
      const pending = emit({ type: 'error', message: 'Požadavek se nepodařilo dokončit.' });
      expect(timeout).toHaveBeenCalledWith(5000);
      deadline.abort(new DOMException('Slow client', 'TimeoutError'));
      await expect(pending).rejects.toThrow();
      expect(response.listenerCount('drain')).toBe(0);
    } finally {
      timeout.mockRestore();
    }
  });
});
