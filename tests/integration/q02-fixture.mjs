import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** DB writes here prepare inputs only. Business operations under test must use HTTP. */
export async function withQ02Fixture({ prisma, request, shared }, run) {
  const suffix = randomUUID();
  const userIds = [];
  let building;
  try {
    building = await prisma.building.create({
      data: { code: `Q02-${suffix}`, name: 'Q02 integration', source: 'LOCAL' },
    });
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
    const actors = {};
    for (const [name, role] of [
      ['owner', 'ORGANIZER'],
      ['other', 'ORGANIZER'],
      ['member', 'MEMBER'],
      ['secondMember', 'MEMBER'],
      ['manager', 'SPACE_MANAGER'],
      ['admin', 'ADMIN'],
    ]) {
      const user = await prisma.user.create({
        data: {
          email: `q02-${name}-${suffix}@eventos.local`.toLowerCase(),
          name: `Q02 ${name}`,
          role,
          passwordHash: template.passwordHash,
        },
      });
      userIds.push(user.id);
      const response = await request('/auth/login', {
        method: 'POST',
        body: { email: user.email, password: 'eventos123' },
      });
      assert.equal(response.status, 201);
      const session = shared.LoginResponseSchema.parse(response.data);
      assert.equal(session.user.role, role);
      actors[name] = { ...user, token: session.accessToken };
    }
    // Future-relative intervals keep registration prerequisites valid when CI runs after 2026.
    const startsAt = new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 7 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    let nextRoom = 0;
    const makeRoom = (extra = {}) =>
      prisma.room.create({
        data: {
          buildingId: building.id,
          code: `room-${++nextRoom}`,
          source: 'LOCAL',
          type: 'Q02',
          capacity: 10,
          requiresApproval: false,
          scheduleSource: 'FIXTURE',
          scheduleSyncedAt: new Date(),
          scheduleCoveredFrom: startsAt,
          scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
          ...extra,
        },
      });
    const makeEvent = (extra = {}) =>
      prisma.event.create({
        data: {
          title: `Q02 private ${suffix}`,
          description: `Q02 description ${suffix}`,
          organizerId: actors.owner.id,
          expectedAttendees: 2,
          capacityLimit: 2,
          ...extra,
        },
      });
    const makeReservation = (event, room, extra = {}) =>
      prisma.reservation.create({
        data: {
          eventId: event.id,
          roomId: room.id,
          requestedById: event.organizerId,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
          ...extra,
        },
      });
    await run({
      prisma,
      request,
      shared,
      actors,
      building,
      startsAt,
      endsAt,
      makeRoom,
      makeEvent,
      makeReservation,
      suffix,
    });
  } finally {
    // Include rows created by HTTP, even if its response/assertion failed before an ID was recorded.
    await prisma.$transaction(async (tx) => {
      const events = await tx.event.findMany({
        where: { organizerId: { in: userIds } },
        select: { id: true },
      });
      const eventIds = events.map((event) => event.id);
      const reservations = await tx.reservation.findMany({
        where: { eventId: { in: eventIds } },
        select: { id: true },
      });
      await tx.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: userIds } },
            { entityId: { in: [...eventIds, ...reservations.map((item) => item.id)] } },
          ],
        },
      });
      await tx.notification.deleteMany({ where: { userId: { in: userIds } } });
      await tx.event.deleteMany({ where: { id: { in: eventIds } } });
      if (building) {
        await tx.room.deleteMany({ where: { buildingId: building.id } });
        await tx.building.delete({ where: { id: building.id } });
      }
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    });
  }
}

export async function concurrent(requests) {
  // Await losers too, so cleanup can never race an unfinished write after one request rejects.
  const results = await Promise.allSettled(requests);
  for (const result of results) assert.equal(result.status, 'fulfilled', String(result.reason));
  return results.map((result) => result.value);
}

export function status(response, expected, operation) {
  assert.notEqual(
    response.status,
    501,
    `${operation}: chybí implementace závislosti WP-Q-02; HTTP 501 není úspěch.`,
  );
  assert.equal(response.status, expected, `${operation}: ${JSON.stringify(response.data)}`);
}
