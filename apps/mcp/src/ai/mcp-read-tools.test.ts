import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpReadTools, connectLocalMcp } from './mcp-read-tools.js';

const signal = AbortSignal.timeout(10_000);
const call = { name: 'list_buildings', args: {} };
function setup(result: unknown) {
  const callTool = vi.fn().mockResolvedValue(result);
  const listTools = vi.fn();
  return { callTool, listTools, tools: new McpReadTools({ callTool, listTools } as unknown as Client) };
}

describe('MCP read adapter', () => {
  it('allows only known reads even if a future MCP server advertises write tools', async () => {
    const test = setup({ content: [{ type: 'text', text: '[]' }] });
    test.listTools.mockResolvedValue({
      tools: [
        { name: 'list_buildings', inputSchema: { type: 'object' } },
        { name: 'create_event', inputSchema: { type: 'object' } },
      ],
    });
    expect((await test.tools.list(signal)).map((tool) => tool.name)).toEqual(['list_buildings']);
    await expect(test.tools.call({ name: 'create_event', args: {} }, signal)).rejects.toThrow(
      'TOOL_NOT_ALLOWED',
    );
    expect(test.callTool).not.toHaveBeenCalled();
    expect(await test.tools.call(call, signal)).toEqual([]);
  });

  it.each([{ content: [{ type: 'text', text: '[]' }], isError: true }, { content: [] }])(
    'rejects failed or empty MCP results',
    async (result) => {
      await expect(setup(result).tools.call(call, signal)).rejects.toThrow('MCP_TOOL_FAILED');
    },
  );

  it('rejects non-JSON data and bounds bytes before parsing', async () => {
    await expect(
      setup({ content: [{ type: 'text', text: 'not-json' }] }).tools.call(call, signal),
    ).rejects.toThrow('MCP_INVALID_RESULT');
    await expect(
      setup({ content: [{ type: 'text', text: 'x'.repeat(128 * 1024 + 1) }] }).tools.call(call, signal),
    ).rejects.toThrow('TOOL_RESULT_TOO_LARGE');
    const test = setup({});
    test.callTool.mockRejectedValue(new Error('SDK error with secret data'));
    await expect(test.tools.call(call, signal)).rejects.toThrow('MCP_TOOL_FAILED');
  });

  it('does not spawn a child process when the caller token is missing', async () => {
    await expect(connectLocalMcp({}, 'nonexistent-server.js')).rejects.toThrow('MISSING_EVENTOS_TOKEN');
  });
});
