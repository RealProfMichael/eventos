import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { UserSchema } from '@eventos/shared';
import { userHandlers } from './users';
import { users } from './data';
import { usersApi } from '../lib/users';

const server = setupServer(...userHandlers);
const base = 'http://localhost:5173/api/users';
const initial = users.map((user) => ({ ...user }));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  users.splice(0, users.length, ...initial.map((user) => ({ ...user })));
  vi.unstubAllGlobals();
});
const headers = (id: string) => ({ Authorization: `Bearer mock.${id}`, 'Content-Type': 'application/json' });
const patch = (body: unknown, id = 'member', actor = 'admin') =>
  fetch(`${base}/${id}`, { method: 'PATCH', headers: headers(actor), body: JSON.stringify(body) });

describe('users mock contract', () => {
  it('uses the typed client against the same HTTP contract', async () => {
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('localStorage', { getItem: () => 'mock.admin' });
    expect(await usersApi.list()).toHaveLength(initial.length);
    expect(await usersApi.updateRole('member', { role: 'ORGANIZER' })).toEqual({
      ...initial.find((user) => user.id === 'member'),
      role: 'ORGANIZER',
    });
  });

  it('lists DTOs and persists a role change', async () => {
    const list = await fetch(base, { headers: headers('admin') });
    expect(list.status).toBe(200);
    expect(UserSchema.array().parse(await list.json())).toHaveLength(initial.length);
    const result = await patch({ role: 'ADMIN', name: 'Ignored' });
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ ...initial.find((u) => u.id === 'member'), role: 'ADMIN' });
    expect((await fetch(base, { headers: headers('member') })).status).toBe(200);
    await patch({ role: 'MEMBER' });
    expect((await fetch(base, { headers: headers('member') })).status).toBe(403);
  });

  it('enforces authentication and all non-admin roles for both endpoints', async () => {
    expect((await fetch(base)).status).toBe(401);
    expect((await patch({ role: 'ADMIN' }, 'member', 'unknown')).status).toBe(401);
    for (const actor of ['member', 'manager', 'organizer']) {
      expect((await fetch(base, { headers: headers(actor) })).status).toBe(403);
      expect((await patch({ role: 'ADMIN' }, 'member', actor)).status).toBe(403);
    }
    expect(users).toEqual(initial);
  });

  it('returns validation and missing-user errors', async () => {
    for (const body of [{}, { role: 'INVALID' }, { role: null }]) {
      expect((await patch(body)).status).toBe(400);
    }
    expect((await patch({ role: 'MEMBER' }, 'missing')).status).toBe(404);
    expect(users).toEqual(initial);
  });

  it('rejects removal of the current administrator role', async () => {
    expect((await patch({ role: 'MEMBER' }, 'admin')).status).toBe(403);
    expect((await fetch(base, { headers: headers('admin') })).status).toBe(200);
  });
});
