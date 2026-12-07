import { once } from 'node:events';
import type { Response } from 'express';
import { AssistantError } from '@eventos/ai-core';
import { AiStreamEventSchema, type AiStreamEvent } from '@eventos/shared';

export function createAiStreamWriter(response: Response, signal: AbortSignal) {
  let bytes = 0;
  let done = false;
  return async (event: AiStreamEvent, requestSignal?: AbortSignal) => {
    const abort = requestSignal ? AbortSignal.any([signal, requestSignal]) : signal;
    abort.throwIfAborted();
    if (done || response.destroyed) throw new AssistantError('AI_CANCELLED');
    const value = AiStreamEventSchema.parse(event);
    const frame = `data: ${JSON.stringify(value)}\n\n`;
    if (value.type !== 'error' && value.type !== 'done') {
      bytes += Buffer.byteLength(frame);
      if (bytes > 512 * 1024) throw new AssistantError('AI_OUTPUT_TOO_LARGE');
    }
    done = value.type === 'done';
    if (!response.write(frame))
      await once(response, 'drain', {
        signal: AbortSignal.any([abort, AbortSignal.timeout(5000)]),
      });
  };
}

export function aiErrorMessage(error: unknown): string {
  const code = error instanceof AssistantError ? error.code : '';
  if (code === 'TIME_NEEDS_CLARIFICATION') return 'Upřesněte platné datum a jednoznačný čas v Europe/Prague.';
  if (code === 'AI_QUOTA_EXCEEDED') return 'Gemini dosáhlo kvóty API klíče. Zkuste to později.';
  if (code === 'AI_HTTP_503') return 'Model je dočasně nedostupný. Zkuste to později.';
  if (code === 'AI_NETWORK_OR_TIMEOUT') return 'Model neodpověděl včas nebo není dostupný. Zkuste to znovu.';
  if (code === 'TOOL_LIMIT')
    return 'V tomto dotazu zbývá příliš mnoho termínů k ověření. Zúžte hledané období a pokračujte v chatu.';
  if (code.startsWith('MCP_')) return 'Data aplikace se nepodařilo ověřit. Zkuste to znovu.';
  if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))
    return 'Požadavek byl přerušen nebo vypršel časový limit.';
  return 'Odpověď asistenta se nepodařilo dokončit. Zkuste to znovu.';
}
