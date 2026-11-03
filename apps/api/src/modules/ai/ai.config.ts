import { z } from 'zod';
import { GeminiProvider, type LlmProvider } from '@eventos/ai-core';

const ConfigSchema = z.object({
  provider: z.literal('google'),
  model: z.string().regex(/^gemini-[a-z0-9.-]+$/),
  mcpUrl: z.string().url(),
  timeoutMs: z.coerce.number().int().min(1000).max(120_000),
  providerTimeoutMs: z.coerce.number().int().min(1000).max(120_000),
  maxSteps: z.coerce.number().int().min(1).max(8),
  maxCalls: z.coerce.number().int().min(1).max(16),
  maxConcurrent: z.coerce.number().int().min(1).max(16),
});
export type AiConfig = z.infer<typeof ConfigSchema>;
export interface AiRuntime {
  config: AiConfig;
  configured: boolean;
  createProvider(): LlmProvider;
}
export const AI_RUNTIME = Symbol('AI_RUNTIME');

export function createAiRuntime(env: NodeJS.ProcessEnv = process.env): AiRuntime {
  const result = ConfigSchema.safeParse({
    provider: env.AI_PROVIDER ?? 'google',
    model: env.AI_MODEL || 'gemini-3.5-flash-lite',
    mcpUrl: env.MCP_URL ?? 'http://localhost:3001/mcp',
    timeoutMs: env.AI_TIMEOUT_MS ?? 60_000,
    providerTimeoutMs: env.AI_PROVIDER_TIMEOUT_MS ?? 40_000,
    maxSteps: env.AI_MAX_STEPS ?? 4,
    maxCalls: env.AI_MAX_TOOL_CALLS ?? 8,
    maxConcurrent: env.AI_MAX_CONCURRENT ?? 4,
  });
  if (!result.success) throw new Error('Neplatná konfigurace AI. Zkontrolujte apps/api/.env.');
  const url = new URL(result.data.mcpUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('Neplatná adresa MCP.');
  const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ?? '';
  return {
    config: result.data,
    configured: apiKey.length > 0,
    createProvider: () =>
      new GeminiProvider({
        apiKey,
        model: result.data.model,
        timeoutMs: Math.min(result.data.providerTimeoutMs, result.data.timeoutMs),
      }),
  };
}
