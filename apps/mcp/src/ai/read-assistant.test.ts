import { describe, expect, it, vi } from 'vitest';
import { runReadAssistant } from './read-assistant.js';
import type { LlmProvider, ModelTurn, ReadTools } from './types.js';

function setup(turns: ModelTurn[]) {
  const next = vi.fn();
  for (const turn of turns) next.mockResolvedValueOnce(turn);
  const provider: LlmProvider = { createSession: vi.fn(() => ({ next })) };
  const tools: ReadTools = {
    list: vi.fn(async () => [
      { name: 'list_buildings', description: 'Budovy', inputSchema: { type: 'object' } },
      { name: 'create_event', description: 'Write tool must be hidden', inputSchema: { type: 'object' } },
    ]),
    call: vi.fn(async () => [{ code: 'J', name: 'Budova J' }]),
  };
  return { message: 'Jaké máme budovy?', provider, tools, next };
}
const read = { name: 'list_buildings', args: {} };

describe('read assistant boundaries', () => {
  it('feeds actual tool results back and preserves an inspectable evidence trace', async () => {
    const test = setup([
      { text: '', calls: [read] },
      { text: 'Budova J', calls: [] },
    ]);
    const result = await runReadAssistant(test);
    expect(result).toEqual({
      text: 'Budova J',
      hasToolEvidence: true,
      reads: [{ ...read, result: [{ code: 'J', name: 'Budova J' }] }],
    });
    expect(test.next.mock.calls[1][0]).toEqual(result.reads);
    expect(vi.mocked(test.provider.createSession).mock.calls[0][0].tools.map((t) => t.name)).toEqual([
      'list_buildings',
    ]);
  });

  it('rejects a whole batch containing a write before calling any tool', async () => {
    const test = setup([{ text: '', calls: [read, { name: 'create_event', args: {} }] }]);
    await expect(runReadAssistant(test)).rejects.toThrow('TOOL_NOT_ALLOWED');
    expect(test.tools.call).not.toHaveBeenCalled();
  });

  it('limits repeated steps and total tool calls', async () => {
    const test = setup(Array.from({ length: 4 }, () => ({ text: '', calls: [read] })));
    await expect(runReadAssistant(test)).rejects.toThrow('TOOL_LIMIT');
    expect(test.tools.call).toHaveBeenCalledTimes(3);
    const batch = setup([{ text: '', calls: Array(9).fill(read) }]);
    await expect(runReadAssistant(batch)).rejects.toThrow('TOOL_LIMIT');
    expect(batch.tools.call).not.toHaveBeenCalled();
  });

  it('does not convert tool failure into an invented model answer', async () => {
    const test = setup([
      { text: '', calls: [read] },
      { text: 'Všechno je volné', calls: [] },
    ]);
    vi.mocked(test.tools.call).mockRejectedValueOnce(new Error('MCP_TOOL_FAILED'));
    await expect(runReadAssistant(test)).rejects.toThrow('MCP_TOOL_FAILED');
    expect(test.next).toHaveBeenCalledTimes(1);
  });

  it('does not label a clarification or ungrounded answer as evidence', async () => {
    const test = setup([{ text: 'Na jaké datum?', calls: [] }]);
    expect((await runReadAssistant(test)).hasToolEvidence).toBe(false);
  });

  it('rejects empty input, empty responses and oversized tool data', async () => {
    const test = setup([{ text: '', calls: [] }]);
    await expect(runReadAssistant({ ...test, message: ' ' })).rejects.toThrow('INVALID_MESSAGE');
    await expect(runReadAssistant(test)).rejects.toThrow('EMPTY_MODEL_RESPONSE');
    const large = setup([{ text: '', calls: [read] }]);
    vi.mocked(large.tools.call).mockResolvedValue('x'.repeat(128 * 1024));
    await expect(runReadAssistant(large)).rejects.toThrow('TOOL_RESULT_TOO_LARGE');
  });

  it('stops a cancelled run before contacting MCP or provider', async () => {
    const test = setup([]);
    await expect(runReadAssistant({ ...test, signal: AbortSignal.abort() })).rejects.toThrow();
    expect(test.tools.list).not.toHaveBeenCalled();
    expect(test.provider.createSession).not.toHaveBeenCalled();
  });
});
