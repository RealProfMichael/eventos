import {
  AiChatRequestSchema,
  AiStreamEventSchema,
  type AiChatRequest,
  type AiStreamEvent,
} from '@eventos/shared';
import { ApiError, tokenStorage } from '@/lib/api';

export interface ChatStreamOptions {
  token: string | null;
  signal: AbortSignal;
  onEvent: (event: AiStreamEvent) => void;
}
export type ChatTransport = (body: AiChatRequest, options: ChatStreamOptions) => Promise<void>;

const httpMessages: Record<number, string> = {
  400: 'Zpráva není platná. Zkontrolujte její délku a začněte případně nový rozhovor.',
  401: 'Přihlášení vypršelo. Přihlaste se znovu.',
  403: 'K asistentovi nemáte oprávnění.',
  404: 'Konverzace vypršela nebo není dostupná. Začněte nový rozhovor.',
  409: 'Předchozí odpověď ještě probíhá. Počkejte na její dokončení.',
  429: 'Asistent je nyní vytížený. Zkuste to později.',
  503: 'AI zatím není dostupná. Zkontrolujte konfiguraci backendu.',
};
const invalidStream = () => new Error('Odpověď asistenta se nedokončila nebo má neplatný formát.');

/** Browser transport for the existing EventOS contract, not the AI SDK UI-message protocol. */
export const streamAiChat: ChatTransport = async (input, options) => {
  const body = AiChatRequestSchema.parse(input);
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(125_000)]);
  signal.throwIfAborted();
  if (!options.token) {
    window.dispatchEvent(new Event('eventos:unauthorized'));
    throw new ApiError(401, httpMessages[401]);
  }
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${options.token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401 && tokenStorage.get() === options.token)
      window.dispatchEvent(new Event('eventos:unauthorized'));
    throw new ApiError(
      response.status,
      httpMessages[response.status] ?? 'Asistent je nyní nedostupný. Zkuste to znovu.',
    );
  }
  if (response.headers.get('content-type')?.split(';')[0].trim() !== 'text/event-stream') {
    await response.body?.cancel();
    throw invalidStream();
  }
  const reader = response.body?.getReader();
  if (!reader) throw invalidStream();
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
      if (bytes > 520 * 1024) throw invalidStream();
      pending += decoder.decode(chunk.value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (line === '' && data.length) {
          let event: AiStreamEvent;
          try {
            event = AiStreamEventSchema.parse(JSON.parse(data.join('\n')));
          } catch {
            throw invalidStream();
          }
          data = [];
          if (
            event.type === 'done' &&
            !AiChatRequestSchema.shape.conversationId.safeParse(event.conversationId).success
          )
            throw invalidStream();
          options.onEvent(event);
          // done is terminal even if a proxy leaves the HTTP response open.
          if (event.type === 'done') return;
        } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    throw invalidStream();
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
};
