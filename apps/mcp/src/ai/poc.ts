#!/usr/bin/env node
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GeminiProvider } from './gemini-provider.js';
import { connectLocalMcp } from './mcp-read-tools.js';
import { runReadAssistant } from './read-assistant.js';
import { AssistantError } from './types.js';

/** CLI only. No public endpoint, chat persistence or write tools are registered by this PoC. */
export async function main() {
  const message = process.argv.slice(2).join(' ').trim();
  if (!message || message.length > 4000) throw new AssistantError('INVALID_MESSAGE');
  if (process.env.AI_PROVIDER !== 'google') throw new AssistantError('UNSUPPORTED_AI_PROVIDER');
  const provider = new GeminiProvider({
    apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '',
    model: process.env.AI_MODEL ?? '',
  });
  const mcp = await connectLocalMcp(process.env, fileURLToPath(new URL('../server.js', import.meta.url)));
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  try {
    const result = await runReadAssistant({ message, provider, tools: mcp.tools, signal: controller.signal });
    console.log(JSON.stringify({ mode: 'LOCAL_STDIO_POC', model: process.env.AI_MODEL, ...result }, null, 2));
  } finally {
    process.removeListener('SIGINT', cancel);
    await mcp.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(`[eventos-ai-poc] ${error instanceof AssistantError ? error.code : 'POC_FAILED'}`);
    process.exitCode = 1;
  });
