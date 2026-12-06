import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { StagSyncRunSchema } from '@eventos/shared';
import { stagHandlers } from './stag';

const server = setupServer(...stagHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
const base = 'http://localhost/api/admin/stag';
describe('STAG admin mock', () => {
  it.each([
    ['', 401],
    ['member', 403],
    ['organizer', 403],
    ['manager', 403],
  ])('rejects unauthorized %s access', async (id, status) => {
    for (const path of ['sync', 'runs'])
      expect(
        (
          await fetch(`${base}/${path}`, {
            method: path === 'sync' ? 'POST' : 'GET',
            headers: { Authorization: `Bearer mock.${id}` },
          })
        ).status,
      ).toBe(status);
  });
  it('preserves the accepted-run contract without inventing LIVE data', async () => {
    const headers = { Authorization: 'Bearer mock.admin', 'Content-Type': 'application/json' };
    expect((await fetch(`${base}/sync`, { method: 'POST', headers, body: '{}' })).status).toBe(400);
    const response = await fetch(`${base}/sync`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ buildingCodes: ['J'], from: '2026-10-21T00:00Z', to: '2026-10-22T00:00Z' }),
    });
    expect(response.status).toBe(202);
    const { runId } = await response.json();
    await new Promise((done) => setTimeout(done, 50));
    const runs = StagSyncRunSchema.array().parse(
      await (await fetch(`${base}/runs?limit=1`, { headers })).json(),
    );
    expect(runs[0]).toMatchObject({
      id: runId,
      status: 'failed',
      error: 'MOCK_NO_LIVE_IMPORT',
      stats: { mock: true },
    });
    expect((await fetch(`${base}/runs?limit=0`, { headers })).status).toBe(400);
  });
});
