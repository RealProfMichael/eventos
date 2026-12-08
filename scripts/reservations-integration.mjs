import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** All operations under test use real HTTP; SQL only prepares isolated prerequisites/failures. */
export async function verifyReservations({ prisma, request, shared, requireApi }) {
  const suffix = randomUUID();
  const userIds = [];
  let building;
  let auditGuard;
  const startsAt = new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000 + 7 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  const actors = {};
  let roomSequence = 0;
  const call = (path, body, actor = actors.owner, method = body ? 'POST' : 'GET') =>
    request(path, { method, token: actor?.token, ...(body ? { body } : {}) });
  const makeRoom = (extra = {}) =>
    prisma.room.create({
      data: {
        buildingId: building.id,
        code: `room-${++roomSequence}`,
        type: 'Reservation integration',
        capacity: 80,
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
        ...extra,
      },
    });
  const makeEvent = (extra = {}) =>
    prisma.event.create({
      data: {
        title: `B13-${suffix}`,
        organizerId: actors.owner.id,
        expectedAttendees: 10,
        capacityLimit: 20,
        visibility: 'INTERNAL',
        ...extra,
      },
    });
  const input = (event, room, extra = {}) => ({
    eventId: event.id,
    roomId: room.id,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    ...extra,
  });
  const post = (event, room, actor = actors.owner, extra = {}) =>
    call('/reservations', input(event, room, extra), actor);
  const parse = (response, status = 201) => {
    assert.equal(response.status, status, JSON.stringify(response.data));
    return shared.ReservationSchema.parse(response.data);
  };
  const race = async (operations) => {
    const results = await Promise.allSettled(operations);
    for (const result of results) assert.equal(result.status, 'fulfilled', String(result.reason));
    return results.map((result) => result.value);
  };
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
          email: `b13-${name}-${suffix}@eventos.local`,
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
      data: { code: `B13-${suffix}`, name: 'Reservation test', source: 'LOCAL' },
    });
    const room = await makeRoom();
    const event = await makeEvent();
    assert.equal((await request('/reservations')).status, 401);
    assert.equal((await request('/reservations', { method: 'POST', body: input(event, room) })).status, 401);
    assert.equal((await post(event, room, actors.member)).status, 403);
    for (const actor of [actors.other, actors.manager]) {
      const foreign = await post(event, room, actor);
      assert.equal(foreign.status, 404);
      assert.deepEqual(foreign, await post({ id: `missing-${suffix}` }, room, actor));
      assert.deepEqual(
        await call(`/reservations?eventId=${event.id}`, undefined, actor),
        await call(`/reservations?eventId=missing-${suffix}`, undefined, actor),
      );
    }
    assert.equal((await post(event, room, actors.owner, { endsAt: startsAt.toISOString() })).status, 400);
    assert.equal((await post(event, room, actors.owner, { startsAt: '2026-02-30T00:00:00Z' })).status, 400);
    assert.equal(
      (
        await post(event, room, actors.owner, {
          startsAt: new Date(Date.now() - 3_600_000).toISOString(),
          endsAt: new Date(Date.now() - 1000).toISOString(),
        })
      ).status,
      409,
    );
    assert.equal((await call('/reservations?mine=no')).status, 400);

    const created = parse(
      await post(event, room, actors.owner, {
        note: 'B13 private note',
        requestedById: actors.admin.id,
        status: 'CONFIRMED',
        actorType: 'AI',
      }),
    );
    assert.equal(created.status, 'CONFIRMED');
    assert.equal(created.requestedById, actors.owner.id);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: created.id } });
    assert.equal(audit.actorType, 'USER');
    assert.equal(audit.actorId, actors.owner.id);
    assert.deepEqual(audit.changes.reservation, { before: null, after: created });
    const { reservationWriteError } = requireApi('./dist/modules/reservations/reservation-errors.js');
    const rawCompetitor = await makeEvent();
    await assert.rejects(
      () =>
        prisma.reservation.create({
          data: {
            eventId: rawCompetitor.id,
            roomId: room.id,
            startsAt,
            endsAt,
            requestedById: actors.owner.id,
            status: 'PENDING',
          },
        }),
      (error) => {
        try {
          reservationWriteError(error);
        } catch (mapped) {
          assert.equal(
            mapped.getStatus(),
            409,
            'Map the actual Prisma/PostgreSQL exclusion error, not just a constructed unit-test error.',
          );
          return true;
        }
        return false;
      },
    );
    assert.equal(
      (await post(event, await makeRoom())).status,
      409,
      'One active reservation per event, even in a different room.',
    );
    const listed = await call(`/reservations?eventId=${event.id}`);
    assert.deepEqual(shared.ReservationSchema.array().parse(listed.data), [created]);
    assert.equal((await call(`/reservations?eventId=${event.id}&status=PENDING`)).data.length, 0);
    for (const actor of [actors.other, actors.member, actors.manager]) {
      assert.deepEqual((await call('/reservations?mine=false', undefined, actor)).data, []);
      assert.equal((await call(`/reservations?eventId=${event.id}`, undefined, actor)).status, 404);
      const cancelled = await call(`/reservations/${created.id}/cancel`, {}, actor);
      assert.equal(cancelled.status, actor === actors.member ? 403 : 404);
      if (actor !== actors.member)
        assert.deepEqual(cancelled, await call('/reservations/missing/cancel', {}, actor));
    }
    const adminList = await call(`/reservations?eventId=${event.id}`, undefined, actors.admin);
    assert.equal(adminList.data[0].id, created.id);
    assert.deepEqual((await call('/reservations?mine=true', undefined, actors.admin)).data, []);
    const check = await call(
      '/availability/check',
      {
        roomId: room.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        expectedAttendees: 1,
      },
      actors.member,
    );
    assert.equal(check.status, 200);
    assert(check.data.conflicts.some((item) => item.kind === 'RESERVATION'));
    assert(!JSON.stringify(check.data).includes('B13 private note'));

    // Role is reloaded on each request. Losing writes must not lose access to one's own records.
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'MEMBER' } });
    assert.equal((await call(`/reservations?eventId=${event.id}`)).status, 200);
    assert.equal((await call(`/reservations/${created.id}/cancel`, {})).status, 403);
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'ORGANIZER' } });

    await prisma.event.update({
      where: { id: event.id },
      data: { status: 'PUBLISHED', registrationOpen: true },
    });
    await prisma.registration.create({ data: { eventId: event.id, userId: actors.member.id } });
    const cancellations = await race([
      call(`/reservations/${created.id}/cancel`, {}),
      call(`/reservations/${created.id}/cancel`, {}),
    ]);
    for (const response of cancellations) assert.equal(parse(response).status, 'CANCELLED');
    assert.equal(await prisma.auditLog.count({ where: { entityId: created.id, action: 'cancelled' } }), 1);
    assert.equal((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).registrationOpen, false);
    assert.equal(
      await prisma.registration.count({ where: { eventId: event.id, status: 'REGISTERED' } }),
      1,
      'Cancelling a room is not cancelling the whole event/participants.',
    );
    parse(await post(await makeEvent(), room)); // cancellation releases the interval

    for (const requiresApproval of [false, true]) {
      const target = await makeRoom({ requiresApproval });
      const a = await makeEvent(),
        b = await makeEvent({ organizerId: actors.other.id });
      const responses = await race([post(a, target), post(b, target, actors.other)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      assert.equal(
        parse(responses.find((r) => r.status === 201)).status,
        requiresApproval ? 'PENDING' : 'CONFIRMED',
      );
      assert.equal(
        await prisma.reservation.count({
          where: { roomId: target.id, status: { in: ['PENDING', 'CONFIRMED'] } },
        }),
        1,
      );
      const adjacent = await makeEvent();
      parse(
        await post(adjacent, target, actors.owner, {
          startsAt: endsAt.toISOString(),
          endsAt: new Date(endsAt.getTime() + 3_600_000).toISOString(),
        }),
      );
    }
    const sameEvent = await makeEvent();
    const same = await race([post(sameEvent, await makeRoom()), post(sameEvent, await makeRoom())]);
    assert.deepEqual(same.map((r) => r.status).sort(), [201, 409]);

    const pendingEvent = await makeEvent({ registrationOpen: true, status: 'PUBLISHED' });
    const pending = parse(await post(pendingEvent, await makeRoom({ requiresApproval: true })));
    assert.equal(pending.status, 'PENDING');
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: pendingEvent.id } })).registrationOpen,
      false,
    );
    await prisma.room.update({ where: { id: pending.roomId }, data: { requiresApproval: false } });
    assert.equal(
      (await post(await makeEvent(), { id: pending.roomId })).status,
      409,
      'A pending request also blocks a later auto-confirmed request.',
    );
    assert.equal(parse(await call(`/reservations/${pending.id}/cancel`, {})).status, 'CANCELLED');

    const approvalRoom = await makeRoom({ requiresApproval: true });
    const toApprove = await makeEvent();
    const approval = parse(
      await post(toApprove, approvalRoom, actors.owner, { note: 'Private request note' }),
    );
    const decision = (row, action, actor = actors.manager, body = {}) =>
      call(`/reservations/${row.id}/${action}`, body, actor);
    const queue = () => call('/reservations/approval-queue', undefined, actors.manager);
    assert.equal((await queue()).status, 200);
    const item = (await queue()).data.find((row) => row.id === approval.id);
    assert.deepEqual(item, {
      id: approval.id,
      roomId: approval.roomId,
      startsAt: approval.startsAt,
      endsAt: approval.endsAt,
      status: 'PENDING',
      requiredCapacity: 20,
      canApprove: true,
    });
    assert.equal((await decision(approval, 'approve', actors.owner)).status, 403);
    assert.equal((await call(`/events/${toApprove.id}`, undefined, actors.manager)).status, 404);
    assert.equal(
      (await decision(approval, 'approve', actors.manager, { reason: 'x'.repeat(1001) })).status,
      400,
    );
    const replies = await race([
      decision(approval, 'approve', actors.manager, { reason: '  Ověřeno  ' }),
      decision(approval, 'approve', actors.manager, { reason: '  Ověřeno  ' }),
    ]);
    const approved = replies.map((response) => parse(response));
    assert.deepEqual(approved[0], approved[1]);
    assert.equal(approved[0].status, 'CONFIRMED');
    assert.equal(approved[0].decidedById, actors.manager.id);
    assert.equal(approved[0].note, null);
    const audits = await prisma.auditLog.findMany({ where: { entityId: approval.id, action: 'approved' } });
    assert.equal(audits.length, 1);
    assert.deepEqual(audits[0].changes.reason, { before: null, after: 'Ověřeno' });
    assert.equal((await decision(approval, 'reject')).status, 409);
    assert(!(await queue()).data.some((row) => row.id === approval.id));
    assert.equal((await call(`/events/${toApprove.id}/publish`, {})).status, 201);

    const newlyBlocked = await makeRoom({ requiresApproval: true });
    const rejected = parse(await post(await makeEvent(), newlyBlocked));
    const block = await prisma.roomBlock.create({
      data: {
        roomId: newlyBlocked.id,
        startsAt,
        endsAt,
        reason: 'B20 test block',
        createdById: actors.manager.id,
      },
    });
    const conflict = await decision(rejected, 'approve');
    assert.equal(conflict.status, 409);
    assert(conflict.data.details.conflicts.some((row) => row.kind === 'BLOCK'));
    assert.equal(
      (await prisma.reservation.findUniqueOrThrow({ where: { id: rejected.id } })).status,
      'PENDING',
    );
    assert.equal(await prisma.auditLog.count({ where: { entityId: rejected.id, action: 'approved' } }), 0);
    assert.equal(
      parse(await decision(rejected, 'reject', actors.admin, { reason: 'Výpadek místnosti' })).status,
      'REJECTED',
    );
    await prisma.roomBlock.delete({ where: { id: block.id } });
    const replacement = parse(await post(await makeEvent(), newlyBlocked));
    const opposite = await race([decision(replacement, 'approve'), decision(replacement, 'reject')]);
    assert.deepEqual(opposite.map((response) => response.status).sort(), [201, 409]);
    assert.equal(
      await prisma.auditLog.count({
        where: { entityId: replacement.id, action: { in: ['approved', 'rejected'] } },
      }),
      1,
    );
    console.log(
      'Schvalování B-20 OK: skutečné HTTP, soukromí fronty, konflikty po podání, audit a souběh rozhodnutí.',
    );

    const managerEvent = await makeEvent({ organizerId: actors.manager.id });
    parse(await post(managerEvent, await makeRoom(), actors.manager));
    const adminEvent = await makeEvent({ organizerId: actors.other.id });
    const byAdmin = parse(await post(adminEvent, await makeRoom(), actors.admin));
    assert.equal(byAdmin.requestedById, actors.admin.id);

    const deniedCase = async (eventExtra, roomExtra, expectedKind) => {
      const e = await makeEvent(eventExtra),
        r = await makeRoom(roomExtra);
      const response = await post(e, r);
      assert.equal(response.status, 409, JSON.stringify(response));
      if (expectedKind) assert(response.data.details.conflicts.some((item) => item.kind === expectedKind));
      assert.equal(await prisma.reservation.count({ where: { eventId: e.id } }), 0);
      assert.equal(await prisma.auditLog.count({ where: { entityId: e.id } }), 0);
    };
    await deniedCase({ expectedAttendees: 81 }, {}, 'CAPACITY');
    await deniedCase({ expectedAttendees: 10, capacityLimit: 81 }, {}, 'CAPACITY');
    await deniedCase({}, { isActive: false }, 'INACTIVE_ROOM');
    await deniedCase({}, { validTo: new Date(startsAt.getTime() - 1) }, 'UNVERIFIED_SCHEDULE');
    await deniedCase(
      {},
      { scheduleSource: null, scheduleSyncedAt: null, scheduleCoveredFrom: null, scheduleCoveredTo: null },
      'UNVERIFIED_SCHEDULE',
    );
    await deniedCase(
      {},
      { scheduleSource: 'LIVE', scheduleSyncedAt: new Date(Date.now() - 90_000_000) },
      'UNVERIFIED_SCHEDULE',
    );
    await deniedCase({ status: 'CANCELLED' }, {});
    await deniedCase({ status: 'COMPLETED' }, {});
    const crowded = await makeEvent({ expectedAttendees: 1, capacityLimit: null });
    await prisma.registration.createMany({
      data: [actors.member, actors.other].map((user) => ({ eventId: crowded.id, userId: user.id })),
    });
    assert.equal((await post(crowded, await makeRoom())).status, 409);

    const blocked = await makeRoom();
    await prisma.roomBlock.create({
      data: {
        roomId: blocked.id,
        startsAt,
        endsAt,
        reason: 'B13 test block',
        createdById: actors.manager.id,
      },
    });
    const blockedResponse = await post(await makeEvent(), blocked);
    assert.equal(blockedResponse.status, 409);
    assert(blockedResponse.data.details.conflicts.some((item) => item.kind === 'BLOCK'));
    const teaching = await makeRoom();
    const slot = await prisma.scheduleSlot.create({
      data: {
        roomId: teaching.id,
        sourceKey: `B13-${suffix}`,
        sourceKind: 'J',
        title: 'Teaching',
        startTime: '00:00',
        endTime: '01:00',
        dateFrom: startsAt,
        dateTo: endsAt,
        year: 'test',
        raw: {},
      },
    });
    await prisma.scheduleOccurrence.create({
      data: { slotId: slot.id, roomId: teaching.id, startsAt, endsAt },
    });
    const teachingResponse = await post(await makeEvent(), teaching);
    assert.equal(teachingResponse.status, 409);
    assert(teachingResponse.data.details.conflicts.some((item) => item.kind === 'SCHEDULE'));
    assert.equal((await post(await makeEvent(), { id: 'missing-room' })).status, 404);

    for (const status of ['CANCELLED', 'COMPLETED']) {
      const e = await makeEvent(),
        r = parse(await post(e, await makeRoom()));
      await prisma.event.update({ where: { id: e.id }, data: { status } });
      assert.equal((await call(`/reservations/${r.id}/cancel`, {})).status, 409);
      assert.equal((await prisma.reservation.findUniqueOrThrow({ where: { id: r.id } })).status, 'CONFIRMED');
    }
    const historyEvent = await makeEvent(),
      historical = parse(await post(historyEvent, await makeRoom()));
    await prisma.reservation.update({
      where: { id: historical.id },
      data: { startsAt: new Date(Date.now() - 7_200_000), endsAt: new Date(Date.now() - 3_600_000) },
    });
    assert.equal((await call(`/reservations/${historical.id}/cancel`, {})).status, 409);
    await prisma.reservation.update({ where: { id: historical.id }, data: { status: 'REJECTED' } });
    assert.equal((await call(`/reservations/${historical.id}/cancel`, {})).status, 409);

    // Force the last write to fail: reservation, registrationOpen and both audits must roll back.
    const rollbackEvent = await makeEvent({ registrationOpen: true }),
      rollbackRoom = await makeRoom();
    const cancelRollbackEvent = await makeEvent();
    const cancelRollback = parse(await post(cancelRollbackEvent, await makeRoom()));
    await prisma.event.update({
      where: { id: cancelRollbackEvent.id },
      data: { registrationOpen: true, status: 'PUBLISHED' },
    });
    auditGuard = `b13_audit_${suffix.replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${auditGuard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."entityType" = 'Reservation' THEN RAISE EXCEPTION 'B13 audit failure'; END IF; RETURN NEW; END; $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${auditGuard} BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION ${auditGuard}()`,
    );
    const failure = await post(rollbackEvent, rollbackRoom);
    assert.equal(failure.status, 500);
    assert.equal(failure.data.message, 'Vnitřní chyba serveru');
    assert.equal(await prisma.reservation.count({ where: { eventId: rollbackEvent.id } }), 0);
    assert.equal(await prisma.auditLog.count({ where: { entityId: rollbackEvent.id } }), 0);
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: rollbackEvent.id } })).registrationOpen,
      true,
    );
    assert.equal((await call(`/reservations/${cancelRollback.id}/cancel`, {})).status, 500);
    assert.equal(
      (await prisma.reservation.findUniqueOrThrow({ where: { id: cancelRollback.id } })).status,
      'CONFIRMED',
    );
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: cancelRollbackEvent.id } })).registrationOpen,
      true,
    );
    assert.equal(
      await prisma.auditLog.count({ where: { entityId: cancelRollback.id, action: 'cancelled' } }),
      0,
    );
    assert.equal(await prisma.auditLog.count({ where: { entityId: cancelRollbackEvent.id } }), 0);
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${auditGuard} ON "AuditLog"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${auditGuard}()`);
    auditGuard = undefined;
    const recovered = parse(await post(rollbackEvent, rollbackRoom));
    assert.equal(
      parse(await call(`/reservations/${recovered.id}/cancel`, {}, actors.admin)).status,
      'CANCELLED',
    );

    // B-12 is accepted: every CI integration must prove this HTTP flow, not just SQL prerequisites.
    const createEvent = await call('/events', { title: 'B13 real event flow', expectedAttendees: 10 });
    assert.equal(createEvent.status, 201, 'B-13 acceptance requires actual B-12 event creation.');
    const actualEvent = shared.EventSchema.parse(createEvent.data);
    const actualBooking = parse(
      await post(
        actualEvent,
        await makeRoom({ scheduleCoveredTo: new Date(endsAt.getTime() + 2 * 86_400_000) }),
      ),
    );
    const actualDetail = await call(`/events/${actualEvent.id}`);
    assert.equal(actualDetail.status, 200);
    assert.deepEqual(shared.EventDetailSchema.parse(actualDetail.data).reservations, [actualBooking]);
    assert.equal((await call(`/events/${actualEvent.id}/publish`, {})).status, 201);
    assert.equal(
      (await call(`/events/${actualEvent.id}`, { registrationOpen: true }, actors.owner, 'PATCH')).status,
      200,
    );
    const enrolled = await call(`/events/${actualEvent.id}/registrations`, {}, actors.member);
    assert.equal(enrolled.status, 201, JSON.stringify(enrolled.data));
    const enrollment = shared.RegistrationSchema.parse(enrolled.data);
    const inbox = async () =>
      shared.NotificationSchema.array().parse((await call('/notifications', undefined, actors.member)).data);
    const outage = await call(
      '/room-blocks',
      {
        roomId: actualBooking.roomId,
        startsAt: actualBooking.startsAt,
        endsAt: actualBooking.endsAt,
        reason: 'Výpadek',
      },
      actors.manager,
    );
    assert.equal(outage.status, 201, JSON.stringify(outage.data));
    assert.deepEqual(outage.data.affectedReservationIds, [actualBooking.id]);
    assert.equal((await call(`/events/${actualEvent.id}`)).data.registrationOpen, false);
    assert.equal(
      (await inbox()).filter(
        (notice) => notice.link === `/events/${actualEvent.id}` && notice.type === 'room.blocked',
      ).length,
      1,
    );
    const path = `/reservations/${actualBooking.id}`;
    const patch = (body, actor = actors.owner) => call(path, body, actor, 'PATCH');
    const target = await makeRoom({ capacity: 10 });
    const options = await call(`${path}/alternatives`);
    assert.equal(options.status, 200, JSON.stringify(options.data));
    const choices = shared.ReservationAlternativeSchema.array().parse(options.data);
    assert(
      choices.some((choice) => choice.room.id === target.id && choice.startsAt === actualBooking.startsAt),
    );
    assert(
      choices.some(
        (choice) => choice.room.id === actualBooking.roomId && choice.startsAt !== actualBooking.startsAt,
      ),
    );
    for (const actor of [actors.other, actors.manager, actors.member]) {
      assert.equal((await patch({ roomId: target.id }, actor)).status, 403);
      assert.equal((await call(`${path}/alternatives`, undefined, actor)).status, 403);
    }
    assert.equal((await patch({ endsAt: actualBooking.startsAt })).status, 400);
    await post(await makeEvent({ capacityLimit: 10 }), target).then((response) => parse(response));
    const stale = await patch({ roomId: target.id });
    assert.equal(stale.status, 409, JSON.stringify(stale.data));
    assert(stale.data.details.conflicts.some((item) => item.kind === 'RESERVATION'));
    assert(stale.data.details.alternatives.every((item) => item.room.id !== target.id));
    assert.equal((await call(`/events/${actualEvent.id}`)).data.reservations[0].roomId, actualBooking.roomId);
    assert.equal(
      await prisma.auditLog.count({ where: { entityId: actualBooking.id, action: 'changed' } }),
      0,
    );
    const free = await makeRoom();
    assert(!(await inbox()).some((notice) => notice.type === 'reservation.changed'));
    const moved = parse(await patch({ roomId: free.id }), 200);
    assert.equal(moved.roomId, free.id);
    assert.equal(moved.status, 'CONFIRMED');
    assert.equal((await inbox()).filter((notice) => notice.type === 'reservation.changed').length, 1);
    assert.equal((await patch({ roomId: actualBooking.roomId, expectedSlot: actualBooking })).status, 409);
    assert.equal((await call(`/events/${actualEvent.id}`)).data.registrationOpen, false);
    assert.equal(
      (await call(`/events/${actualEvent.id}`, { registrationOpen: true }, actors.owner, 'PATCH')).status,
      200,
    );
    const needsApproval = await makeRoom({ requiresApproval: true });
    const movedPending = parse(await patch({ roomId: needsApproval.id }), 200);
    assert.equal(movedPending.status, 'PENDING');
    assert.equal(movedPending.decidedAt, null);
    assert.equal((await call(`/events/${actualEvent.id}`)).data.registrationOpen, false);
    assert.equal(
      (await prisma.registration.findUniqueOrThrow({ where: { id: enrollment.id } })).status,
      'REGISTERED',
    );
    const moveAudit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: movedPending.id, action: 'changed' },
      orderBy: { createdAt: 'desc' },
    });
    assert.deepEqual(moveAudit.changes.reservation, { before: moved, after: movedPending });
    assert.equal(parse(await call(`${path}/cancel`, {})).status, 'CANCELLED');
    const afterCancel = shared.EventDetailSchema.parse((await call(`/events/${actualEvent.id}`)).data);
    assert.equal(afterCancel.registrationOpen, false);
    assert.equal(afterCancel.reservations[0].status, 'CANCELLED');
    console.log(
      'Rezervace B-13 OK: actual HTTP event→reservation→publish→open→cancel, PENDING/CONFIRMED races, same-event locking, cancellation/replay, privacy/roles, coverage/capacity and atomic audit rollback.',
    );
    console.log(
      'Přesun B-21/B-22 OK: outage closes signups, verified alternatives, stale slot 409 and rollback, move, reapproval and retained enrollment.',
    );
  } finally {
    if (auditGuard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${auditGuard} ON "AuditLog"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${auditGuard}()`);
    }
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
        await tx.room.deleteMany({ where: { buildingId: building.id } });
        await tx.building.delete({ where: { id: building.id } });
      }
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    });
  }
}
