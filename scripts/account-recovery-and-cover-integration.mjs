import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jCqkAAAAASUVORK5CYII=';
const fileBody = (content, type = 'image/png') => {
  const form = new FormData();
  form.set('image', new Blob([content], { type }), 'event.png');
  return form;
};

export async function verifyAccountRecoveryAndCover({ prisma, request, shared, smtp }) {
  const userEmail = `recovery-${randomUUID()}@eventos.local`;
  const login = (email, password = 'eventos123') =>
    request('/auth/login', { method: 'POST', body: { email, password } });
  const admin = (await login('admin')).data.accessToken;
  const member = (await login('student@eventos.local')).data.accessToken;
  const owner = (await login('organizator@eventos.local')).data;
  assert(admin && member && owner.accessToken);
  let userId;
  let eventId;
  let otherUserId;
  let archivedEventId;
  try {
    const create = (token) =>
      request('/users', {
        method: 'POST',
        token,
        body: { email: userEmail, name: 'Zkouška obnovy', role: 'ORGANIZER', password: 'prvni-heslo' },
      });
    assert.equal((await create(member)).status, 403);
    const account = await create(admin);
    assert.equal(account.status, 201);
    userId = shared.AdminUserSchema.parse(account.data).id;
    assert(!Object.hasOwn(account.data, 'passwordHash'));
    assert.equal((await create(admin)).status, 409);
    const old = (await login(userEmail, 'prvni-heslo')).data.accessToken;
    assert(old);
    const ask = (email) => request('/auth/password/forgot', { method: 'POST', body: { email } });
    const unknown = await ask('unknown@example.test');
    assert.equal(unknown.status, 202);
    const existing = await ask(userEmail);
    assert.deepEqual(existing, unknown);
    await ask(userEmail);
    let mail;
    for (let count = 0; count < 30; count++) {
      mail = smtp.messages.find((item) => item.recipients.some((value) => value.includes(userEmail)));
      if (mail) break;
      await delay(100);
    }
    assert(mail, 'Recovering the password must send mail to the chosen account.');
    assert.equal(smtp.messages.length, 1);
    const resetLink = /http:\/\/127\.0\.0\.1:5173\/reset-password#([a-f0-9]{64})/.exec(
      mail.raw.replace(/=\r\n/g, ''),
    );
    assert(resetLink, 'The link must use the configured origin and a token in its fragment.');
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert(stored.passwordResetHash && stored.passwordResetHash !== resetLink[1]);
    const recover = (token) =>
      request('/auth/password/reset', {
        method: 'POST',
        body: { token, newPassword: 'obnovene-heslo' },
      });
    assert.equal((await recover('a'.repeat(64))).status, 400);
    assert.deepEqual(
      (await Promise.all([recover(resetLink[1]), recover(resetLink[1])]))
        .map((result) => result.status)
        .sort(),
      [200, 400],
    );
    assert.equal((await request('/auth/me', { token: old })).status, 401);
    assert.equal((await login(userEmail, 'prvni-heslo')).status, 401);
    const afterReset = (await login(userEmail, 'obnovene-heslo')).data.accessToken;
    assert(afterReset);
    const adminChange = await request(`/users/${userId}/password`, {
      method: 'PATCH',
      token: admin,
      body: { newPassword: 'spravcovske-heslo' },
    });
    assert.equal(adminChange.status, 200);
    assert.equal((await request('/auth/me', { token: afterReset })).status, 401);
    const beforeDisabled = (await login(userEmail, 'spravcovske-heslo')).data.accessToken;
    assert(beforeDisabled);
    const status = (active, id = userId) =>
      request(`/users/${id}/status`, { method: 'PATCH', token: admin, body: { active } });
    const adminId = (await request('/auth/me', { token: admin })).data.id;
    assert.equal((await status(false, adminId)).status, 409);
    assert.equal((await status(false)).status, 200);
    assert.equal((await request('/auth/me', { token: beforeDisabled })).status, 401);
    assert.equal((await login(userEmail, 'spravcovske-heslo')).status, 401);
    assert.equal((await status(true)).status, 200);
    assert.equal((await request('/auth/me', { token: beforeDisabled })).status, 401);
    assert.equal((await login(userEmail, 'spravcovske-heslo')).status, 201);
    const revisedEmail = `updated-${randomUUID()}@eventos.local`;
    const currentToken = (await login(userEmail, 'spravcovske-heslo')).data.accessToken;
    const updateEmail = (email, token = admin) =>
      request(`/users/${userId}/email`, {
        method: 'PATCH',
        token,
        body: { email },
      });
    assert.equal((await updateEmail(revisedEmail, member)).status, 403);
    assert.equal((await updateEmail('admin@eventos.local')).status, 409);
    assert.equal((await updateEmail(revisedEmail.toUpperCase())).data.email, revisedEmail);
    assert.equal((await request('/auth/me', { token: currentToken })).status, 401);
    assert.equal((await login(userEmail, 'spravcovske-heslo')).status, 401);
    const revisedToken = (await login(revisedEmail, 'spravcovske-heslo')).data.accessToken;
    assert(revisedToken);
    const archived = await request('/events', {
      method: 'POST',
      token: revisedToken,
      body: { title: 'Historie s anonymním pořadatelem', expectedAttendees: 20 },
    });
    assert.equal(archived.status, 201);
    archivedEventId = archived.data.id;
    assert.equal((await request(`/users/${adminId}`, { method: 'DELETE', token: admin })).status, 409);
    assert.equal((await request(`/users/${userId}`, { method: 'DELETE', token: member })).status, 403);
    assert.deepEqual((await request(`/users/${userId}`, { method: 'DELETE', token: admin })).data, {
      removed: true,
    });
    assert.equal((await request('/auth/me', { token: revisedToken })).status, 401);
    assert(!(await request('/users', { token: admin })).data.some(({ id }) => id === userId));
    assert.equal(
      (await request(`/events/${archivedEventId}`, { token: admin })).data.organizerName,
      'Zrušený účet',
    );
    assert.equal((await status(true)).status, 404);
    const removedUser = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(removedUser.passwordHash, '');
    assert.notEqual(removedUser.email, revisedEmail);
    const reuse = await request('/users', {
      method: 'POST',
      token: admin,
      body: { email: revisedEmail, name: 'Nový účet', role: 'MEMBER', password: 'jine-heslo' },
    });
    assert.equal(reuse.status, 201);
    otherUserId = reuse.data.id;

    const created = await request('/events', {
      method: 'POST',
      token: owner.accessToken,
      body: { title: `Náhled ${randomUUID()}`, expectedAttendees: 20 },
    });
    assert.equal(created.status, 201);
    eventId = created.data.id;
    assert.equal(created.data.organizerName, owner.user.name);
    const path = `/events/${eventId}/image`;
    const attach = (token, body) => request(path, { method: 'POST', token, body });
    assert.equal((await attach(owner.accessToken, fileBody('<svg/>'))).status, 400);
    assert.equal((await attach(owner.accessToken, fileBody(Buffer.alloc(1_048_578)))).status, 413);
    assert.equal((await attach(member, fileBody(Buffer.from(png, 'base64')))).status, 403);
    assert.equal((await attach(owner.accessToken, fileBody(Buffer.from(png, 'base64')))).status, 201);
    assert.equal((await request(path, { token: member })).status, 404);
    assert.equal((await request(path)).status, 401);
    assert.deepEqual(
      shared.EventImageSchema.parse((await request(path, { token: owner.accessToken })).data),
      { contentType: 'image/png', base64: png, position: { x: 50, y: 50 } },
    );
    assert.equal((await request(`/events/${eventId}`, { token: owner.accessToken })).data.hasImage, true);
    await prisma.event.update({ where: { id: eventId }, data: { status: 'PUBLISHED' } });
    assert.equal((await request(path, { token: member })).status, 200);
    const position = (x, y, token = owner.accessToken) =>
      request(path, { method: 'PATCH', token, body: { x, y } });
    assert.equal((await position(101, 30)).status, 400);
    assert.equal((await position(5, 96, member)).status, 403);
    assert.equal((await position(5, 96)).status, 200);
    assert.deepEqual((await request(path, { token: member })).data.position, { x: 5, y: 96 });
    assert.equal((await request(path, { token: member })).data.base64, png);

    assert.equal(
      (await request(`/events/${eventId}`, { token: member })).data.organizerName,
      owner.user.name,
    );
    const removed = await request(path, { method: 'DELETE', token: owner.accessToken });
    assert.equal(removed.status, 200);
    assert.equal(removed.data.hasImage, false);
    assert.equal((await request(path, { token: owner.accessToken })).status, 404);
  } finally {
    if (eventId) {
      await prisma.auditLog.deleteMany({ where: { entityType: 'Event', entityId: eventId } });
      await prisma.event.delete({ where: { id: eventId } });
    }
    if (archivedEventId) {
      await prisma.auditLog.deleteMany({ where: { entityType: 'Event', entityId: archivedEventId } });
      await prisma.event.delete({ where: { id: archivedEventId } });
    }
    if (otherUserId) {
      await prisma.auditLog.deleteMany({ where: { entityType: 'User', entityId: otherUserId } });
      await prisma.user.delete({ where: { id: otherUserId } });
    }
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { entityType: 'User', entityId: userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
  }
  console.log(
    'Účty, obnovovací e-mail a náhledy OK: jednorázový odkaz, změna e-mailu, anonymizace účtu, relace, pozice náhledu a viditelnost.',
  );
}
