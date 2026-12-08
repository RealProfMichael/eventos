import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-25: real HTTP/DB contract, RBAC and immediate role changes with an existing JWT. */
export async function verifyUsers({ prisma, request, shared }) {
  const login = async (email) => {
    const result = await request('/auth/login', {
      method: 'POST',
      body: { email, password: 'eventos123' },
    });
    assert.equal(result.status, 201);
    return result.data.accessToken;
  };
  const adminToken = await login('admin@eventos.local');
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@eventos.local' } });
  const target = await prisma.user.create({
    data: {
      email: `users-${randomUUID()}@example.test`,
      name: 'Role test',
      passwordHash: admin.passwordHash,
    },
  });
  const patch = (id, body, token = adminToken) => request(`/users/${id}`, { method: 'PATCH', token, body });
  try {
    assert.equal((await request('/users')).status, 401);
    assert.equal((await request('/users/search')).status, 401);
    assert.equal((await patch(target.id, { role: 'ADMIN' }, '')).status, 401);
    for (const email of ['student', 'organizator', 'spravce']) {
      const token = await login(`${email}@eventos.local`);
      assert.equal((await request('/users', { token })).status, 403);
      assert.equal((await request('/users/search', { token })).status, 403);
      assert.equal((await patch(target.id, { role: 'ADMIN' }, token)).status, 403);
    }
    const list = await request('/users', { token: adminToken });
    assert.equal(list.status, 200);
    list.data.forEach((user) => {
      shared.UserSchema.parse(user);
      assert.deepEqual(Object.keys(user).sort(), ['disabledAt', 'email', 'id', 'name', 'role']);
    });
    assert(list.data.some((user) => user.id === target.id));
    const searchUsers = async (query) => {
      const response = await request(`/users/search?${new URLSearchParams(query)}`, { token: adminToken });
      assert.equal(response.status, 200);
      return shared.AdminUserSearchResultSchema.parse(response.data);
    };
    const byName = await searchUsers({ q: ' ROLE TEST ', pageSize: 1 });
    assert.equal(byName.items[0].id, target.id);
    const byEmail = await searchUsers({ q: target.email.toUpperCase() });
    assert.deepEqual(
      byEmail.items.map(({ id }) => id),
      [target.id],
    );
    const firstPage = await searchUsers({ page: 1, pageSize: 2 });
    const secondPage = await searchUsers({ page: 2, pageSize: 2 });
    assert.equal(firstPage.total, list.data.length);
    assert.deepEqual(
      [...firstPage.items, ...secondPage.items].map(({ id }) => id),
      list.data.slice(0, 4).map(({ id }) => id),
    );
    assert.equal((await request('/users/search?pageSize=101', { token: adminToken })).status, 400);
    for (const body of [{}, { role: 'INVALID' }, { role: null }, { role: 1 }]) {
      assert.equal((await patch(target.id, body)).status, 400);
    }
    assert.equal((await patch('missing-user', { role: 'MEMBER' })).status, 404);
    assert.equal((await patch(admin.id, { role: 'MEMBER' })).status, 409);
    for (const role of shared.Roles) {
      const result = await patch(target.id, { role, name: 'Ignored', passwordHash: 'Ignored' });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data, {
        id: target.id,
        email: target.email,
        name: target.name,
        role,
        disabledAt: null,
      });
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      assert.equal(stored.role, role);
      assert.equal(stored.passwordHash, target.passwordHash);
    }
    assert.equal((await patch(target.id, { role: 'ADMIN' })).status, 200);
    const secondAdmin = await login(target.email);
    const race = await Promise.all([
      patch(admin.id, { role: 'MEMBER' }, secondAdmin),
      patch(target.id, { role: 'MEMBER' }, adminToken),
    ]);
    assert.deepEqual(race.map(({ status }) => status).sort(), [200, 403]);
    const admins = await prisma.user.count({ where: { id: { in: [admin.id, target.id] }, role: 'ADMIN' } });
    assert.equal(admins, 1);
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
    // Change the seed member temporarily, then restore it even on failure.
    const member = await prisma.user.findUniqueOrThrow({ where: { email: 'student@eventos.local' } });
    const oldToken = await login(member.email);
    try {
      await patch(member.id, { role: 'ADMIN' });
      assert.equal((await request('/users', { token: oldToken })).status, 200);
      await patch(member.id, { role: 'MEMBER' });
      assert.equal((await request('/users', { token: oldToken })).status, 403);
    } finally {
      await prisma.user.update({ where: { id: member.id }, data: { role: member.role } });
    }
  } finally {
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
    await prisma.auditLog.deleteMany({
      where: { entityType: 'User', OR: [{ actorId: target.id }, { entityId: target.id }] },
    });
    await prisma.user.delete({ where: { id: target.id } });
  }
  console.log('Users integration OK: DTO, role persistence, validation, 401/403/404, existing JWT.');
}
