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
  const day = Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 30 * 86_400_000;
  const at = (h) => new Date(day + h * 3_600_000);
  const eventIds = [];
  const blockIds = [];
  const reserve = async (status, from, to) => {
    const event = await prisma.event.create({
      data: {
        title: `Block ${tag}`,
        organizerId: organizer.id,
        status: 'PUBLISHED',
        registrationOpen: true,
        expectedAttendees: 5,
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
    const confirmed = await reserve('CONFIRMED', 11, 12);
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
    const isOpen = (index) =>
      prisma.event
        .findUniqueOrThrow({ where: { id: eventIds[index] } })
        .then((event) => event.registrationOpen);
    assert.deepEqual(await Promise.all(eventIds.map((_, index) => isOpen(index))), [
      false,
      false,
      true,
      true,
      true,
    ]);
    assert.equal(
      (await prisma.reservation.findUniqueOrThrow({ where: { id: confirmed } })).status,
      'CONFIRMED',
    );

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
    assert.equal(await isOpen(0), false);
    assert.equal(await prisma.roomBlock.count({ where: { id: created.data.id } }), 0);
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
    await prisma.reservation.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }
}
