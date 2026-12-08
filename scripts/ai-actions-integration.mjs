import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyAiReservationActions } from './ai-reservation-actions-integration.mjs';
import { verifyAiActionStorage } from './ai-action-storage-integration.mjs';

/** Real REST + MCP HTTP + PostgreSQL; no provider/key needed and no business writes are expected. */
export async function verifyAiActions({ root, base, prisma, request, shared }) {
  const suffix = randomUUID();
  const actors = {};
  const userIds = [];
  let building;
  let mcp;
  const clients = [];
  const post = (operation, actor = actors.owner, extra = {}) =>
    request('/ai/actions', { method: 'POST', token: actor?.token, body: { operation, ...extra } });
  const snapshot = () =>
    Promise.all([
      prisma.event.findMany({ where: { organizerId: { in: userIds } }, orderBy: { id: 'asc' } }),
      prisma.reservation.findMany({
        where: { event: { organizerId: { in: userIds } } },
        orderBy: { id: 'asc' },
      }),
      prisma.registration.findMany({
        where: { event: { organizerId: { in: userIds } } },
        orderBy: { id: 'asc' },
      }),
      prisma.auditLog.count(),
    ]);
  const readDatabaseTime = async () => {
    const [{ now }] = await prisma.$queryRaw`SELECT clock_timestamp() AS now`;
    return now.getTime();
  };
  const validate = async (dto, actor, { before, after }) => {
    const action = shared.AiActionSchema.parse(dto);
    assert.equal(action.status, 'PROPOSED');
    assert.equal(action.result, null);
    assert.equal(dto.userId, undefined);
    const row = await prisma.aiAction.findUniqueOrThrow({ where: { id: action.id } });
    assert.equal(row.userId, actor.id);
    assert.deepEqual(row.operation, action.operation);
    assert.equal(row.status, 'PROPOSED');
    assert.equal(row.result, null);
    assert.equal(row.expiresAt.toISOString(), action.expiresAt);
    const expiresAt = row.expiresAt.getTime();
    const ttl = 10 * 60_000;
    assert(
      expiresAt >= before + ttl,
      'Proposal expires less than ten minutes after the pre-request DB time.',
    );
    assert(
      expiresAt <= after + ttl,
      'Proposal expires more than ten minutes after the post-request DB time.',
    );
    return action;
  };
  try {
    const template = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
    for (const [name, role] of [
      ['owner', 'ORGANIZER'],
      ['other', 'ORGANIZER'],
      ['manager', 'SPACE_MANAGER'],
      ['member', 'MEMBER'],
      ['admin', 'ADMIN'],
      ['limited', 'MEMBER'],
    ]) {
      const user = await prisma.user.create({
        data: {
          email: `a20-${name}-${suffix}@eventos.local`,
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
      data: { code: `A20-${suffix}`, name: 'AI proposals', source: 'LOCAL' },
    });
    const room = await prisma.room.create({
      data: { buildingId: building.id, code: 'proposal', type: 'test', capacity: 30, source: 'LOCAL' },
    });
    const draft = await prisma.event.create({
      data: {
        title: 'Private draft',
        organizerId: actors.owner.id,
        expectedAttendees: 20,
        visibility: 'INTERNAL',
      },
    });
    const publicEvent = await prisma.event.create({
      data: {
        title: 'Public event',
        organizerId: actors.owner.id,
        expectedAttendees: 20,
        status: 'PUBLISHED',
      },
    });
    const reservation = await prisma.reservation.create({
      data: {
        eventId: publicEvent.id,
        roomId: room.id,
        requestedById: actors.owner.id,
        status: 'CONFIRMED',
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 90_000_000),
      },
    });
    const operations = [
      { kind: 'CREATE_EVENT', input: { title: 'AI proposed event', expectedAttendees: 20 } },
      {
        kind: 'CREATE_RESERVATION',
        input: {
          eventId: draft.id,
          roomId: room.id,
          startsAt: reservation.startsAt.toISOString(),
          endsAt: reservation.endsAt.toISOString(),
        },
      },
      { kind: 'CANCEL_RESERVATION', reservationId: reservation.id },
      { kind: 'REGISTER_FOR_EVENT', eventId: publicEvent.id },
    ];
    const beforeDomain = await snapshot();
    assert.equal(
      (await request('/ai/actions', { method: 'POST', body: { operation: operations[0] } })).status,
      401,
    );
    for (const operation of operations) {
      const before = await readDatabaseTime();
      const response = await post(operation);
      const after = await readDatabaseTime();
      assert.equal(response.status, 201, JSON.stringify(response.data));
      await validate(response.data, actors.owner, { before, after });
    }
    // Unknown top-level fields cannot override identity, expiry, status or execution result.
    for (const extra of [
      { userId: actors.admin.id },
      { status: 'EXECUTED' },
      { actorType: 'SYSTEM' },
      { expiresAt: '2099-01-01T00:00:00Z' },
      { result: {} },
    ])
      assert.equal((await post(operations[0], actors.owner, extra)).status, 400);
    for (const operation of [
      { kind: 'CHANGE_RESERVATION', reservationId: reservation.id, input: { roomId: room.id } },
      { kind: 'NOTIFY_ATTENDEES', input: { eventId: publicEvent.id, message: 'No sending' } },
      { kind: 'CREATE_RESERVATION', input: { ...operations[1].input, endsAt: operations[1].input.startsAt } },
      { kind: 'CREATE_EVENT', input: { title: 'x', expectedAttendees: -1 } },
    ])
      assert.equal((await post(operation)).status, 400);
    const count = await prisma.aiAction.count();
    for (const operation of operations.slice(0, 3))
      assert.equal((await post(operation, actors.member)).status, 403);
    for (const actor of [actors.other, actors.manager]) {
      const foreign = await post(operations[1], actor);
      const missing = await post(
        { ...operations[1], input: { ...operations[1].input, eventId: 'missing' } },
        actor,
      );
      assert.equal(foreign.status, 404);
      assert.deepEqual(foreign, missing);
      assert.deepEqual(
        await post(operations[2], actor),
        await post({ kind: 'CANCEL_RESERVATION', reservationId: 'missing' }, actor),
      );
      assert.equal((await post({ kind: 'REGISTER_FOR_EVENT', eventId: draft.id }, actor)).status, 404);
    }
    assert.equal(
      (await post({ ...operations[1], input: { ...operations[1].input, roomId: 'missing' } })).status,
      404,
    );
    assert.equal(await prisma.aiAction.count(), count, 'Rejected proposals must not be persisted.');
    const beforeMember = await readDatabaseTime();
    const member = await post(operations[3], actors.member);
    const afterMember = await readDatabaseTime();
    assert.equal(member.status, 201);
    await validate(member.data, actors.member, { before: beforeMember, after: afterMember });
    const beforeAdmin = await readDatabaseTime();
    const admin = await post(operations[2], actors.admin);
    const afterAdmin = await readDatabaseTime();
    assert.equal(admin.status, 201);
    await validate(admin.data, actors.admin, { before: beforeAdmin, after: afterAdmin });
    // Current role is read by the guard even when the previously issued JWT still exists.
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'MEMBER' } });
    assert.equal((await post(operations[0])).status, 403);
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'ORGANIZER' } });

    const requireMcp = createRequire(resolve(root, 'apps/mcp/package.json'));
    const { Client } = await import(
      pathToFileURL(requireMcp.resolve('@modelcontextprotocol/sdk/client/index.js')).href
    );
    const { StreamableHTTPClientTransport } = await import(
      pathToFileURL(requireMcp.resolve('@modelcontextprotocol/sdk/client/streamableHttp.js')).href
    );
    const { startMcpHttp } = await import(pathToFileURL(resolve(root, 'apps/mcp/dist/http.js')).href);
    mcp = await startMcpHttp({ baseUrl: base, port: 0 });
    const url = new URL(`http://127.0.0.1:${mcp.address().port}/mcp`);
    async function connect(actor) {
      const client = new Client({ name: 'a20-integration', version: '1.0.0' });
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(url, {
          requestInit: { headers: { Authorization: `Bearer ${actor.token}` } },
        }),
      );
      return client;
    }
    const ownerClient = await connect(actors.owner);
    const otherClient = await connect(actors.other);
    const memberClient = await connect(actors.member);
    const listed = (await ownerClient.listTools()).tools;
    assert.equal(listed.length, 10);
    assert(!listed.some((tool) => /confirm|execute/.test(tool.name)));
    for (const [name, args] of [
      ['create_event', operations[0].input],
      ['create_reservation', operations[1].input],
      ['cancel_reservation', { reservationId: reservation.id }],
      ['register_for_event', { eventId: publicEvent.id }],
    ]) {
      assert.equal(listed.find((tool) => tool.name === name).annotations.readOnlyHint, false);
      const before = await readDatabaseTime();
      const result = await ownerClient.callTool({ name, arguments: args });
      const after = await readDatabaseTime();
      assert(!result.isError, name);
      await validate(JSON.parse(result.content[0].text), actors.owner, { before, after });
    }
    const beforeRace = await readDatabaseTime();
    const race = await Promise.all(
      [ownerClient, otherClient].map((client) =>
        client.callTool({ name: 'create_event', arguments: operations[0].input }),
      ),
    );
    const afterRace = await readDatabaseTime();
    const raceActions = await Promise.all(
      race.map((result, index) => {
        assert(!result.isError);
        return validate(JSON.parse(result.content[0].text), index ? actors.other : actors.owner, {
          before: beforeRace,
          after: afterRace,
        });
      }),
    );
    assert.notEqual(raceActions[0].id, raceActions[1].id);
    assert(
      (
        await otherClient.callTool({
          name: 'cancel_reservation',
          arguments: { reservationId: reservation.id },
        })
      ).isError,
    );
    assert((await memberClient.callTool({ name: 'create_event', arguments: operations[0].input })).isError);
    assert(
      (
        await ownerClient.callTool({
          name: 'create_reservation',
          arguments: { ...operations[1].input, endsAt: operations[1].input.startsAt },
        })
      ).isError,
    );
    for (const name of ['confirm_action', 'execute_action'])
      assert((await ownerClient.callTool({ name, arguments: { id: member.data.id } })).isError);
    const decide = (id, decision, actor = actors.owner) =>
      request(`/ai/actions/${id}/${decision}`, {
        method: 'POST',
        token: actor.token,
      });
    for (const kind of ['CANCEL_RESERVATION', 'REGISTER_FOR_EVENT']) {
      const row = await prisma.aiAction.findFirstOrThrow({
        where: { userId: actors.owner.id, operation: { path: ['kind'], equals: kind } },
      });
      const beforeAction = await prisma.aiAction.findUniqueOrThrow({ where: { id: row.id } });
      assert.equal((await decide(row.id, 'confirm', actors.other)).status, 404);
      assert.equal((await decide(row.id, 'confirm')).status, 409);
      assert.deepEqual(await prisma.aiAction.findUniqueOrThrow({ where: { id: row.id } }), beforeAction);
      assert.deepEqual(
        await snapshot(),
        beforeDomain,
        'Unsupported confirmation must not write domain data or audit.',
      );
    }
    assert.equal((await decide(member.data.id, 'confirm', actors.member)).status, 409);
    assert.equal((await decide(member.data.id, 'cancel', actors.member)).data.status, 'CANCELLED');
    assert.deepEqual(
      await snapshot(),
      beforeDomain,
      'Neither proposals nor unsupported confirmation may change domain data or audit.',
    );
    // REST-created concepts resolve through exactly the same owner/role/AI-audit path as chat proposals.
    const conceptResponse = await post({
      ...operations[0],
      input: { ...operations[0].input, registrationOpen: true },
    });
    assert.equal(conceptResponse.status, 201);
    const concept = shared.AiActionSchema.parse(conceptResponse.data);
    assert.equal(concept.operation.input.registrationOpen, false);
    assert.equal((await decide(concept.id, 'confirm', actors.other)).status, 404);
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'MEMBER' } });
    assert.equal((await decide(concept.id, 'confirm')).status, 403);
    await prisma.user.update({ where: { id: actors.owner.id }, data: { role: 'ORGANIZER' } });
    const confirmations = await Promise.all([decide(concept.id, 'confirm'), decide(concept.id, 'confirm')]);
    assert(confirmations.every((result) => result.status === 200));
    assert.deepEqual(confirmations[0], confirmations[1]);
    const executed = shared.AiActionSchema.parse(confirmations[0].data);
    assert.equal(executed.status, 'EXECUTED');
    const created = await prisma.event.findUniqueOrThrow({ where: { id: executed.result.eventId } });
    assert.equal(created.status, 'DRAFT');
    assert.equal(created.registrationOpen, false);
    const audit = await prisma.auditLog.findMany({ where: { entityId: created.id } });
    assert.equal(audit.length, 1);
    assert.equal(audit[0].actorType, 'AI');
    assert.equal(audit[0].actorId, actors.owner.id);
    await verifyAiActionStorage({
      prisma,
      request,
      shared,
      actor: actors.limited,
      client: await connect(actors.limited),
      eventId: publicEvent.id,
      executed,
    });
    await verifyAiReservationActions({ prisma, request, shared, actors, building, mcpClient: ownerClient });
    console.log(
      'AI proposals OK: shared resolver/AI audit, REST concept confirmation/replay, unsupported types without writes, owner/role isolation and four MCP tools.',
    );
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    if (mcp) await new Promise((done) => mcp.close(done));
    await prisma.aiAction.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.event.deleteMany({ where: { organizerId: { in: userIds } } });
    if (building) {
      await prisma.room.deleteMany({ where: { buildingId: building.id } });
      await prisma.building.delete({ where: { id: building.id } });
    }
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}
