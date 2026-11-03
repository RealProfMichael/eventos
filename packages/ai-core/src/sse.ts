import { AssistantError } from './types.js';

/** Parse bounded SSE JSON records, including split UTF-8 and CRLF. Always release the upstream body. */
export async function* readSseJson(
  response: Response,
  signal: AbortSignal,
  maxBytes = 256 * 1024,
): AsyncGenerator<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new AssistantError('AI_INVALID_RESPONSE');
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
      if (bytes > maxBytes) throw new AssistantError('AI_RESPONSE_TOO_LARGE');
      pending += decoder.decode(chunk.value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (line === '') {
          if (data.length) {
            yield JSON.parse(data.join('\n')) as unknown;
            data = [];
          }
        } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    pending += decoder.decode();
    if (pending.trim() || data.length) throw new AssistantError('AI_INVALID_RESPONSE');
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
