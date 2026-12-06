import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { handlers } from './handlers';
import { auditApi } from '../lib/audit';
import { mockAuditLogs, resetMockAuditLogs, seedDemoAuditLogs } from './audit-data';
import { users } from './data';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  resetMockAuditLogs();
  seedDemoAuditLogs();
});
afterEach(() => {
  resetMockAuditLogs();
  vi.unstubAllGlobals();
});

describe('audit mock and client', () => {
  it('filters demo rows through the typed client for admin', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', { getItem: () => 'mock.admin' });
    const rows = await auditApi.list({ actorType: 'AI' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorType: 'AI', action: 'changed' });
    expect(await auditApi.list({ entityType: 'Event', entityId: 'event-demo-1' })).toHaveLength(2);
  });

  it('hides foreign actor rows from organizers when no owned events exist', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', { getItem: () => 'mock.member' });
    mockAuditLogs.push({
      id: 'foreign',
      actorId: 'admin',
      actorType: 'USER',
      entityType: 'Event',
      entityId: 'secret',
      action: 'created',
      changes: {},
      createdAt: new Date().toISOString(),
    });
    const rows = await auditApi.list();
    expect(rows.every((row) => row.actorId === users[3].id || row.actorId === 'member')).toBe(true);
    expect(rows.some((row) => row.id === 'foreign')).toBe(false);
  });
});
