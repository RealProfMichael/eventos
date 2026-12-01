import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-22: /room-blocks přes skutečné HTTP a PostgreSQL – oprávnění, zasažené rezervace, audit a mazání. */
export async function verifyRoomBlocks({ prisma, request, token, shared, roomId }) {
  const tag = randomUUID();
  const login = async (email) =>
    (await request('/auth/login', { method: 'POST', body: { email, password: 'eventos123' } })).data
      .accessToken;
  const [organizer, manager] = await Promise.all(
    ['organizator', 'spravce'].map((name) =>
      prisma.user.findUniqueOrThrow({ where: { email: `${name}@eventos.local` } }),
    ),
  );
  const managerToken = await login(manager.email);
  const at = (h) => new Date(`2027-04-01T${String(h).padStart(2, '0')}:00:00.000Z`);
  const eventIds = [];
  const blockIds = [];
  const reserve = async (status, from, to, extra = {}) => {
    const event = await prisma.event.create({
      data: {
        title: `Block ${tag}`,
        organizerId: organizer.id,
        status: 'PUBLISHED',
        expectedAttendees: 5,
        ...extra,
      },
    });
    eventIds.push(event.id);
    return (
      await prisma.reservation.create({
        data: {
          eventId: event.id,
          roomId,
          requestedById: organizer.id,
          status,
          startsAt: at(from),
          endsAt: at(to),
        },
      })
    ).id;
  };
  const body = {
    roomId,
    reason: `Výpadek ${tag}`,
    startsAt: at(10).toISOString(),
    endsAt: at(14).toISOString(),
  };
  try {
    // Akce s potvrzenou rezervací a otevřeným přihlašováním: výpadek musí další přihlášky zastavit.
    const confirmed = await reserve('CONFIRMED', 11, 12, { visibility: 'PUBLIC', registrationOpen: true });
    const openEventId = eventIds.at(-1);
    const [studentToken, adminToken] = await Promise.all([
      login('student@eventos.local'),
      login('admin@eventos.local'),
    ]);
    const registerAs = (who) =>
      request(`/events/${openEventId}/registrations`, { method: 'POST', token: who, body: {} });
    const before = await registerAs(studentToken);
    assert.equal(before.status, 201, `přihláška před výpadkem: ${JSON.stringify(before.data)}`);
    const pending = await reserve('PENDING', 12, 13);
    await reserve('CONFIRMED', 14, 16); // navazuje přesně na konec blokace
    await reserve('CONFIRMED', 8, 10); // končí přesně na začátku blokace
    await reserve('CANCELLED', 11, 12); // zrušená se nepočítá

    assert.equal((await request('/room-blocks', { method: 'POST', token, body })).status, 403);
    assert.equal(
      (
        await request('/room-blocks', {
          method: 'POST',
          token: managerToken,
          body: { ...body, roomId: 'neexistuje' },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request('/room-blocks', {
          method: 'POST',
          token: managerToken,
          body: { ...body, endsAt: body.startsAt },
        })
      ).status,
      400,
    );

    const created = await request('/room-blocks', { method: 'POST', token: managerToken, body });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    blockIds.push(created.data.id);
    assert.deepEqual([...created.data.affectedReservationIds].sort(), [confirmed, pending].sort());

    // UC5 *a: rezervace zůstává dohledatelná, přihlašování zasažené akce se zavřelo s auditem.
    assert.equal(
      (await prisma.reservation.findUniqueOrThrow({ where: { id: confirmed } })).status,
      'CONFIRMED',
    );
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: openEventId } })).registrationOpen,
      false,
    );
    const closedAudit = await prisma.auditLog.findFirst({
      where: { entityType: 'Event', entityId: openEventId, action: 'updated', actorId: manager.id },
    });
    assert.deepEqual(closedAudit?.changes, { registrationOpen: { before: true, after: false } });
    const after = await registerAs(adminToken);
    assert.equal(after.status, 409, `přihláška po výpadku: ${JSON.stringify(after.data)}`);

    const list = await request('/room-blocks', { token });
    assert.equal(list.status, 200);
    const found = list.data.find((block) => block.id === created.data.id);
    assert(found, 'blokace je v seznamu');
    shared.RoomBlockSchema.parse(found);
    assert.equal(found.createdById, manager.id);

    const audit = await prisma.auditLog.findFirst({
      where: { entityType: 'RoomBlock', entityId: created.data.id, action: 'created' },
    });
    assert(audit, 'audit vytvoření blokace');

    assert.equal((await request(`/room-blocks/${created.data.id}`, { method: 'DELETE', token })).status, 403);
    const removed = await request(`/room-blocks/${created.data.id}`, {
      method: 'DELETE',
      token: managerToken,
    });
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.data, { deleted: true });
    assert.equal(await prisma.roomBlock.count({ where: { id: created.data.id } }), 0);
    // Odstranění blokace přihlašování samo neotevře.
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: openEventId } })).registrationOpen,
      false,
    );
    assert.equal(
      (await request(`/room-blocks/${created.data.id}`, { method: 'DELETE', token: managerToken })).status,
      404,
    );
  } finally {
    await prisma.roomBlock.deleteMany({
      where: { OR: [{ id: { in: blockIds } }, { reason: { contains: tag } }] },
    });
    await prisma.auditLog.deleteMany({ where: { entityType: 'RoomBlock', entityId: { in: blockIds } } });
    await prisma.auditLog.deleteMany({ where: { entityType: 'Event', entityId: { in: eventIds } } });
    const registrationIds = (
      await prisma.registration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })
    ).map((row) => row.id);
    await prisma.auditLog.deleteMany({ where: { entityId: { in: registrationIds } } });
    await prisma.registration.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.reservation.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }
}
