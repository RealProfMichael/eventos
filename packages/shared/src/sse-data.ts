/**
 * Read the data fields of a bounded SSE stream. Protocol validation and terminal
 * events belong to the caller. Always release the reader, even on an early return.
 */
export async function* readSseData(
  response: Response,
  signal: AbortSignal,
  maxBytes: number,
  createError: (reason: 'invalid' | 'too-large') => Error,
): AsyncGenerator<string> {
  const reader = response.body?.getReader();
  if (!reader) throw createError('invalid');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let data: string[] = [];
  let bytes = 0;
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw createError('too-large');
      pending += decoder.decode(chunk.value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (line === '') {
          if (data.length) {
            yield data.join('\n');
            data = [];
          }
        } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    pending += decoder.decode();
    if (pending.trim() || data.length) throw createError('invalid');
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
