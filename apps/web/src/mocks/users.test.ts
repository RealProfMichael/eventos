import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { handlers } from './handlers';
import { usersApi } from '../lib/users';
import { users } from './data';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  users.forEach((user, index) => {
    user.role = (['ADMIN', 'SPACE_MANAGER', 'ORGANIZER', 'MEMBER'] as const)[index];
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('users mock and client', () => {
  it('lists and updates roles for admin', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', { getItem: () => 'mock.admin' });
    const listed = await usersApi.list();
    expect(listed.map((user) => user.email)).toEqual([
      'admin@eventos.local',
      'organizator@eventos.local',
      'spravce@eventos.local',
      'student@eventos.local',
    ]);
    const updated = await usersApi.updateRole('member', { role: 'ORGANIZER' });
    expect(updated.role).toBe('ORGANIZER');
  });

  it('rejects non-admin access', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', { getItem: () => 'mock.organizer' });
    await expect(usersApi.list()).rejects.toMatchObject({ status: 403 });
  });
});
