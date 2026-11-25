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
  const target = await prisma.user.create({
    data: { email: `users-${randomUUID()}@example.test`, name: 'Role test', passwordHash: 'not-a-password' },
  });
  const patch = (id, body, token = adminToken) => request(`/users/${id}`, { method: 'PATCH', token, body });
  try {
    assert.equal((await request('/users')).status, 401);
    assert.equal((await patch(target.id, { role: 'ADMIN' }, '')).status, 401);
    for (const email of ['student', 'organizator', 'spravce']) {
      const token = await login(`${email}@eventos.local`);
      assert.equal((await request('/users', { token })).status, 403);
      assert.equal((await patch(target.id, { role: 'ADMIN' }, token)).status, 403);
    }
    const list = await request('/users', { token: adminToken });
    assert.equal(list.status, 200);
    list.data.forEach((user) => {
      shared.UserSchema.parse(user);
      assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name', 'role']);
    });
    assert(list.data.some((user) => user.id === target.id));
    for (const body of [{}, { role: 'INVALID' }, { role: null }, { role: 1 }]) {
      assert.equal((await patch(target.id, body)).status, 400);
    }
    assert.equal((await patch('missing-user', { role: 'MEMBER' })).status, 404);
    for (const role of shared.Roles) {
      const result = await patch(target.id, { role, name: 'Ignored', passwordHash: 'Ignored' });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data, { id: target.id, email: target.email, name: target.name, role });
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      assert.equal(stored.role, role);
      assert.equal(stored.passwordHash, target.passwordHash);
    }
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
    await prisma.user.delete({ where: { id: target.id } });
  }
  console.log('Users integration OK: DTO, role persistence, validation, 401/403/404, existing JWT.');
}
