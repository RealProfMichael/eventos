import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-12 regressions against actual HTTP, transactions and PostgreSQL Int columns. */
export async function verifyEvents({ prisma, request, token, shared, organizer, roomId, publicationDay }) {
  const ids = [];
  const blocks = [];
  let auditGuard;
  const roomBefore = await prisma.room.findUniqueOrThrow({ where: { id: roomId } });
  const hour = 3_600_000;
  const startsAt = new Date(publicationDay + 17 * hour).toISOString();
  const endsAt = new Date(publicationDay + 18 * hour).toISOString();
  const create = async (extra = {}) => {
    const response = await request('/events', {
      method: 'POST',
      token,
      body: {
        title: `Events regression ${randomUUID()}`,
        expectedAttendees: 10,
        ...extra,
      },
    });
    if (response.status === 201) ids.push(response.data.id);
    assert.equal(response.status, 201, JSON.stringify(response.data));
    return shared.EventSchema.parse(response.data);
  };
  const patch = (id, body, bearer = token) =>
    request(`/events/${id}`, { method: 'PATCH', token: bearer, body });
  const state = async (id) => ({
    event: await prisma.event.findUnique({
      where: { id },
      include: { reservations: { orderBy: { id: 'asc' } } },
    }),
    audits: await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { id: 'asc' } }),
  });
  const blockRoom = async () => {
    const block = await prisma.roomBlock.create({
      data: {
        roomId,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        reason: 'B12 reopen regression',
        createdById: organizer.id,
      },
    });
    blocks.push(block.id);
    return block;
  };
  try {
    const boundary = await create({ expectedAttendees: 2_147_483_647, capacityLimit: 2_147_483_647 });
    assert.equal(boundary.expectedAttendees, 2_147_483_647);
    assert.equal(boundary.capacityLimit, 2_147_483_647);
    assert.equal((await patch(boundary.id, { expectedAttendees: 1, capacityLimit: 1 })).status, 200);
    for (const field of ['expectedAttendees', 'capacityLimit']) {
      for (const value of [0, 1.5, 2_147_483_648]) {
        const before = { events: await prisma.event.count(), audits: await prisma.auditLog.count() };
        const input = { title: 'Invalid Int regression', expectedAttendees: 10, [field]: value };
        assert.equal(
          (await request('/events', { method: 'POST', token, body: input })).status,
          400,
          `POST ${field}=${value}`,
        );
        assert.equal((await patch(boundary.id, { [field]: value })).status, 400, `PATCH ${field}=${value}`);
        assert.deepEqual(
          { events: await prisma.event.count(), audits: await prisma.auditLog.count() },
          before,
          'Invalid numeric input must not create/update an event or append audit.',
        );
      }
    }
    assert.equal((await prisma.event.findUniqueOrThrow({ where: { id: boundary.id } })).expectedAttendees, 1);
    const event = await create();
    const booking = await prisma.reservation.create({
      data: {
        eventId: event.id,
        roomId,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        status: 'CONFIRMED',
        requestedById: organizer.id,
      },
    });
    const published = await request(`/events/${event.id}/publish`, { method: 'POST', token });
    assert.equal(published.status, 201);
    assert.equal(published.data.registrationOpen, true);
    const edit = { title: 'Upřesněný workshop', description: 'Aktualizovaný program akce.' };
    const old = await state(event.id);
    const editTokens = {};
    for (const role of ['student', 'spravce', 'admin']) {
      const login = await request('/auth/login', {
        method: 'POST',
        body: { email: `${role}@eventos.local`, password: 'eventos123' },
      });
      assert.equal(login.status, 201);
      editTokens[role] = shared.LoginResponseSchema.parse(login.data).accessToken;
    }
    for (const role of ['student', 'spravce']) {
      assert.equal((await patch(event.id, edit, editTokens[role])).status, 403);
    }
    assert.deepEqual(await state(event.id), old);
    assert.equal((await patch(event.id, edit)).status, 200);
    assert.equal((await patch(event.id, { description: '' }, editTokens.admin)).status, 200);
    const afterEdit = await state(event.id);
    assert.equal(afterEdit.event.title, edit.title);
    assert.equal(afterEdit.event.description, '');
    assert.equal(afterEdit.event.registrationOpen, true);
    assert.deepEqual(afterEdit.event.reservations, old.event.reservations);
    assert.equal(afterEdit.audits.length, old.audits.length + 2);
    assert.equal((await patch(event.id, { registrationOpen: false })).status, 200);
    const block = await blockRoom();
    const check = await request('/availability/check', {
      method: 'POST',
      token,
      body: {
        roomId,
        startsAt,
        endsAt,
        expectedAttendees: 10,
        ignoreReservationId: booking.id,
      },
    });
    assert.equal(check.status, 200);
    assert(check.data.conflicts.some((item) => item.kind === 'BLOCK'));
    const before = await state(event.id);
    const blocked = await patch(event.id, { registrationOpen: true });
    assert.equal(blocked.status, 409, 'Reopening a blocked event must be rejected.');
    assert(blocked.data.details.conflicts.some((item) => item.kind === 'BLOCK'));
    assert.deepEqual(
      await state(event.id),
      before,
      'Rejected reopen must leave event, reservations and audit unchanged.',
    );
    await prisma.roomBlock.delete({ where: { id: block.id } });
    assert.equal((await patch(event.id, { registrationOpen: true })).status, 200);
    assert.equal((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).registrationOpen, true);
    await blockRoom();
    assert.equal(
      (await patch(event.id, { registrationOpen: false })).status,
      200,
      'Closing must remain possible during an outage.',
    );
    const closed = await state(event.id);
    assert.equal((await patch(event.id, { registrationOpen: true, expectedAttendees: 11 })).status, 409);
    assert.deepEqual(await state(event.id), closed, 'A rejected combined update must be atomic.');
    await prisma.roomBlock.deleteMany({ where: { id: { in: blocks } } });

    await prisma.room.update({
      where: { id: roomId },
      data: { scheduleSyncedAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const stale = await patch(event.id, { registrationOpen: true });
    assert.equal(stale.status, 409);
    assert(stale.data.details.conflicts.some((item) => item.kind === 'UNVERIFIED_SCHEDULE'));
    assert.deepEqual(await state(event.id), closed);
    await prisma.room.update({
      where: { id: roomId },
      data: { scheduleSyncedAt: roomBefore.scheduleSyncedAt },
    });
    await prisma.room.update({ where: { id: roomId }, data: { isActive: false } });
    assert.equal((await patch(event.id, { registrationOpen: true })).status, 409);
    assert.deepEqual(await state(event.id), closed);
    await prisma.room.update({ where: { id: roomId }, data: { isActive: roomBefore.isActive } });
    for (const status of ['PENDING', 'CANCELLED']) {
      await prisma.reservation.update({ where: { id: booking.id }, data: { status } });
      const beforeInvalidState = await state(event.id);
      assert.equal((await patch(event.id, { registrationOpen: true })).status, 409, status);
      assert.deepEqual(await state(event.id), beforeInvalidState);
    }
    await prisma.reservation.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });
    const second = await prisma.reservation.create({
      data: {
        eventId: event.id,
        roomId,
        startsAt: new Date(endsAt),
        endsAt: new Date(publicationDay + 19 * hour),
        status: 'CONFIRMED',
        requestedById: organizer.id,
      },
    });
    const multiple = await state(event.id);
    assert.equal((await patch(event.id, { registrationOpen: true })).status, 409);
    assert.deepEqual(await state(event.id), multiple);
    await prisma.reservation.delete({ where: { id: second.id } });
    assert.equal((await patch(event.id, { registrationOpen: true })).status, 200);
    // Force a real SQL failure after the event UPDATE; audit and event must roll back together.
    const beforeAuditFailure = await state(event.id);
    auditGuard = `eventos_b12_${randomUUID().replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${auditGuard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."entityId" = TG_ARGV[0] THEN RAISE EXCEPTION 'B12 audit regression'; END IF; RETURN NEW; END; $$`,
    );
    const escapedId = event.id.replaceAll("'", "''");
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${auditGuard} BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION ${auditGuard}('${escapedId}')`,
    );
    assert.equal((await patch(event.id, { title: 'Must roll back with audit' })).status, 500);
    assert.deepEqual(await state(event.id), beforeAuditFailure);
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${auditGuard} ON "AuditLog"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${auditGuard}()`);
    auditGuard = undefined;
    console.log(
      'Events B-12 OK: title and description editing after reservation, owner/admin permissions, PostgreSQL Int boundaries, audit, reopening checks and recovery.',
    );
  } finally {
    if (auditGuard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${auditGuard} ON "AuditLog"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${auditGuard}()`);
    }
    await prisma.roomBlock.deleteMany({ where: { id: { in: blocks } } });
    await prisma.room.update({
      where: { id: roomId },
      data: { scheduleSyncedAt: roomBefore.scheduleSyncedAt, isActive: roomBefore.isActive },
    });
    const reservationIds = (
      await prisma.reservation.findMany({ where: { eventId: { in: ids } }, select: { id: true } })
    ).map((item) => item.id);
    await prisma.auditLog.deleteMany({ where: { entityId: { in: [...ids, ...reservationIds] } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
  }
}
