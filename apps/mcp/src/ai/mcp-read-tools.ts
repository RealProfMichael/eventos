import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { READ_TOOL_NAMES } from './read-assistant.js';
import { AssistantError, type ReadTools, type ToolCall } from './types.js';

export class McpReadTools implements ReadTools {
  constructor(private readonly client: Client) {}

  async list(signal: AbortSignal) {
    const { tools, nextCursor } = await this.client.listTools({}, { signal, timeout: 15_000 });
    if (nextCursor) throw new AssistantError('MCP_TOOL_LIST_INCOMPLETE');
    return tools
      .filter((tool) => READ_TOOL_NAMES.has(tool.name))
      .map((tool) => ({
        name: tool.name,
        description: tool.description ?? tool.name,
        inputSchema: tool.inputSchema,
      }));
  }

  async call(call: ToolCall, signal: AbortSignal) {
    if (!READ_TOOL_NAMES.has(call.name)) throw new AssistantError('TOOL_NOT_ALLOWED');
    const result = await this.client
      .callTool({ name: call.name, arguments: call.args }, undefined, {
        signal,
        timeout: 15_000,
      })
      .catch(() => {
        throw new AssistantError('MCP_TOOL_FAILED');
      });
    if (result.isError || !Array.isArray(result.content) || result.content.length !== 1)
      throw new AssistantError('MCP_TOOL_FAILED');
    const content = result.content[0];
    if (content.type !== 'text' || typeof content.text !== 'string')
      throw new AssistantError('MCP_INVALID_RESULT');
    if (Buffer.byteLength(content.text, 'utf8') > 128 * 1024)
      throw new AssistantError('TOOL_RESULT_TOO_LARGE');
    try {
      return JSON.parse(content.text) as unknown;
    } catch {
      throw new AssistantError('MCP_INVALID_RESULT');
    }
  }
}

/** Never forward the parent .env (DB credentials / LLM key) to the MCP process. */
export function stdioEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  const keys = [
    'PATH',
    'Path',
    'SYSTEMROOT',
    'SystemRoot',
    'WINDIR',
    'HOME',
    'USERPROFILE',
    'TEMP',
    'TMP',
    'EVENTOS_API_URL',
    'EVENTOS_TOKEN',
  ];
  return Object.fromEntries(keys.flatMap((key) => (env[key] ? [[key, env[key]!]] : [])));
}

export async function connectLocalMcp(env: NodeJS.ProcessEnv, serverPath: string) {
  if (!env.EVENTOS_TOKEN?.trim()) throw new AssistantError('MISSING_EVENTOS_TOKEN');
  const client = new Client({ name: 'eventos-ai-poc', version: '0.1.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: stdioEnvironment(env),
    stderr: 'pipe',
    maxBufferSize: 1024 * 1024,
  });
  // Drain without logging: child SDK/API errors may contain private data.
  transport.stderr?.on('data', () => undefined);
  try {
    await client.connect(transport, { timeout: 15_000 });
    return { tools: new McpReadTools(client), close: () => client.close() };
  } catch {
    await transport.close();
    throw new AssistantError('MCP_CONNECT_FAILED');
  }
}
