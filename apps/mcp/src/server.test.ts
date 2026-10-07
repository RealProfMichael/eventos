import { describe, expect, it, vi } from 'vitest';
import { createServer } from './server.js';
import { EventosApiClient } from './api-client.js';

describe('MCP catalogue bridge', () => {
  it('creates a server without launching a transport on import', async () => {
    const api = new EventosApiClient({ baseUrl: 'http://localhost:3000/api', token: 'user-token' });
    const request = vi.spyOn(api, 'get');
    const server = createServer(api);
    expect(server).toBeDefined();
    expect(request).not.toHaveBeenCalled();
    await server.close();
  });
  it('preserves the caller token on independent client instances', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, text: async () => '[]' });
    vi.stubGlobal('fetch', fetch);
    try {
      const api = new EventosApiClient({ baseUrl: 'http://localhost:3000/api', token: 'first' });
      await api.withToken('second').get('/rooms');
      await api.get('/rooms');
      expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer second');
      expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer first');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
