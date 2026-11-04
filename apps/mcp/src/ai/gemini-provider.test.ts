import { describe, expect, it, vi } from 'vitest';
import { GeminiProvider } from './gemini-provider.js';
import { stdioEnvironment } from './mcp-read-tools.js';

const signal = AbortSignal.timeout(10_000);
const input = {
  message: 'Budovy?',
  system: 'Čti skutečné API.',
  tools: [{ name: 'list_buildings', description: 'Budovy', inputSchema: { type: 'object', properties: {} } }],
};
const reply = (parts: unknown[], finishReason = 'STOP') =>
  Response.json({
    candidates: [{ content: { role: 'model', parts }, finishReason }],
  });

describe('Gemini adapter', () => {
  it('preserves signed model parts and correlates function IDs without sending API credentials', async () => {
    const parts = [
      { text: 'Internal reasoning must not be shown', thought: true, thoughtSignature: 'signed-thought' },
      {
        functionCall: { id: 'fc-1', name: 'list_buildings', args: {} },
        thoughtSignature: 'opaque-signature',
      },
    ];
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(parts))
      .mockResolvedValueOnce(reply([{ text: 'Budova J' }]));
    const session = new GeminiProvider({
      apiKey: 'test-key',
      model: 'gemini-3.5-flash-lite',
      fetch: fetcher,
    }).createSession(input);
    const turn = await session.next([], signal);
    expect(turn.text).toBe('');
    await session.next([{ ...turn.calls[0], result: [{ code: 'J' }] }], signal);
    const init = fetcher.mock.calls[1][1]!;
    const body = JSON.parse(init.body as string);
    expect(body.contents[1]).toEqual({ role: 'model', parts });
    expect(body.contents[2].parts[0].functionResponse).toEqual({
      id: 'fc-1',
      name: 'list_buildings',
      response: { result: [{ code: 'J' }] },
    });
    expect(body.tools[0].functionDeclarations[0].parametersJsonSchema).toEqual(input.tools[0].inputSchema);
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'x-goog-api-key': 'test-key' });
    expect(init.body).not.toContain('test-key');
    expect(init.redirect).toBe('error');
  });

  it.each([401, 403, 429, 500])(
    'returns a safe code for HTTP %s without retries or raw error text',
    async (status) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('secret-provider-error', { status }));
      const session = new GeminiProvider({
        apiKey: 'key',
        model: 'gemini-test',
        fetch: fetcher,
      }).createSession(input);
      await expect(session.next([], signal)).rejects.toThrow(
        status === 429 ? 'AI_QUOTA_EXCEEDED' : `AI_HTTP_${status}`,
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects missing key, unsupported model paths, malformed and truncated output', async () => {
    expect(() => new GeminiProvider({ apiKey: '', model: 'gemini-test' })).toThrow('MISSING_AI_KEY');
    expect(() => new GeminiProvider({ apiKey: 'key', model: '../bad?key=leak' })).toThrow('INVALID_AI_MODEL');
    for (const response of [Response.json({}), reply([{ text: 'incomplete' }], 'MAX_TOKENS')]) {
      const provider = new GeminiProvider({
        apiKey: 'key',
        model: 'gemini-test',
        fetch: vi.fn().mockResolvedValue(response),
      });
      await expect(provider.createSession(input).next([], signal)).rejects.toThrow('AI_INVALID_RESPONSE');
    }
  });

  it('sanitizes network failures and bounds response bytes', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('https://bad/?key=secret'));
    const provider = new GeminiProvider({ apiKey: 'key', model: 'gemini-test', fetch: fetcher });
    await expect(provider.createSession(input).next([], signal)).rejects.toThrow('AI_NETWORK_OR_TIMEOUT');
    fetcher.mockResolvedValueOnce(new Response('x'.repeat(256 * 1024 + 1)));
    await expect(provider.createSession(input).next([], signal)).rejects.toThrow('AI_RESPONSE_TOO_LARGE');
  });

  it('keeps credentials and tool histories separate across sessions', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => reply([{ text: 'ok' }]));
    const a = new GeminiProvider({ apiKey: 'a', model: 'gemini-test', fetch: fetcher });
    const b = new GeminiProvider({ apiKey: 'b', model: 'gemini-test', fetch: fetcher });
    await Promise.all([
      a.createSession({ ...input, message: 'A' }).next([], signal),
      b.createSession({ ...input, message: 'B' }).next([], signal),
    ]);
    expect(
      fetcher.mock.calls.map((call) => JSON.parse(call[1]!.body as string).contents[0].parts[0].text),
    ).toEqual(['A', 'B']);
    expect(
      fetcher.mock.calls.map((call) => (call[1]!.headers as Record<string, string>)['x-goog-api-key']),
    ).toEqual(['a', 'b']);
    expect(
      stdioEnvironment({
        PATH: 'bin',
        EVENTOS_TOKEN: 'token',
        DATABASE_URL: 'db-secret',
        GOOGLE_GENERATIVE_AI_API_KEY: 'llm-secret',
        EVENTOS_PASSWORD: 'password',
      }),
    ).toEqual({ PATH: 'bin', EVENTOS_TOKEN: 'token' });
  });
});
