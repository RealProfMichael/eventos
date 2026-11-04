import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** Real HTTP + PostgreSQL. SQL prepares fixtures and injected audit failures only. */
export async function verifyRegistrations({ prisma, request, shared }) {
  const suffix = randomUUID();
  const actors = {};
  const userIds = [];
  const eventIds = [];
  let building;
  let guard;
  let roomSequence = 0;
  const startsAt = new Date(Date.now() + 7 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  const call = (event, actor, method = 'POST', body) =>
    request(`/events/${event.id}/registrations${method === 'DELETE' ? '/me' : ''}`, {
      method,
      token: actor?.token,
      ...(body === undefined ? {} : { body }),
    });
  const parse = (response, status = 201) => {
    assert.equal(response.status, status, JSON.stringify(response.data));
    return shared.RegistrationSchema.parse(response.data);
  };
  const makeEvent = async (extra = {}, booking = {}) => {
    const eventRoom = await prisma.room.create({
      data: {
        buildingId: building.id,
        code: `fixture-${++roomSequence}`,
        capacity: 20,
        type: 'Registration test',
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
      },
    });
    const event = await prisma.event.create({
      data: {
        title: `B14-${suffix}`,
        organizerId: actors.owner.id,
        expectedAttendees: 1,
        registrationOpen: true,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        ...extra,
        reservations: {
          create: {
            roomId: eventRoom.id,
            requestedById: actors.owner.id,
            startsAt,
            endsAt,
            status: 'CONFIRMED',
            ...booking,
          },
        },
      },
    });
    eventIds.push(event.id);
    return event;
  };
  const rows = (event) =>
    prisma.registration.findMany({
      where: { eventId: event.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  const logs = (registration) =>
    prisma.auditLog.findMany({ where: { entityType: 'Registration', entityId: registration.id } });
  try {
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
    for (const [name, role] of [
      ['owner', 'ORGANIZER'],
      ['admin', 'ADMIN'],
      ['manager', 'SPACE_MANAGER'],
      ['a', 'MEMBER'],
      ['b', 'MEMBER'],
      ['c', 'MEMBER'],
      ['d', 'MEMBER'],
    ]) {
      const user = await prisma.user.create({
        data: {
          email: `b14-${name}-${suffix}@eventos.local`,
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
      data: { code: `B14-${suffix}`, name: 'Registration test', source: 'LOCAL' },
    });

    const event = await makeEvent();
    for (const method of ['GET', 'POST', 'DELETE'])
      assert.equal((await call(event, undefined, method)).status, 401);
    // Authenticated identity and state are server-owned, even if a caller sends a body.
    const first = parse(
      await call(event, actors.a, 'POST', { userId: actors.admin.id, status: 'ATTENDED', actorType: 'AI' }),
    );
    assert.equal(first.userId, actors.a.id);
    assert.equal(first.status, 'REGISTERED');
    assert.equal((await logs(first))[0].actorType, 'USER');
    assert.deepEqual(parse(await call(event, actors.a)), first);
    assert.equal((await logs(first)).length, 1);
    const second = parse(await call(event, actors.b));
    const third = parse(await call(event, actors.c));
    assert.equal(second.status, 'WAITLISTED');
    assert.equal(third.status, 'WAITLISTED');
    // Rejoin reuses the unique row but loses the old queue position.
    parse(await call(event, actors.b, 'DELETE'), 200);
    const rejoined = parse(await call(event, actors.b));
    assert.equal(rejoined.id, second.id);
    assert(Date.parse(rejoined.createdAt) > Date.parse(third.createdAt));
    assert.equal((await rows(event)).length, 3);

    for (const actor of [actors.a, actors.manager]) {
      assert.deepEqual(
        await call(event, actor, 'GET'),
        await call({ id: `missing-${suffix}` }, actor, 'GET'),
      );
    }
    for (const actor of [actors.owner, actors.admin]) {
      const list = await call(event, actor, 'GET');
      assert.equal(list.status, 200);
      assert.deepEqual(
        shared.RegistrationSchema.array()
          .parse(list.data)
          .map((row) => row.id),
        [first.id, third.id, second.id],
      );
      assert(!JSON.stringify(list.data).includes('passwordHash'));
    }
    const detail = shared.EventDetailSchema.parse(
      (await request(`/events/${event.id}`, { token: actors.c.token })).data,
    );
    assert.equal(detail.registeredCount, 1);
    assert.equal(detail.waitlistedCount, 2);
    assert.equal(detail.myRegistration.id, third.id);
    assert(!JSON.stringify(detail).includes(actors.a.id));

    // Existing waiters can advance even when new admissions are closed.
    await prisma.event.update({ where: { id: event.id }, data: { registrationOpen: false } });
    assert.equal((await call(event, actors.d)).status, 409);
    const cancelled = parse(await call(event, actors.a, 'DELETE'), 200);
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: third.id } })).status,
      'REGISTERED',
    );
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: second.id } })).status,
      'WAITLISTED',
    );
    const promoted = (await logs(third)).find((log) => log.action === 'promoted');
    assert.equal(promoted.actorId, actors.a.id);
    assert.equal(promoted.changes.registration.before.status, 'WAITLISTED');
    assert.equal(promoted.changes.registration.after.status, 'REGISTERED');
    assert.deepEqual(parse(await call(event, actors.a, 'DELETE'), 200), cancelled);
    assert.equal((await logs(first)).length, 2);
    assert.equal((await logs(third)).length, 2);

    // Two last-seat requests and duplicate-user requests must both serialize on event:<id>.
    const raceEvent = await makeEvent({ expectedAttendees: 9, capacityLimit: 1 });
    const raced = await Promise.all([call(raceEvent, actors.a), call(raceEvent, actors.b)]);
    assert.deepEqual(raced.map((response) => parse(response).status).sort(), ['REGISTERED', 'WAITLISTED']);
    const duplicateEvent = await makeEvent();
    const duplicates = await Promise.all([call(duplicateEvent, actors.a), call(duplicateEvent, actors.a)]);
    assert.equal(parse(duplicates[0]).id, parse(duplicates[1]).id);
    assert.equal((await rows(duplicateEvent)).length, 1);
    assert.equal((await logs(parse(duplicates[0]))).length, 1);

    // Concurrent cancellation and admission cannot bypass a pre-existing waiter.
    const concurrent = await makeEvent();
    const incumbent = parse(await call(concurrent, actors.a));
    const waiting = parse(await call(concurrent, actors.b));
    const results = await Promise.all([call(concurrent, actors.a, 'DELETE'), call(concurrent, actors.c)]);
    assert.equal(results[0].status, 200);
    assert.equal(parse(results[1]).status, 'WAITLISTED');
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: waiting.id } })).status,
      'REGISTERED',
    );
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: incumbent.id } })).status,
      'CANCELLED',
    );
    assert.equal((await rows(concurrent)).filter((row) => row.status === 'REGISTERED').length, 1);

    // B-12 cancellation and B-14 admission must share the same resource lock.
    const cancellingEvent = await makeEvent();
    const eventRace = await Promise.all([
      call(cancellingEvent, actors.a),
      request(`/events/${cancellingEvent.id}/cancel`, { method: 'POST', token: actors.owner.token }),
    ]);
    assert([201, 404].includes(eventRace[0].status), JSON.stringify(eventRace[0]));
    assert.equal(eventRace[1].status, 201);
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: cancellingEvent.id } })).status,
      'CANCELLED',
    );
    assert((await rows(cancellingEvent)).every((row) => row.status === 'CANCELLED'));

    // Timestamp ties are deterministic by ID, regardless of database query order.
    const tied = await makeEvent();
    parse(await call(tied, actors.a));
    const tieTime = new Date();
    await prisma.registration.createMany({
      data: [
        {
          id: `b14-z-${suffix}`,
          eventId: tied.id,
          userId: actors.b.id,
          status: 'WAITLISTED',
          createdAt: tieTime,
        },
        {
          id: `b14-a-${suffix}`,
          eventId: tied.id,
          userId: actors.c.id,
          status: 'WAITLISTED',
          createdAt: tieTime,
        },
      ],
    });
    parse(await call(tied, actors.a, 'DELETE'), 200);
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: `b14-a-${suffix}` } })).status,
      'REGISTERED',
    );

    // Increasing capacity never lets a new caller jump the queue.
    const expanded = await makeEvent();
    parse(await call(expanded, actors.a));
    const older = parse(await call(expanded, actors.b));
    await prisma.event.update({ where: { id: expanded.id }, data: { capacityLimit: 2 } });
    assert.equal(parse(await call(expanded, actors.c)).status, 'WAITLISTED');
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: older.id } })).status,
      'REGISTERED',
    );

    const internal = await makeEvent({ visibility: 'INTERNAL' });
    for (const method of ['POST', 'DELETE'])
      assert.deepEqual(
        await call(internal, actors.a, method),
        await call({ id: `missing-${suffix}` }, actors.a, method),
      );
    assert.equal(parse(await call(internal, actors.manager)).status, 'REGISTERED');
    for (const status of ['DRAFT', 'CANCELLED', 'COMPLETED']) {
      const unavailable = await makeEvent({ status });
      assert.equal((await call(unavailable, actors.owner)).status, 409);
      assert.equal((await rows(unavailable)).length, 0);
    }
    for (const booking of [
      { status: 'PENDING' },
      { status: 'CANCELLED' },
      { startsAt: new Date(Date.now() - 1000) },
    ]) {
      const unavailable = await makeEvent({}, booking);
      assert.equal((await call(unavailable, actors.a)).status, 409);
      assert.equal((await rows(unavailable)).length, 0);
    }
    const noRegistration = await makeEvent();
    assert.equal((await call(noRegistration, actors.a, 'DELETE')).status, 404);
    const attended = await prisma.registration.create({
      data: { eventId: noRegistration.id, userId: actors.a.id, status: 'ATTENDED' },
    });
    assert.equal((await call(noRegistration, actors.a, 'DELETE')).status, 409);
    assert.equal(parse(await call(noRegistration, actors.b)).status, 'WAITLISTED');
    assert.equal((await logs(attended)).length, 0);

    // Audit failure on promotion must roll back BOTH cancellation and FIFO movement.
    const rollback = await makeEvent();
    const ownerRow = parse(await call(rollback, actors.a));
    const waiterRow = parse(await call(rollback, actors.b));
    const failedCreate = await makeEvent();
    guard = `b14_audit_${suffix.replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${guard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."entityType" = 'Registration' AND (NEW.action = 'promoted' OR NEW.changes->'registration'->'after'->>'eventId' = '${failedCreate.id}') THEN RAISE EXCEPTION 'B14 injected audit failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${guard} BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION ${guard}()`,
    );
    const failed = await call(rollback, actors.a, 'DELETE');
    assert.equal(failed.status, 500);
    assert.equal(failed.data.message, 'Vnitřní chyba serveru');
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: ownerRow.id } })).status,
      'REGISTERED',
    );
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: waiterRow.id } })).status,
      'WAITLISTED',
    );
    assert.equal((await logs(ownerRow)).length, 1);
    assert.equal((await logs(waiterRow)).length, 1);
    assert.equal((await call(failedCreate, actors.a)).status, 500);
    assert.equal((await rows(failedCreate)).length, 0);
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${guard} ON "AuditLog"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${guard}()`);
    guard = undefined;
    parse(await call(rollback, actors.a, 'DELETE'), 200);
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: waiterRow.id } })).status,
      'REGISTERED',
    );

    // End-to-end B-12/B-13/B-14 with no SQL event or reservation writes.
    const flowRoom = await prisma.room.create({
      data: {
        buildingId: building.id,
        code: 'flow',
        capacity: 10,
        type: 'Flow',
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
      },
    });
    const created = await request('/events', {
      method: 'POST',
      token: actors.owner.token,
      body: { title: 'B14 full HTTP flow', expectedAttendees: 1 },
    });
    assert.equal(created.status, 201);
    const flow = shared.EventSchema.parse(created.data);
    eventIds.push(flow.id);
    assert.equal(
      (
        await request('/reservations', {
          method: 'POST',
          token: actors.owner.token,
          body: {
            eventId: flow.id,
            roomId: flowRoom.id,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
          },
        })
      ).status,
      201,
    );
    assert.equal(
      (await request(`/events/${flow.id}/publish`, { method: 'POST', token: actors.owner.token })).status,
      201,
    );
    assert.equal(
      (
        await request(`/events/${flow.id}`, {
          method: 'PATCH',
          token: actors.owner.token,
          body: { registrationOpen: true },
        })
      ).status,
      200,
    );
    assert.equal(parse(await call(flow, actors.a)).status, 'REGISTERED');
    const flowWaiter = parse(await call(flow, actors.b));
    assert.equal(flowWaiter.status, 'WAITLISTED');
    parse(await call(flow, actors.a, 'DELETE'), 200);
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: flowWaiter.id } })).status,
      'REGISTERED',
    );
    assert.equal(
      (await request(`/events/${flow.id}/cancel`, { method: 'POST', token: actors.owner.token })).status,
      201,
    );
    assert.equal(parse(await call(flow, actors.b, 'DELETE'), 200).status, 'CANCELLED');
    console.log(
      'Registrace B-14 OK: actual event→reservation→publish→open→register→waitlist→cancel/promote, FIFO/rejoin/ties, capacity races, uniqueness, privacy/roles, audit rollback and replay.',
    );
  } finally {
    if (guard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${guard} ON "AuditLog"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${guard}()`);
    }
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await tx.event.deleteMany({ where: { id: { in: eventIds } } });
      if (building) {
        await tx.room.deleteMany({ where: { buildingId: building.id } });
        await tx.building.delete({ where: { id: building.id } });
      }
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    });
  }
}
