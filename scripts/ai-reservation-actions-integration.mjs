import assert from 'node:assert/strict';

/** MCP/REST proposal → explicit REST confirm → the ordinary reservation writer in the same DB transaction. */
export async function verifyAiReservationActions({ prisma, request, shared, actors, building, mcpClient }) {
  const startsAt = new Date(Date.now() + 14 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  let sequence = 0;
  const fixture = async (extra = {}) => {
    const room = await prisma.room.create({
      data: {
        buildingId: building.id,
        code: `a21-${++sequence}`,
        type: 'AI reservation test',
        capacity: 40,
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
        ...extra,
      },
    });
    const event = await prisma.event.create({
      data: {
        title: 'AI reservation confirmation',
        organizerId: actors.owner.id,
        expectedAttendees: 20,
        capacityLimit: 25,
        visibility: 'INTERNAL',
      },
    });
    return {
      room,
      event,
      input: {
        eventId: event.id,
        roomId: room.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        note: 'Poznámka potvrzená uživatelem',
      },
    };
  };
  const propose = async (f, actor = actors.owner, viaMcp = false) => {
    let data;
    if (viaMcp) {
      const result = await mcpClient.callTool({ name: 'create_reservation', arguments: f.input });
      assert(!result.isError);
      data = JSON.parse(result.content[0].text);
    } else {
      const response = await request('/ai/actions', {
        method: 'POST',
        token: actor.token,
        body: { operation: { kind: 'CREATE_RESERVATION', input: f.input } },
      });
      assert.equal(response.status, 201);
      data = response.data;
    }
    const action = shared.AiActionSchema.parse(data);
    assert.equal(action.operation.kind, 'CREATE_RESERVATION');
    assert.deepEqual(action.operation.input, f.input);
    assert.equal(action.status, 'PROPOSED');
    assert.equal(await prisma.reservation.count({ where: { eventId: f.event.id } }), 0);
    return action;
  };
  const decide = (action, decision = 'confirm', actor = actors.owner) =>
    request(`/ai/actions/${action.id}/${decision}`, { method: 'POST', token: actor.token });
  const snapshot = (f, action) =>
    Promise.all([
      prisma.aiAction.findUniqueOrThrow({ where: { id: action.id } }),
      prisma.event.findUniqueOrThrow({ where: { id: f.event.id } }),
      prisma.reservation.findMany({
        where: { OR: [{ eventId: f.event.id }, { roomId: f.room.id }] },
        orderBy: { id: 'asc' },
      }),
      prisma.auditLog.count(),
      prisma.notification.findMany({
        where: { message: { link: `/events/${f.event.id}` } },
        orderBy: { id: 'asc' },
      }),
      prisma.notificationMessage.findMany({
        where: { link: `/events/${f.event.id}` },
        orderBy: { id: 'asc' },
      }),
    ]);
  const rejected = async (f, action, status, actor = actors.owner) => {
    const before = await snapshot(f, action);
    const response = await decide(action, 'confirm', actor);
    assert.equal(response.status, status, JSON.stringify(response.data));
    assert.deepEqual(
      await snapshot(f, action),
      before,
      'Failed confirmation must roll back action, domain writes and audit.',
    );
    return response;
  };
  const checkSuccess = async (f, action, response, actor = actors.owner) => {
    assert.equal(response.status, 200, JSON.stringify(response.data));
    const saved = shared.AiActionSchema.parse(response.data);
    assert.equal(saved.id, action.id);
    assert.equal(saved.status, 'EXECUTED');
    assert.equal(saved.result.eventId, f.event.id);
    assert.equal(saved.result.reservationStatus, f.room.requiresApproval ? 'PENDING' : 'CONFIRMED');
    const rows = await prisma.reservation.findMany({ where: { eventId: f.event.id } });
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.id, saved.result.reservationId);
    assert.equal(row.requestedById, actor.id);
    assert.equal(row.roomId, f.room.id);
    assert.equal(row.startsAt.toISOString(), f.input.startsAt);
    assert.equal(row.endsAt.toISOString(), f.input.endsAt);
    assert.equal(row.note, f.input.note);
    assert.equal(row.status, saved.result.reservationStatus);
    const logs = await prisma.auditLog.findMany({ where: { entityType: 'Reservation', entityId: row.id } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].actorType, 'AI');
    assert.equal(logs[0].actorId, actor.id);
    assert.equal(
      (await prisma.event.findUniqueOrThrow({ where: { id: f.event.id } })).organizerId,
      actors.owner.id,
    );
    return saved;
  };

  for (const requiresApproval of [false, true]) {
    const f = await fixture({ requiresApproval });
    const action = await propose(f, actors.owner, !requiresApproval);
    await rejected(f, action, 404, actors.other);
    await rejected(f, action, 404, actors.admin); // admin cannot confirm another user's proposal
    const [first, replay] = await Promise.all([decide(action), decide(action)]);
    const saved = await checkSuccess(f, action, first);
    assert.deepEqual(replay, first);
    assert.deepEqual((await decide(action)).data, saved);
  }
  {
    const f = await fixture();
    const action = await propose(f, actors.admin);
    await checkSuccess(f, action, await decide(action, 'confirm', actors.admin), actors.admin);
  }
  {
    const f = await fixture();
    const action = await propose(f);
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'MEMBER' } });
    try {
      await rejected(f, action, 403);
    } finally {
      await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'ORGANIZER' } });
    }
  }
  {
    const f = await fixture();
    const action = await propose(f);
    await prisma.event.update({ where: { id: f.event.id }, data: { organizerId: actors.other.id } });
    await rejected(f, action, 404);
  }
  {
    const f = await fixture();
    const action = await propose(f);
    await prisma.room.update({ where: { id: f.room.id }, data: { capacity: 5 } });
    await rejected(f, action, 409);
  }
  {
    const f = await fixture();
    const action = await propose(f);
    await prisma.room.update({
      where: { id: f.room.id },
      data: {
        scheduleSource: null,
        scheduleSyncedAt: null,
        scheduleCoveredFrom: null,
        scheduleCoveredTo: null,
      },
    });
    const response = await rejected(f, action, 409);
    assert(response.data.details.conflicts.some((conflict) => conflict.kind === 'UNVERIFIED_SCHEDULE'));
  }
  {
    const f = await fixture();
    const action = await propose(f);
    const blocker = await prisma.event.create({
      data: { title: 'Competing booking', organizerId: actors.other.id, expectedAttendees: 20 },
    });
    await prisma.reservation.create({
      data: {
        eventId: blocker.id,
        roomId: f.room.id,
        requestedById: actors.other.id,
        startsAt,
        endsAt,
        status: 'CONFIRMED',
      },
    });
    await rejected(f, action, 409);
  }
  for (const decision of ['expired', 'cancel']) {
    const f = await fixture();
    const action = await propose(f);
    if (decision === 'expired') {
      await prisma.aiAction.update({
        where: { id: action.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      assert.equal((await decide(action)).data.status, 'EXPIRED');
    } else {
      assert.equal((await decide(action, 'cancel')).data.status, 'CANCELLED');
      assert.equal((await decide(action)).data.status, 'CANCELLED');
    }
    assert.equal(await prisma.reservation.count({ where: { eventId: f.event.id } }), 0);
  }
  {
    const f = await fixture();
    const action = await propose(f);
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION a21_reject_ai_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorType" = 'AI' AND NEW."entityType" = 'Reservation' THEN RAISE EXCEPTION 'A21 injected audit failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER a21_reject_ai_audit BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION a21_reject_ai_audit()`,
    );
    try {
      await rejected(f, action, 500);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER a21_reject_ai_audit ON "AuditLog"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION a21_reject_ai_audit()`);
    }
  }
  {
    const f = await fixture();
    const actions = await Promise.all([propose(f), propose(f)]);
    const results = await Promise.all(actions.map((action) => decide(action)));
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    const winner = results.findIndex((result) => result.status === 200);
    await checkSuccess(f, actions[winner], results[winner]);
    const loser = await prisma.aiAction.findUniqueOrThrow({ where: { id: actions[1 - winner].id } });
    assert.equal(loser.status, 'PROPOSED');
    assert.equal(loser.result, null);
  }
  console.log(
    'A21 reservation confirm OK: MCP/REST → shared writer, PENDING/CONFIRMED, same/different proposal races, live role/owner/capacity/coverage/conflict checks and audit rollback.',
  );
}
