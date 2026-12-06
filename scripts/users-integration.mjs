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
    data: { email: `users-${randomUUID()}@example.test`, name: 'Role test', passwordHash: 'not-a-password' },
  });
  const patch = (id, body, token = adminToken) => request(`/users/${id}`, { method: 'PATCH', token, body });
  try {
    const swagger = await request('/docs-json');
    assert.equal(swagger.status, 200);
    for (const [path, method] of [
      ['/users', 'get'],
      ['/users/{id}', 'patch'],
    ]) {
      const operation = (swagger.data.paths[`/api${path}`] ?? swagger.data.paths[path])[method];
      assert.doesNotMatch(operation.description ?? '', /501/);
      assert(operation.responses['200'].content['application/json'].schema);
    }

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
    assert.equal((await patch(admin.id, { role: 'MEMBER' })).status, 403);
    assert.equal((await request('/users', { token: adminToken })).status, 200);
    const auditWhere = { entityType: 'User', entityId: target.id };
    for (const role of shared.Roles) {
      const before = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      const auditCount = await prisma.auditLog.count({ where: auditWhere });
      const result = await patch(target.id, { role, name: 'Ignored', passwordHash: 'Ignored' });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data, { id: target.id, email: target.email, name: target.name, role });
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      assert.equal(stored.role, role);
      assert.equal(stored.passwordHash, target.passwordHash);
      assert.equal(
        await prisma.auditLog.count({ where: auditWhere }),
        auditCount + Number(before.role !== role),
      );
      if (before.role !== role) {
        const log = await prisma.auditLog.findFirstOrThrow({
          where: { ...auditWhere, changes: { equals: { role: { before: before.role, after: role } } } },
        });
        assert.equal(log.actorId, admin.id);
        assert.equal(log.actorType, 'USER');
      }
    }
    const beforeFailure = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    const alternateRole = beforeFailure.role === 'MEMBER' ? 'ORGANIZER' : 'MEMBER';
    await prisma.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "users_test_no_role_audit" CHECK ("entityType" <> 'User') NOT VALID`;
    try {
      assert.equal((await patch(target.id, { role: alternateRole })).status, 500);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "users_test_no_role_audit"`;
    }
    assert.deepEqual(await prisma.user.findUniqueOrThrow({ where: { id: target.id } }), beforeFailure);
    // Change the seed member temporarily, then restore it even on failure.
    const member = await prisma.user.findUniqueOrThrow({ where: { email: 'student@eventos.local' } });
    const oldToken = await login(member.email);
    try {
      await patch(member.id, { role: 'ADMIN' });
      assert.equal((await request('/users', { token: oldToken })).status, 200);
      await patch(member.id, { role: 'MEMBER' });
      assert.equal((await request('/users', { token: oldToken })).status, 403);

      assert.equal((await patch(member.id, { role: 'ADMIN' })).status, 200);
      const demotions = await Promise.all([
        patch(member.id, { role: 'MEMBER' }),
        patch(admin.id, { role: 'MEMBER' }, oldToken),
      ]);
      assert.deepEqual(demotions.map(({ status }) => status).sort(), [200, 403]);
      assert.equal(
        await prisma.user.count({ where: { id: { in: [member.id, admin.id] }, role: 'ADMIN' } }),
        1,
      );
    } finally {
      await prisma.user.update({ where: { id: admin.id }, data: { role: admin.role } });
      await prisma.user.update({ where: { id: member.id }, data: { role: member.role } });
      await prisma.auditLog.deleteMany({
        where: { entityType: 'User', entityId: { in: [member.id, admin.id] } },
      });
    }
  } finally {
    await prisma.auditLog.deleteMany({ where: { entityType: 'User', entityId: target.id } });
    await prisma.user.delete({ where: { id: target.id } });
  }
  console.log('Users integration OK: DTO, role persistence, validation, 401/403/404, existing JWT.');
}
