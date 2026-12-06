import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-24: real HTTP authorization, parameterized filters and source/audit transaction boundaries. */
export async function verifyAudit({ prisma, request, shared, requireApi }) {
  const { AuditService } = requireApi('./dist/modules/audit/audit.service.js');
  const audit = new AuditService(prisma);
  const tag = randomUUID();
  const actors = {};
  for (const name of ['admin', 'organizator', 'spravce', 'student']) {
    const email = `${name}@eventos.local`;
    const session = await request('/auth/login', { method: 'POST', body: { email, password: 'eventos123' } });
    assert.equal(session.status, 201);
    actors[name] = { ...session.data.user, token: session.data.accessToken };
  }
  const owner = actors.organizator,
    foreign = actors.spravce,
    member = actors.student,
    admin = actors.admin;
  const eventIds = [],
    logIds = [],
    actionIds = [],
    entityIds = [];
  const get = async (actor, query = {}) => {
    const result = await request(`/audit?${new URLSearchParams(query)}`, { token: actor?.token });
    assert.equal(result.status, actor ? 200 : 401);
    if (actor) result.data.forEach((row) => shared.AuditLogSchema.parse(row));
    return result.data;
  };
  const addLog = async (actor, entityType, entityId, action = 'updated') => {
    const log = await prisma.$transaction((tx) =>
      audit.record(tx, actor, {
        entityType,
        entityId,
        action,
        changes: { secret: tag },
      }),
    );
    logIds.push(log.id);
    return log;
  };
  try {
    await get();
    assert.equal((await request('/audit?actorType=INVALID', { token: owner.token })).status, 400);
    assert.deepEqual(await get(owner, { entityId: "' OR TRUE --" }), []);
    // A spoofed header/body must still create a USER audit with the JWT owner's ID.
    for (const actor of [owner, foreign]) {
      const created = await request('/events', {
        method: 'POST',
        token: actor.token,
        headers: { 'X-Actor-Type': 'AI' },
        body: { title: `Audit ${tag}`, expectedAttendees: 10, actorType: 'AI', actorId: admin.id },
      });
      assert.equal(created.status, 201);
      eventIds.push(created.data.id);
      const logs = await get(actor, { entityType: 'Event', entityId: created.data.id });
      assert.equal(logs.length, 1);
      assert.equal(logs[0].actorId, actor.id);
      assert.equal(logs[0].actorType, 'USER');
      logIds.push(logs[0].id);
    }
    const [ownEvent, otherEvent] = eventIds;
    const room = await prisma.room.findFirstOrThrow();
    const reservation = await prisma.reservation.create({
      data: {
        eventId: ownEvent,
        roomId: room.id,
        requestedById: owner.id,
        startsAt: new Date('2035-01-01T10:00:00Z'),
        endsAt: new Date('2035-01-01T11:00:00Z'),
        status: 'CANCELLED',
      },
    });
    entityIds.push(reservation.id);
    const ownRegistration = await prisma.registration.create({
      data: { eventId: otherEvent, userId: member.id },
    });
    const otherRegistration = await prisma.registration.create({
      data: { eventId: otherEvent, userId: owner.id },
    });
    entityIds.push(ownRegistration.id, otherRegistration.id);
    const reservationLog = await addLog(admin, 'Reservation', reservation.id);
    const ownRegistrationLog = await addLog(foreign, 'Registration', ownRegistration.id);
    await addLog(owner, 'Registration', otherRegistration.id);
    // Acting on a foreign entity is not a read permission; neither is a guessed ID/type.
    await addLog(owner, 'Event', otherEvent);
    const orphan = await addLog(owner, 'UnknownEntity', tag);
    const systemLog = await addLog({ type: 'SYSTEM' }, 'Event', ownEvent);
    const action = await prisma.aiAction.create({
      data: {
        userId: owner.id,
        operation: { type: 'audit-test' },
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    actionIds.push(action.id);
    const aiActor = { type: 'AI', userId: owner.id, actionId: action.id };
    const change = { entityType: 'Event', entityId: ownEvent, action: 'updated', changes: { test: tag } };
    for (const status of ['PROPOSED', 'CANCELLED', 'FAILED', 'EXPIRED']) {
      await prisma.aiAction.update({ where: { id: action.id }, data: { status } });
      await assert.rejects(prisma.$transaction((tx) => audit.record(tx, aiActor, change)));
    }
    await prisma.aiAction.update({ where: { id: action.id }, data: { status: 'EXECUTED' } });
    await assert.rejects(
      prisma.$transaction((tx) => audit.record(tx, { ...aiActor, userId: member.id }, change)),
    );
    const aiLog = await addLog(aiActor, 'Event', ownEvent);
    assert.equal(aiLog.actorType, 'AI');
    assert.equal(systemLog.actorId, null);
    const ownRows = await get(owner, { entityId: ownEvent });
    assert(ownRows.some((row) => row.id === aiLog.id));
    assert.deepEqual(
      (await get(owner, { entityId: ownEvent, actorType: 'AI' })).map((r) => r.id),
      [aiLog.id],
    );
    assert.deepEqual(
      (await get(owner, { entityId: ownEvent, actorType: 'SYSTEM' })).map((r) => r.id),
      [systemLog.id],
    );
    assert.deepEqual(
      (await get(owner, { entityType: 'Reservation', entityId: reservation.id })).map((r) => r.id),
      [reservationLog.id],
    );
    const eventRows = await get(owner, { eventId: ownEvent });
    assert.deepEqual(eventRows, await get(admin, { eventId: ownEvent }));
    assert.deepEqual(new Set(eventRows.map((row) => row.entityId)), new Set([ownEvent, reservation.id]));
    assert((await get(foreign, { eventId: otherEvent })).some((row) => row.id === ownRegistrationLog.id));
    assert.deepEqual(await get(owner, { eventId: ownEvent, entityType: 'Registration' }), []);
    const from = reservationLog.createdAt.toISOString();
    const to = new Date(reservationLog.createdAt.getTime() + 1).toISOString();
    assert.deepEqual(
      (await get(owner, { eventId: ownEvent, action: 'updated', entityType: 'Reservation', from, to })).map(
        (row) => row.id,
      ),
      [reservationLog.id],
    );
    assert.deepEqual(await get(owner, { eventId: ownEvent, entityType: 'Reservation', to: from }), []);
    assert.equal(
      (await request(`/audit?${new URLSearchParams({ from, to: from })}`, { token: owner.token })).status,
      400,
    );
    const privateHistory = await request(`/audit?eventId=${otherEvent}`, { token: member.token });
    const missingHistory = await request(`/audit?eventId=${tag}`, { token: member.token });
    assert.equal(privateHistory.status, 404);
    assert.equal(missingHistory.status, 404);
    assert.deepEqual(privateHistory.data, missingHistory.data);
    for (const actor of [member, foreign]) {
      assert.deepEqual(await get(actor, { entityId: ownEvent }), []);
      assert.deepEqual(await get(actor, { entityId: reservation.id }), []);
      assert.deepEqual(
        await get(actor, { entityType: 'Registration', entityId: otherRegistration.id }),
        actor === foreign
          ? await get(admin, { entityType: 'Registration', entityId: otherRegistration.id })
          : [],
      );
    }
    assert.deepEqual(
      (await get(member)).filter((r) => logIds.includes(r.id)).map((r) => r.id),
      [ownRegistrationLog.id],
    );
    assert(
      !(await get(owner)).some(
        (r) => r.id === orphan.id || (r.entityType === 'Event' && r.entityId === otherEvent),
      ),
    );
    assert((await get(admin)).some((r) => r.id === orphan.id));
    // Public visibility and participation still do not reveal detailed event or other participants' history.
    await prisma.event.update({
      where: { id: otherEvent },
      data: { status: 'PUBLISHED', visibility: 'PUBLIC' },
    });
    assert.deepEqual(await get(member, { entityType: 'Event', entityId: otherEvent }), []);
    // Ownership continues to grant reading after role removal; the same JWT is used.
    await prisma.user.update({ where: { id: owner.id }, data: { role: 'MEMBER' } });
    assert.deepEqual(await get(owner, { entityId: ownEvent }), ownRows);
    assert.deepEqual(await get(owner, { eventId: ownEvent }), eventRows);
    await prisma.user.update({ where: { id: owner.id }, data: { role: owner.role } });

    const before = await prisma.event.findUniqueOrThrow({ where: { id: ownEvent } });
    const count = await prisma.auditLog.count({ where: { entityId: ownEvent } });
    // A late failure after BOTH writes rolls back source, audit and executed action together.
    await prisma.aiAction.update({ where: { id: action.id }, data: { status: 'PROPOSED' } });
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await tx.event.update({ where: { id: ownEvent }, data: { title: 'rolled back' } });
        await tx.aiAction.update({ where: { id: action.id }, data: { status: 'EXECUTED' } });
        await audit.record(tx, aiActor, change);
        throw new Error('late source failure');
      }),
    );
    assert.deepEqual(await prisma.event.findUniqueOrThrow({ where: { id: ownEvent } }), before);
    assert.equal(await prisma.auditLog.count({ where: { entityId: ownEvent } }), count);
    assert.equal((await prisma.aiAction.findUniqueOrThrow({ where: { id: action.id } })).status, 'PROPOSED');
    // A real audit FK failure also undoes the earlier source update.
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await tx.event.update({ where: { id: ownEvent }, data: { title: 'audit failure' } });
        await audit.record(tx, { ...owner, id: `missing-${tag}` }, change);
      }),
    );
    assert.deepEqual(await prisma.event.findUniqueOrThrow({ where: { id: ownEvent } }), before);
    assert.equal(await prisma.auditLog.count({ where: { entityId: ownEvent } }), count);
    const committed = await prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id: ownEvent }, data: { title: 'committed with audit' } });
      return audit.record(tx, owner, change);
    });
    logIds.push(committed.id);
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: ownEvent } })).title,
      'committed with audit',
    );
    assert((await get(owner, { entityId: ownEvent })).some((row) => row.id === committed.id));
    console.log(
      'Audit B-24 OK: live ownership, own registration only, no history leaks, USER header spoofing, confirmed AI/SYSTEM, commit/rollback.',
    );
  } finally {
    await prisma.user.update({ where: { id: owner.id }, data: { role: owner.role } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ id: { in: logIds } }, { entityId: { in: [...eventIds, ...entityIds] } }] },
    });
    await prisma.aiAction.deleteMany({ where: { id: { in: actionIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }
}
