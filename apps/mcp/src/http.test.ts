import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowedOriginsFor, originAllowed, startMcpHttp } from './http.js';

const readTools = [
  'search_rooms',
  'list_buildings',
  'get_room_detail',
  'get_room_schedule',
  'find_available_rooms',
  'check_conflicts',
];
const proposalTools = ['create_event', 'create_reservation', 'cancel_reservation', 'register_for_event'];

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    text: async () => JSON.stringify(body),
  };
}

describe('MCP HTTP token isolation', () => {
  let server: Server | undefined;
  const calls: { url: string; authorization: string | null; method: string }[] = [];

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
    calls.length = 0;
    vi.unstubAllGlobals();
    delete process.env.EVENTOS_TOKEN;
    delete process.env.EVENTOS_EMAIL;
    delete process.env.EVENTOS_PASSWORD;
  });

  function stubApi() {
    process.env.EVENTOS_TOKEN = 'shared-secret';
    process.env.EVENTOS_EMAIL = 'organizator@eventos.local';
    process.env.EVENTOS_PASSWORD = 'eventos123';
    const realFetch = globalThis.fetch.bind(globalThis);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).startsWith('http://api.test')) return realFetch(url, init);
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(url),
          authorization: headers.get('authorization'),
          method: init?.method ?? 'GET',
        });
        if (String(url).endsWith('/auth/me')) {
          const token = headers.get('authorization');
          if (token === 'Bearer token-a' || token === 'Bearer token-b') {
            return jsonResponse(200, {
              id: token,
              email: 'user@eventos.local',
              name: 'User',
              role: 'MEMBER',
            });
          }
          return jsonResponse(401, { message: 'Neplatný token' });
        }
        if (String(url).includes('/rooms')) return jsonResponse(200, []);
        return jsonResponse(404, { message: 'missing' });
      }),
    );
  }

  async function listen(allowedOrigins?: readonly string[]) {
    stubApi();
    server = await startMcpHttp({ baseUrl: 'http://api.test/api', port: 0, allowedOrigins });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('HTTP server nemá port');
    return new URL(`http://127.0.0.1:${address.port}/mcp`);
  }

  async function connect(url: URL, token: string, origin?: string) {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (origin) headers.Origin = origin;
    const client = new Client({ name: `client-${token}`, version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(url, { requestInit: { headers } });
    await client.connect(transport);
    return client;
  }

  it('rejects a missing bearer token without using the demo login', async () => {
    const url = await listen();
    const response = await fetch(url, { method: 'POST', body: '{}' });
    expect(response.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('rejects an invalid token before calling a tool', async () => {
    const url = await listen();
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer stolen', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(response.status).toBe(401);
    expect(calls.map((call) => call.url).every((called) => called.endsWith('/auth/me'))).toBe(true);
    expect(calls.some((call) => call.url.includes('/auth/login'))).toBe(false);
  });

  it('keeps concurrent users on separate tokens and exposes no confirmation tool', async () => {
    const url = await listen();
    const [clientA, clientB] = await Promise.all([connect(url, 'token-a'), connect(url, 'token-b')]);
    try {
      const tools = await clientA.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([...readTools, ...proposalTools].sort());
      await Promise.all([
        clientA.callTool({ name: 'search_rooms', arguments: {} }),
        clientB.callTool({ name: 'search_rooms', arguments: {} }),
      ]);
    } finally {
      await Promise.all([clientA.close(), clientB.close()]);
    }

    const roomCalls = calls.filter((call) => call.url.includes('/rooms'));
    expect(roomCalls.map((call) => call.authorization).sort()).toEqual(['Bearer token-a', 'Bearer token-b']);
    expect(calls.some((call) => call.authorization === 'Bearer shared-secret')).toBe(false);
    expect(calls.some((call) => call.url.includes('/auth/login'))).toBe(false);
  });

  it('rejects a foreign Origin before authentication and does not call a tool', async () => {
    const url = await listen();
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-a',
        Origin: 'https://untrusted.example',
        Accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'x', version: '1' } },
      }),
    });
    expect(response.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it('accepts the loopback Origin and an explicitly configured Origin with a valid token', async () => {
    const url = await listen(['https://inspector.example']);
    const allowed = await connect(url, 'token-a', 'https://inspector.example');
    const loopback = await connect(url, 'token-b', url.origin);
    try {
      expect((await allowed.listTools()).tools.map((tool) => tool.name).sort()).toEqual(
        [...readTools, ...proposalTools].sort(),
      );
      expect((await loopback.listTools()).tools.length).toBe(readTools.length + proposalTools.length);
    } finally {
      await Promise.all([allowed.close(), loopback.close()]);
    }
  });

  it('still rejects an invalid token when Origin is allowed', async () => {
    const url = await listen();
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer stolen',
        Origin: url.origin,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(response.status).toBe(401);
    expect(calls.every((call) => call.url.endsWith('/auth/me'))).toBe(true);
    expect(calls.some((call) => call.url.includes('/rooms'))).toBe(false);
  });
});

describe('Origin allowlist', () => {
  it('allows a missing Origin and rejects anything outside the explicit list', () => {
    const allowed = allowedOriginsFor(3001, ['https://inspector.example']);
    expect(originAllowed(undefined, allowed)).toBe(true);
    expect(originAllowed('http://127.0.0.1:3001', allowed)).toBe(true);
    expect(originAllowed('http://localhost:3001', allowed)).toBe(true);
    expect(originAllowed('https://inspector.example', allowed)).toBe(true);
    expect(originAllowed('https://untrusted.example', allowed)).toBe(false);
    expect(originAllowed('', allowed)).toBe(false);
    expect(originAllowed(['http://127.0.0.1:3001'], allowed)).toBe(false);
  });
});
