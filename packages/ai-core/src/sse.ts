import { readSseData } from '@eventos/shared';
import { AssistantError } from './types.js';

/** Parse the JSON records sent by the upstream model. */
export async function* readSseJson(
  response: Response,
  signal: AbortSignal,
  maxBytes = 256 * 1024,
): AsyncGenerator<unknown> {
  for await (const data of readSseData(
    response,
    signal,
    maxBytes,
    (reason) => new AssistantError(reason === 'too-large' ? 'AI_RESPONSE_TOO_LARGE' : 'AI_INVALID_RESPONSE'),
  )) {
    yield JSON.parse(data) as unknown;
  }
}
