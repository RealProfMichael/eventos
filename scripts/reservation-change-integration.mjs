import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-21: PATCH /reservations/{id} a GET /reservations/{id}/alternatives přes skutečné HTTP a PostgreSQL. */
export async function verifyReservationChanges({ prisma, request, shared }) {
  const suffix = randomUUID();
  const userIds = [];
  let building;
  // Zítra + 7 dní v 9:00 UTC (10:00 v Praze), tedy v denní době pro alternativy.
  const day = Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 7 * 86_400_000;
  const at = (hours) => new Date(day + hours * 3_600_000);
  const actors = {};
  let roomSequence = 0;
  const call = (path, body, actor = actors.owner, method = body ? 'POST' : 'GET') =>
    request(path, { method, token: actor?.token, ...(body ? { body } : {}) });
  const patch = (id, body, actor = actors.owner) => call(`/reservations/${id}`, body, actor, 'PATCH');
  const alternatives = (id, actor = actors.owner) =>
    call(`/reservations/${id}/alternatives`, undefined, actor);
  const makeRoom = (extra = {}) =>
    prisma.room.create({
      data: {
        buildingId: building.id,
        code: `b21-${++roomSequence}`,
        type: 'Reservation change integration',
        capacity: 40,
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(day - 10 * 86_400_000),
        scheduleCoveredTo: new Date(day + 10 * 86_400_000),
        ...extra,
      },
    });
  const makeEvent = (extra = {}) =>
    prisma.event.create({
      data: {
        title: `B21-${suffix}`,
        organizerId: actors.owner.id,
        expectedAttendees: 10,
        capacityLimit: 20,
        visibility: 'INTERNAL',
        ...extra,
      },
    });
  const reserve = async (event, room, from = 9, to = 10, actor = actors.owner) =>
    parse(
      await call(
        '/reservations',
        {
          eventId: event.id,
          roomId: room.id,
          startsAt: at(from).toISOString(),
          endsAt: at(to).toISOString(),
        },
        actor,
      ),
      201,
    );
  const parse = (response, status = 200) => {
    assert.equal(response.status, status, JSON.stringify(response.data));
    return shared.ReservationSchema.parse(response.data);
  };
  const audits = (id) => prisma.auditLog.count({ where: { entityId: id, action: 'changed' } });
  try {
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
    for (const [name, role] of [
      ['owner', 'ORGANIZER'],
      ['other', 'ORGANIZER'],
      ['manager', 'SPACE_MANAGER'],
      ['member', 'MEMBER'],
      ['admin', 'ADMIN'],
    ]) {
      const user = await prisma.user.create({
        data: {
          email: `b21-${name}-${suffix}@eventos.local`,
          name,
          role,
          passwordHash: template.passwordHash,
        },
      });
      userIds.push(user.id);
      const login = await request('/auth/login', {
        method: 'POST',
        body: { email: user.email, password: 'eventos123' },
      });
      assert.equal(login.status, 201);
      actors[name] = { ...user, token: shared.LoginResponseSchema.parse(login.data).accessToken };
    }
    building = await prisma.building.create({
      data: { code: `B21-${suffix}`, name: 'Reservation change test', source: 'LOCAL' },
    });
    const [roomA, roomB, roomC, small, approval] = [
      await makeRoom(),
      await makeRoom(),
      await makeRoom(),
      await makeRoom({ capacity: 5 }),
      await makeRoom({ requiresApproval: true }),
    ];

    const event = await makeEvent();
    const row = await reserve(event, roomA);
    assert.equal(row.status, 'CONFIRMED');

    // Oprávnění a vstup.
    assert.equal(
      (await request(`/reservations/${row.id}`, { method: 'PATCH', body: { note: 'x' } })).status,
      401,
    );
    assert.equal((await patch(row.id, { note: 'x' }, actors.member)).status, 403);
    for (const actor of [actors.other, actors.manager]) {
      const foreign = await patch(row.id, { note: 'x' }, actor);
      assert.equal(foreign.status, 404);
      assert.deepEqual(foreign, await patch(`missing-${suffix}`, { note: 'x' }, actor));
    }
    assert.equal((await patch(row.id, {})).status, 400);
    assert.equal((await patch(row.id, { endsAt: at(8).toISOString() })).status, 400);
    assert.equal((await patch(row.id, { roomId: `missing-${suffix}` })).status, 404);
    assert.equal(
      (await patch(row.id, { startsAt: at(-24 * 10).toISOString(), endsAt: at(-24 * 10 + 1).toISOString() }))
        .status,
      409,
    );
    assert.equal(await audits(row.id), 0);

    // Jen poznámka: bez kontroly dostupnosti, stav i rozhodnutí zůstávají.
    const noted = parse(await patch(row.id, { note: 'B21 poznámka' }));
    assert.equal(noted.note, 'B21 poznámka');
    assert.equal(noted.status, 'CONFIRMED');
    assert.deepEqual(parse(await patch(row.id, { note: 'B21 poznámka' })), noted, 'beze změny nic nezapíše');
    assert.equal(await audits(row.id), 1);

    // Posun překrývající sám sebe není konflikt; přesun zavře přihlašování a zapíše audit.
    await prisma.event.update({ where: { id: event.id }, data: { registrationOpen: true } });
    const shifted = parse(
      await patch(row.id, { startsAt: at(9.5).toISOString(), endsAt: at(10.5).toISOString() }),
    );
    assert.equal(shifted.startsAt, at(9.5).toISOString());
    assert.equal((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).registrationOpen, false);
    const audit = await prisma.auditLog.findFirst({
      where: { entityId: row.id, action: 'changed' },
      orderBy: { createdAt: 'desc' },
    });
    assert.equal(audit.changes.reservation.before.startsAt, at(9).toISOString());
    assert.equal(audit.changes.reservation.after.startsAt, at(9.5).toISOString());

    // Konflikty: malá kapacita a cizí rezervace; data se nezmění.
    const tooSmall = await patch(row.id, { roomId: small.id });
    assert.equal(tooSmall.status, 409);
    assert(tooSmall.data.details.conflicts.some((item) => item.kind === 'CAPACITY'));
    const blocker = await reserve(await makeEvent(), roomB, 9, 11);
    const busy = await patch(row.id, { roomId: roomB.id });
    assert.equal(busy.status, 409);
    assert(
      busy.data.details.conflicts.some((item) => item.kind === 'RESERVATION' && item.refId === blocker.id),
    );
    const unchanged = await prisma.reservation.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(unchanged.roomId, roomA.id);
    assert.equal(unchanged.startsAt.toISOString(), at(9.5).toISOString());

    // Přesun do schvalované místnosti: nová žádost čeká na správce.
    const pending = parse(await patch(row.id, { roomId: approval.id }));
    assert.equal(pending.roomId, approval.id);
    assert.equal(pending.status, 'PENDING');
    assert.equal(pending.decidedAt, null);
    // A zpět do běžné místnosti: znovu CONFIRMED.
    const back = parse(
      await patch(row.id, { roomId: roomA.id, startsAt: at(9).toISOString(), endsAt: at(10).toISOString() }),
    );
    assert.equal(back.status, 'CONFIRMED');
    // Původní místnost je po přesunu volná pro jiné.
    assert.equal(
      (
        await call('/availability/check', {
          roomId: approval.id,
          startsAt: at(9.5).toISOString(),
          endsAt: at(10.5).toISOString(),
          expectedAttendees: 10,
        })
      ).data.ok,
      true,
    );

    // Souběh: dvě akce chtějí současně stejný volný termín v roomC, uspěje právě jedna.
    const first = await reserve(await makeEvent(), roomA, 12, 13);
    const second = await reserve(await makeEvent(), roomA, 14, 15);
    const target = { roomId: roomC.id, startsAt: at(16).toISOString(), endsAt: at(17).toISOString() };
    const raced = await Promise.all([patch(first.id, target), patch(second.id, target)]);
    assert.deepEqual(raced.map((response) => response.status).sort(), [200, 409]);
    assert.equal(
      await prisma.reservation.count({
        where: { roomId: roomC.id, status: { in: ['PENDING', 'CONFIRMED'] } },
      }),
      1,
    );

    // Alternativy: výpadek v roomA ve stávajícím termínu.
    await prisma.roomBlock.create({
      data: {
        roomId: roomA.id,
        startsAt: at(9),
        endsAt: at(10),
        reason: `B21 ${suffix}`,
        createdById: actors.manager.id,
      },
    });
    assert.equal((await alternatives(row.id, actors.member)).status, 404);
    assert.equal((await alternatives(row.id, actors.other)).status, 404);
    assert.equal((await alternatives(`missing-${suffix}`)).status, 404);
    for (const actor of [actors.manager, actors.admin])
      assert.equal((await alternatives(row.id, actor)).status, 200);
    const offered = await alternatives(row.id);
    assert.equal(offered.status, 200, JSON.stringify(offered.data));
    const items = shared.ReservationAlternativeSchema.array().parse(offered.data);
    const sameRoom = items.filter((item) => item.room.id === roomA.id);
    const otherRooms = items.filter((item) => item.room.id !== roomA.id);
    assert(sameRoom.length > 0, 'stejná místnost v jiném čase');
    assert(otherRooms.length > 0, 'jiná místnost ve stejném čase');
    for (const item of otherRooms) {
      assert.equal(item.startsAt, at(9).toISOString());
      assert.equal(item.endsAt, at(10).toISOString());
      assert.notEqual(item.room.id, roomB.id, 'obsazená místnost se nenabízí');
      assert.notEqual(item.room.id, small.id, 'malá místnost se nenabízí');
    }
    for (const item of sameRoom) {
      assert.notEqual(item.startsAt, at(9).toISOString());
      assert.equal(Date.parse(item.endsAt) - Date.parse(item.startsAt), 3_600_000);
      // Nabídnutý termín nekoliduje s blokací ani s ostatními rezervacemi v roomA.
      const check = await call('/availability/check', {
        roomId: roomA.id,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        expectedAttendees: 20,
        ignoreReservationId: row.id,
      });
      assert.equal(check.data.ok, true, JSON.stringify(check.data));
    }
    // UC5 6a: nabídka se mezi načtením a uložením změní – jiná akce obsadí nabízenou místnost.
    const taken = otherRooms.find((item) => item.room.buildingCode === building.code) ?? otherRooms[0];
    const intruder = await prisma.event.create({
      data: {
        title: `B21-${suffix}`,
        organizerId: actors.owner.id,
        expectedAttendees: 1,
        visibility: 'INTERNAL',
      },
    });
    await prisma.reservation.create({
      data: {
        eventId: intruder.id,
        roomId: taken.room.id,
        requestedById: actors.owner.id,
        status: 'CONFIRMED',
        startsAt: new Date(taken.startsAt),
        endsAt: new Date(taken.endsAt),
      },
    });
    const stale = await patch(row.id, { roomId: taken.room.id });
    assert.equal(stale.status, 409, JSON.stringify(stale.data));
    const conflict = shared.ReservationChangeConflictSchema.parse(stale.data.details);
    assert(conflict.conflicts.some((item) => item.kind === 'RESERVATION'));
    assert(conflict.alternatives.length > 0, '409 nabízí nové alternativy');
    assert(
      !conflict.alternatives.some(
        (item) => item.room.id === taken.room.id && item.startsAt === taken.startsAt,
      ),
      'obsazená nabídka už se znovu nenabízí',
    );
    const kept = await prisma.reservation.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(kept.roomId, roomA.id, 'původní rezervace zůstává');
    assert.equal(kept.startsAt.toISOString(), at(9).toISOString());

    // Nabídnutá alternativa projde změnou rezervace.
    const accepted = parse(
      await patch(row.id, { startsAt: sameRoom[0].startsAt, endsAt: sameRoom[0].endsAt }),
    );
    assert.equal(accepted.startsAt, sameRoom[0].startsAt);

    // Zrušenou rezervaci nelze měnit ani pro ni hledat alternativy.
    assert.equal((await call(`/reservations/${row.id}/cancel`, {})).status, 201);
    assert.equal((await patch(row.id, { note: 'po zrušení' })).status, 409);
    assert.equal((await alternatives(row.id)).status, 409);
    console.log(
      'Změna rezervace B-21 OK: skutečné HTTP, oprávnění, konflikty včetně sebe sama, schvalované místnosti, souběh, audit a alternativy.',
    );
  } finally {
    await prisma.$transaction(async (tx) => {
      const events = await tx.event.findMany({
        where: { organizerId: { in: userIds } },
        select: { id: true },
      });
      const eventIds = events.map((row) => row.id);
      const reservations = await tx.reservation.findMany({
        where: { eventId: { in: eventIds } },
        select: { id: true },
      });
      await tx.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: userIds } },
            { entityId: { in: [...eventIds, ...reservations.map((row) => row.id)] } },
          ],
        },
      });
      await tx.event.deleteMany({ where: { id: { in: eventIds } } });
      if (building) {
        const rooms = await tx.room.findMany({ where: { buildingId: building.id }, select: { id: true } });
        await tx.roomBlock.deleteMany({ where: { roomId: { in: rooms.map((room) => room.id) } } });
        await tx.room.deleteMany({ where: { buildingId: building.id } });
        await tx.building.delete({ where: { id: building.id } });
      }
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    });
  }
}
