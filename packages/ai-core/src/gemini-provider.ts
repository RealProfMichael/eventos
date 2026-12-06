import { z } from 'zod';
import {
  AssistantError,
  type LlmProvider,
  type ReadTool,
  type ToolCall,
  type ToolReply,
  type HistoryMessage,
} from './types.js';
import { readSseJson } from './sse.js';

const CallSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1),
    args: z.record(z.unknown()).default({}),
  })
  .passthrough();
// Preserve complete model parts, including thoughtSignature and call IDs, on subsequent turns.
const ContentSchema = z
  .object({
    role: z.literal('model'),
    parts: z
      .array(
        z
          .object({
            text: z.string().optional(),
            thought: z.boolean().optional(),
            functionCall: CallSchema.optional(),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();
const ResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: ContentSchema,
        finishReason: z.literal('STOP'),
      }),
    )
    .length(1),
});

/** Small REST adapter; no provider SDK dependency or provider-specific logic in the agent. */
export class GeminiProvider implements LlmProvider {
  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
      fetch?: typeof fetch;
      timeoutMs?: number;
    },
  ) {
    if (!config.apiKey.trim()) throw new AssistantError('MISSING_AI_KEY');
    if (!/^gemini-[a-z0-9.-]+$/.test(config.model)) throw new AssistantError('INVALID_AI_MODEL');
    if (
      config.timeoutMs !== undefined &&
      (!Number.isInteger(config.timeoutMs) || config.timeoutMs < 1 || config.timeoutMs > 120_000)
    )
      throw new AssistantError('INVALID_AI_PROVIDER_TIMEOUT');
  }

  createSession(input: {
    message: string;
    system: string;
    tools: ReadTool[];
    history?: readonly HistoryMessage[];
  }) {
    const contents: unknown[] = [
      ...(input.history ?? []).map(({ role, text }) => ({ role, parts: [{ text }] })),
      { role: 'user', parts: [{ text: input.message }] },
    ];
    let pending: ToolCall[] = [];
    return {
      next: async (replies: ToolReply[], signal: AbortSignal, onText?: (delta: string) => Promise<void>) => {
        if (
          replies.length !== pending.length ||
          replies.some((r, i) => r.name !== pending[i].name || r.id !== pending[i].id)
        )
          throw new AssistantError('INVALID_TOOL_REPLIES');
        if (replies.length)
          contents.push({
            role: 'user',
            parts: replies.map(({ id, name, result }) => ({
              functionResponse: { ...(id ? { id } : {}), name, response: { result } },
            })),
          });
        let response: Response;
        const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(this.config.timeoutMs ?? 40_000)]);
        try {
          response = await (this.config.fetch ?? fetch)(
            `https://generativelanguage.googleapis.com/v1beta/models/${this.config.model}:${onText ? 'streamGenerateContent?alt=sse' : 'generateContent'}`,
            {
              method: 'POST',
              redirect: 'error',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.config.apiKey },
              signal: requestSignal,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: input.system }] },
                contents,
                tools: [
                  {
                    functionDeclarations: input.tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      parametersJsonSchema: tool.inputSchema,
                    })),
                  },
                ],
                toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
                generationConfig: { candidateCount: 1, maxOutputTokens: 2048 },
              }),
            },
          );
        } catch {
          throw new AssistantError(signal.aborted ? 'AI_CANCELLED' : 'AI_NETWORK_OR_TIMEOUT');
        }
        if (!response.ok) {
          await response.body?.cancel();
          // Do not retry billable requests automatically, or log provider error bodies.
          throw new AssistantError(
            response.status === 429 ? 'AI_QUOTA_EXCEEDED' : `AI_HTTP_${response.status}`,
          );
        }
        try {
          if (onText) {
            const parts: z.infer<typeof ContentSchema>['parts'] = [];
            let stopped = false;
            for await (const raw of readSseJson(response, requestSignal)) {
              const chunk = z
                .object({
                  candidates: z
                    .array(
                      z.object({
                        content: ContentSchema.partial().optional(),
                        finishReason: z.string().optional(),
                      }),
                    )
                    .length(1),
                })
                .parse(raw);
              const candidate = chunk.candidates[0];
              if (stopped) throw new AssistantError('AI_INVALID_RESPONSE');
              if (candidate.finishReason && candidate.finishReason !== 'STOP')
                throw new AssistantError('AI_INVALID_RESPONSE');
              for (const part of candidate.content?.parts ?? []) {
                parts.push(part);
                if (!part.thought && part.text) await onText(part.text);
              }
              stopped = candidate.finishReason === 'STOP';
            }
            if (!stopped || !parts.length) throw new AssistantError('AI_INVALID_RESPONSE');
            contents.push({ role: 'model', parts });
            pending = parts.flatMap((part) => (part.functionCall ? [part.functionCall] : []));
            return {
              calls: pending,
              text: parts
                .filter((part) => !part.thought)
                .map((part) => part.text ?? '')
                .join(''),
            };
          }
          const reader = response.body?.getReader();
          if (!reader) throw new Error('body');
          const chunks: Uint8Array[] = [];
          let size = 0;
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 256 * 1024) {
              await reader.cancel();
              throw new AssistantError('AI_RESPONSE_TOO_LARGE');
            }
            chunks.push(value);
          }
          const data = ResponseSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          const content = data.candidates[0].content;
          contents.push(content);
          pending = content.parts.flatMap((part) =>
            part.functionCall
              ? [
                  {
                    ...part.functionCall,
                    args: part.functionCall.args,
                  },
                ]
              : [],
          );
          return {
            calls: pending,
            text: content.parts
              .filter((part) => !part.thought)
              .map((part) => part.text ?? '')
              .join(''),
          };
        } catch (error) {
          if (requestSignal.aborted) throw requestSignal.reason;
          if (error instanceof AssistantError) throw error;
          throw new AssistantError('AI_INVALID_RESPONSE');
        }
      },
    };
  }
}
