import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function verifyConsultationImprovements({ prisma, request, shared }) {
  const actors = {};
  for (const name of ['admin', 'spravce', 'organizator', 'student']) {
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: `${name}@eventos.local`, password: 'eventos123' },
    });
    assert.equal(login.status, 201);
    actors[name] = { ...login.data.user, token: login.data.accessToken };
  }
  const admin = actors.admin,
    manager = actors.spravce,
    owner = actors.organizator,
    member = actors.student;
  const send = (actor, path, method = 'GET', body) => request(path, { token: actor.token, method, body });
  const ok = (result, code) => {
    assert.equal(result.status, code, JSON.stringify(result.data));
    return result.data;
  };
  const tag = randomUUID();
  const building = await prisma.building.findUniqueOrThrow({ where: { code: 'J' } });
  const start = new Date(Date.now() + 14 * 86_400_000);
  const end = new Date(start.getTime() + 3_600_000);
  const range = { startsAt: start.toISOString(), endsAt: end.toISOString() };
  const room = await prisma.room.create({
    data: {
      buildingId: building.id,
      source: 'LOCAL',
      type: 'Počítačová učebna',
      code: `review-${tag}`,
      capacity: 20,
      scheduleSource: 'FIXTURE',
      scheduleSyncedAt: new Date(),
      scheduleCoveredFrom: start,
      scheduleCoveredTo: end,
    },
  });
  let group;
  let otherGroup;
  const events = [];
  const createdUsers = [];
  const create = async (actor, fields = {}) => {
    const event = ok(
      await send(actor, '/events', 'POST', { title: `Review ${tag}`, expectedAttendees: 10, ...fields }),
      201,
    );
    events.push(event.id);
    return event;
  };
  const book = (actor, eventId) =>
    send(actor, '/reservations', 'POST', { roomId: room.id, eventId, ...range });
  const settings = `/admin/rooms/${room.id}`;
  const matchesRoom = (state) => `/admin/rooms?q=${encodeURIComponent(room.code)}&status=${state}`;
  try {
    assert.equal((await send(owner, '/admin/rooms')).status, 403);
    assert.equal((await send(manager, settings, 'PATCH', { archived: true })).status, 403);
    const result = await send(admin, settings, 'PATCH', { approvalOverride: true });
    assert.equal(shared.AdminRoomSchema.parse(ok(result, 200)).requiresApproval, true);
    const managerial = await create(manager);
    const waiting = ok(await book(manager, managerial.id), 201);
    assert.equal(waiting.status, 'PENDING');
    const queue = ok(await send(manager, '/reservations/approval-queue'), 200);
    assert.equal(queue.find(({ id }) => id === waiting.id)?.canApprove, false);
    assert.equal((await send(manager, `/reservations/${waiting.id}/approve`, 'POST', {})).status, 403);
    assert.equal((await send(admin, settings, 'PATCH', { archived: true })).status, 409);
    assert.equal(
      ok(await send(admin, `/reservations/${waiting.id}/approve`, 'POST', {}), 201).status,
      'CONFIRMED',
    );
    ok(await send(manager, `/reservations/${waiting.id}/cancel`, 'POST'), 201);

    const retired = shared.AdminRoomSchema.parse(
      ok(await send(admin, settings, 'PATCH', { archived: true }), 200),
    );
    assert(retired.archivedAt && retired.catalogActive && !retired.isActive);
    assert.equal(ok(await send(owner, `/rooms/${room.id}`), 200).isActive, false);
    const inactive = shared.AdminRoomListSchema.parse(ok(await send(admin, matchesRoom('INACTIVE')), 200));
    assert.deepEqual(
      inactive.items.map(({ id }) => id),
      [room.id],
    );
    assert.deepEqual(ok(await send(owner, `/rooms?q=${encodeURIComponent(room.code)}`), 200), []);
    assert.equal((await book(manager, managerial.id)).status, 409);
    assert.equal(await prisma.reservation.count({ where: { roomId: room.id, status: 'CANCELLED' } }), 1);
    const restored = ok(
      await send(admin, settings, 'PATCH', { archived: false, approvalOverride: null }),
      200,
    );
    assert(restored.isActive && !restored.requiresApproval);
    assert.equal(await prisma.auditLog.count({ where: { entityType: 'Room', entityId: room.id } }), 3);

    const name = `FIM ${tag}`;
    assert.equal((await send(owner, '/event-groups', 'POST', { name })).status, 403);
    group = shared.EventGroupSchema.parse(ok(await send(admin, '/event-groups', 'POST', { name }), 201));
    assert.equal((await send(admin, '/event-groups', 'POST', { name: name.toLowerCase() })).status, 409);
    const groupPath = `/event-groups/${group.id}`;
    assert.equal((await send(owner, groupPath, 'PATCH', { name: 'Zakázaný název' })).status, 403);
    assert.equal((await send(owner, groupPath, 'DELETE')).status, 403);
    const renamed = ok(await send(admin, groupPath, 'PATCH', { name: `Přejmenovaná ${tag}` }), 200);
    assert.equal(renamed.id, group.id);
    assert.equal(renamed.name, `Přejmenovaná ${tag}`);
    otherGroup = ok(await send(admin, '/event-groups', 'POST', { name }), 201);
    assert.equal((await send(admin, groupPath, 'PATCH', { name: name.toLowerCase() })).status, 409);

    const newAccount = {
      name: 'Člen nové skupiny',
      email: `${tag}@eventos.local`,
      password: 'eventos123',
      role: 'MEMBER',
    };
    assert.equal((await send(admin, '/users', 'POST', { ...newAccount, groupId: 'missing' })).status, 404);
    assert.equal(await prisma.user.count({ where: { email: newAccount.email } }), 0);
    const account = ok(await send(admin, '/users', 'POST', { ...newAccount, groupId: otherGroup.id }), 201);
    createdUsers.push(account.id);
    assert.deepEqual(account.groupIds, [otherGroup.id]);
    assert.equal(
      await prisma.eventGroupMember.count({ where: { groupId: otherGroup.id, userId: account.id } }),
      1,
    );
    const assign = (user, belongs) =>
      send(admin, `/users/${user.id}/groups`, 'PATCH', { groupId: group.id, member: belongs });
    assert.equal(
      (await send(owner, `/users/${owner.id}/groups`, 'PATCH', { groupId: group.id, member: true })).status,
      403,
    );
    const audience = { visibility: 'INTERNAL', audienceGroupId: group.id };
    const eventPayload = { title: 'Soukromá akce FIM', expectedAttendees: 10, ...audience };
    assert.equal((await send(owner, '/events', 'POST', eventPayload)).status, 403);
    ok(await assign(owner, true), 200);
    ok(await assign(member, true), 200);
    assert(ok(await send(owner, '/event-groups'), 200).some(({ id }) => id === group.id));
    const largerLimit = await create(owner, { capacityLimit: 21 });
    assert.equal(largerLimit.capacityLimit, 21);
    assert.equal((await book(owner, largerLimit.id)).status, 409);
    const event = await create(owner, audience);
    const path = `/events/${event.id}`;
    assert.equal((await send(member, path)).status, 404, 'Membership does not reveal a draft');
    assert.equal(ok(await book(owner, event.id), 201).status, 'CONFIRMED');
    const calendarQuery = new URLSearchParams({ from: range.startsAt, to: range.endsAt });
    const calendar = `/calendar?${calendarQuery}`;
    assert.equal(
      ok(await send(owner, calendar), 200).find(({ eventId }) => eventId === event.id).eventStatus,
      'DRAFT',
    );
    ok(await send(owner, `${path}/publish`, 'POST'), 201);
    assert.equal((await send(admin, groupPath, 'DELETE')).status, 409);
    assert.equal(ok(await send(member, path), 200).audienceGroupId, group.id);
    assert.equal((await send(manager, path)).status, 404);
    assert.equal((await send(manager, `${path}/registrations`, 'POST')).status, 404);
    assert.equal(ok(await send(member, `${path}/registrations`, 'POST'), 201).status, 'REGISTERED');
    assert.equal((await send(member, `${path}/cancel`, 'POST')).status, 403);
    assert.equal(
      (await send(admin, path, 'PATCH', { visibility: 'INTERNAL', audienceGroupId: otherGroup.id })).status,
      409,
    );
    assert.equal(
      ok(await send(member, calendar), 200).find(({ eventId }) => eventId === event.id).eventStatus,
      'PUBLISHED',
    );
    assert(!ok(await send(manager, calendar), 200).some(({ eventId }) => eventId === event.id));
    assert(!ok(await send(manager, '/events'), 200).items.some(({ id }) => id === event.id));
    ok(await assign(member, false), 200);
    assert.equal((await send(member, path)).status, 404, 'Removing membership affects an existing token');
    assert(!ok(await send(member, calendar), 200).some(({ eventId }) => eventId === event.id));
    assert.equal(
      ok(await send(owner, `${path}/notify`, 'POST', { message: 'Změna skupinové akce' }), 201)
        .recipientCount,
      0,
    );
    assert.equal(ok(await send(member, `${path}/registrations/me`, 'DELETE'), 200).status, 'CANCELLED');
    ok(await send(owner, path, 'PATCH', { visibility: 'PUBLIC', audienceGroupId: null }), 200);
    assert.equal(ok(await send(manager, path), 200).visibility, 'PUBLIC');
    assert.equal((await send(manager, `${path}/cancel`, 'POST')).status, 403);
    ok(await send(admin, path, 'PATCH', { visibility: 'INTERNAL', audienceGroupId: group.id }), 200);
    assert.equal((await send(manager, path)).status, 404);
    ok(await send(admin, path, 'PATCH', { visibility: 'PUBLIC', audienceGroupId: null }), 200);
    assert.equal(ok(await send(admin, `${path}/cancel`, 'POST'), 201).status, 'CANCELLED');
    assert.equal(await prisma.reservation.count({ where: { eventId: event.id, status: 'CANCELLED' } }), 1);
    assert.equal(ok(await send(manager, `/events/${managerial.id}/cancel`, 'POST'), 201).status, 'CANCELLED');
    assert.equal(ok(await send(admin, groupPath, 'DELETE'), 200).removed, true);
    group = undefined;
    assert.equal(ok(await send(admin, `/event-groups/${otherGroup.id}`, 'DELETE'), 200).removed, true);
    assert.equal(await prisma.eventGroupMember.count({ where: { groupId: otherGroup.id } }), 0);
    otherGroup = undefined;
    console.log(
      'Konzultace OK: vyřazení a historie místnosti, přepínač schvalování, vlastní žádost a skupinová viditelnost.',
    );
  } finally {
    const links = { in: events.map((id) => `/events/${id}`) };
    await prisma.notification.deleteMany({ where: { message: { link: links } } });
    await prisma.notificationMessage.deleteMany({ where: { link: links } });
    await prisma.notificationRequest.deleteMany({ where: { eventId: { in: events } } });
    await prisma.event.deleteMany({ where: { id: { in: events } } });
    if (group) await prisma.eventGroup.delete({ where: { id: group.id } });
    if (otherGroup) await prisma.eventGroup.delete({ where: { id: otherGroup.id } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
    await prisma.room.delete({ where: { id: room.id } });
  }
}
