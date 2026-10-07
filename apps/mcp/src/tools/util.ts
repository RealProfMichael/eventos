import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** Vrátí data jako textový JSON výsledek nástroje (LLM ho umí dobře číst). */
export function jsonResult(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

export function errorResult(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}
