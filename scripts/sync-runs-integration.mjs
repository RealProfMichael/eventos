import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

export async function createSyncSource() {
  const code = `SYNC-${randomUUID()}`;
  const roomTemplate = JSON.parse(
    readFileSync(new URL('../fixtures/stag/rooms/J.json', import.meta.url), 'utf8'),
  ).mistnostInfo[0];
  const block = JSON.parse(
    readFileSync(new URL('../fixtures/stag/edge-cases/room-block.json', import.meta.url), 'utf8'),
  ).rozvrhovaAkce[0];
  let nextGate;
  const state = { code, catalogFails: false, failedRoom: null, requests: 0 };
  const server = createServer(async (request, response) => {
    state.requests++;
    const gate = nextGate;
    nextGate = undefined;
    if (gate) {
      gate.enter();
      await gate.wait;
    }
    const url = new URL(request.url, 'http://localhost');
    response.setHeader('Content-Type', 'application/json');
    if (state.catalogFails || (state.failedRoom && url.searchParams.get('mistnost') === state.failedRoom)) {
      response.writeHead(503).end();
      return;
    }
    if (url.pathname.endsWith('/getCiselnik'))
      response.end(
        JSON.stringify({ ciselnikItem: [{ domena: 'BUDOVA', key: code, nazev: 'Sync run test' }] }),
      );
    else if (url.pathname.endsWith('/getMistnostiInfo'))
      response.end(
        JSON.stringify({
          mistnostInfo: ['MAIN', 'SECOND'].map((room) => ({
            ...roomTemplate,
            zkrBudovy: code,
            cisloMistnosti: room,
            identifikatorMistnost: `${code}-${room}`,
            typCiselne: 'U',
            spolecnyFond: 'ano',
            kapacita: 60,
            provozOd: null,
            provozDo: null,
          })),
        }),
      );
    else
      response.end(
        JSON.stringify({
          rozvrhovaAkce: [{ ...block, budova: code, mistnost: url.searchParams.get('mistnost') }],
        }),
      );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  server.unref();
  return {
    ...state,
    get requests() {
      return state.requests;
    },
    set catalogFails(value) {
      state.catalogFails = value;
    },
    set failedRoom(value) {
      state.failedRoom = value;
    },
    url: `http://127.0.0.1:${server.address().port}`,
    holdNext() {
      assert(!nextGate);
      let enter, release;
      const entered = new Promise((resolve) => {
        enter = resolve;
      });
      const wait = new Promise((resolve) => {
        release = resolve;
      });
      nextGate = { enter, wait };
      return { entered, release };
    },
    async close() {
      nextGate = undefined;
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function until(action, condition, message) {
  const deadline = Date.now() + 15_000;
  while (true) {
    const value = await action();
    if (condition(value)) return value;
    assert(Date.now() < deadline, message);
    await new Promise((done) => setTimeout(done, 25));
  }
}

export async function verifySyncRuns({ prisma, request, requireApi, shared, source }) {
  const { StagClient } = requireApi('./dist/modules/stag-sync/stag.client.js');
  const { StagCatalogImporter } = requireApi('./dist/modules/stag-sync/stag.catalog.js');
  const { StagScheduleImporter } = requireApi('./dist/modules/stag-sync/stag.schedule-import.js');
  const { StagSyncRuns } = requireApi('./dist/modules/stag-sync/stag.sync-runs.js');
  const { StagSyncScheduler } = requireApi('./dist/modules/stag-sync/stag.sync-scheduler.js');
  const { createSyncRun, renewSyncRun } = requireApi('./dist/modules/stag-sync/stag.sync-lease.js');
  const { EventEmitter2 } = requireApi('@nestjs/event-emitter');
  const { ConfigService } = requireApi('@nestjs/config');
  const { SchedulerRegistry } = requireApi('@nestjs/schedule');
  const runIds = new Set();
  const input = {
    kind: 'full',
    buildingCodes: [source.code],
    from: '2026-12-20T23:00:00Z',
    to: '2026-12-23T23:00:00Z',
  };
  let eventId, scheduler, localRuns, held;
  const adminSession = await request('/auth/login', {
    method: 'POST',
    body: { email: 'admin@eventos.local', password: 'eventos123' },
  });
  assert.equal(adminSession.status, 201);
  const token = adminSession.data.accessToken;
  const actor = adminSession.data.user;
  const runs = async () => {
    const response = await request('/admin/stag/runs?limit=100', { token });
    assert.equal(response.status, 200);
    return shared.StagSyncRunSchema.array().parse(response.data);
  };
  const waitFor = (id) =>
    until(
      async () => (await runs()).find((run) => run.id === id),
      (run) => run && run.status !== 'running' && !run.stats?.eventPending,
      `Sync run ${id} did not finish.`,
    );
  const start = async (body = input) => {
    const result = await request('/admin/stag/sync', { method: 'POST', token, body });
    assert.equal(result.status, 202);
    shared.StagSyncAcceptedSchema.parse(result.data);
    runIds.add(result.data.runId);
    return result.data.runId;
  };
  const client = new StagClient({ baseUrl: source.url, cacheTtlMs: 0, maxAttempts: 1 });
  const catalog = new StagCatalogImporter(prisma, client),
    schedules = new StagScheduleImporter(prisma, client);
  try {
    assert.equal(
      source.requests,
      0,
      'Disabled cron must not call STAG during startup or unrelated API tests.',
    );
    assert.equal((await request('/admin/stag/runs')).status, 401);
    assert.equal((await request('/admin/stag/sync', { method: 'POST', body: input })).status, 401);
    for (const email of ['student', 'organizator', 'spravce']) {
      const session = await request('/auth/login', {
        method: 'POST',
        body: { email: `${email}@eventos.local`, password: 'eventos123' },
      });
      assert.equal((await request('/admin/stag/runs', { token: session.data.accessToken })).status, 403);
      assert.equal(
        (await request('/admin/stag/sync', { method: 'POST', token: session.data.accessToken, body: input }))
          .status,
        403,
      );
    }
    assert.equal((await request('/admin/stag/runs?limit=0', { token })).status, 400);
    assert.equal(
      (await request('/admin/stag/sync', { method: 'POST', token, body: { ...input, buildingCodes: [] } }))
        .status,
      400,
    );
    held = source.holdNext();
    const firstId = await start();
    await held.entered;
    assert.equal((await runs()).find((run) => run.id === firstId).status, 'running');
    assert.equal((await request('/admin/stag/sync', { method: 'POST', token, body: input })).status, 409);
    await assert.rejects(
      () => createSyncRun(prisma, 'full', {}),
      'A second process is also rejected by the database coordinator.',
    );
    await assert.rejects(
      () => prisma.syncRun.create({ data: { kind: 'full', status: 'running' } }),
      'The unique partial index protects bypasses, too.',
    );
    await prisma.$executeRaw`UPDATE "SyncRun" SET "leaseExpiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '30 seconds' WHERE id = ${firstId}`;
    await renewSyncRun(prisma, firstId);
    const renewed = await prisma.syncRun.findUniqueOrThrow({ where: { id: firstId } });
    assert(renewed.leaseExpiresAt.getTime() - Date.now() > 100_000);
    held.release();
    held = undefined;
    const first = await waitFor(firstId);
    assert.equal(first.status, 'success');
    assert.equal(first.error, null);
    assert.equal(first.stats.requestedById, actor.id);
    assert.equal(first.stats.catalog.rooms, 2);
    assert.equal(first.stats.roomResults.filter((row) => row.status === 'success').length, 2);
    const rooms = await prisma.room.findMany({
      where: { building: { code: source.code } },
      orderBy: { code: 'asc' },
    });
    assert(rooms.every((room) => room.scheduleSource === 'LIVE'));
    const missingScope = await waitFor(
      await start({ ...input, kind: 'schedules', buildingCodes: [source.code, 'MISSING_BUILDING'] }),
    );
    assert.equal(missingScope.status, 'failed');
    assert.equal(missingScope.error, 'ROOM_SELECTION_NOT_READY');
    const main = rooms.find((room) => room.code === 'MAIN');
    const occupancy = await request(`/rooms/${main.id}/occupancy?from=${input.from}&to=${input.to}`, {
      token,
    });
    assert.equal(occupancy.status, 200);
    assert.equal(occupancy.data.coverage.verified, true);
    assert.equal(occupancy.data.items.length, 1);
    const existing = await prisma.event.create({
      data: {
        title: 'Sync conflict detection',
        organizerId: actor.id,
        expectedAttendees: 20,
        reservations: {
          create: {
            roomId: main.id,
            startsAt: new Date('2026-12-21T08:00Z'),
            endsAt: new Date('2026-12-21T09:00Z'),
            status: 'CONFIRMED',
            requestedById: actor.id,
          },
        },
      },
      include: { reservations: true },
    });
    eventId = existing.id;
    const repeated = await waitFor(await start());
    assert.equal(repeated.status, 'success');
    assert(repeated.stats.affectedReservationIds.includes(existing.reservations[0].id));
    assert.deepEqual(
      await prisma.reservation.findUnique({ where: { id: existing.reservations[0].id } }),
      existing.reservations[0],
    );

    const before = await prisma.room.findMany({
      where: { id: { in: rooms.map((room) => room.id) } },
      orderBy: { code: 'asc' },
    });
    source.catalogFails = true;
    const failed = await waitFor(await start());
    source.catalogFails = false;
    assert.equal(failed.status, 'failed');
    assert.equal(failed.error, 'HTTP');
    assert.deepEqual(
      await prisma.room.findMany({
        where: { id: { in: rooms.map((room) => room.id) } },
        orderBy: { code: 'asc' },
      }),
      before,
    );
    source.failedRoom = 'MAIN';
    const partial = await waitFor(await start());
    source.failedRoom = null;
    assert.equal(partial.status, 'failed');
    assert.equal(partial.error, 'SOME_ROOMS_FAILED');
    assert(partial.stats.roomResults.some((row) => row.roomCode === 'MAIN' && row.error === 'HTTP'));
    assert(partial.stats.roomResults.some((row) => row.roomCode === 'SECOND' && row.status === 'success'));
    assert.equal(
      (await prisma.room.findUniqueOrThrow({ where: { id: main.id } })).scheduleSyncedAt.toISOString(),
      before[0].scheduleSyncedAt.toISOString(),
    );

    // Reclaim a paused worker. Its subsequent HTTP completion must not publish anything.
    held = source.holdNext();
    const abandonedId = await start();
    await held.entered;
    await prisma.syncRun.update({ where: { id: abandonedId }, data: { leaseExpiresAt: new Date(0) } });
    const replacementId = await start();
    held.release();
    held = undefined;
    assert.equal((await waitFor(replacementId)).status, 'success');
    const abandoned = await waitFor(abandonedId);
    assert.equal(abandoned.status, 'failed');
    assert.equal(abandoned.error, 'INTERRUPTED_LEASE_EXPIRED');
    const stable = await prisma.room.findUniqueOrThrow({ where: { id: main.id } });
    await assert.rejects(() => catalog.sync([source.code], abandonedId), { message: 'SYNC_LEASE_LOST' });
    await assert.rejects(
      () =>
        schedules.sync({ roomId: main.id, from: new Date(input.from), to: new Date(input.to) }, abandonedId),
      { message: 'SYNC_LEASE_LOST' },
    );
    await assert.rejects(() => renewSyncRun(prisma, abandonedId), { message: 'SYNC_LEASE_LOST' });
    assert.deepEqual(await prisma.room.findUniqueOrThrow({ where: { id: main.id } }), stable);

    // Observe the actual event only after a committed terminal record; retry keeps its identity.
    const emitter = new EventEmitter2();
    const emitted = [];
    let listenerFails = true;
    emitter.on(shared.DomainEvents.StagSyncFinished, async (event) => {
      const run = await prisma.syncRun.findUniqueOrThrow({ where: { id: event.payload.syncRunId } });
      assert.notEqual(run.status, 'running');
      assert(run.finishedAt);
      emitted.push(event);
      if (listenerFails) throw new Error('test listener failure');
    });
    localRuns = new StagSyncRuns(prisma, catalog, schedules, emitter);
    const localId = (await localRuns.startManual({ ...input, roomCodes: ['MAIN'] }, actor)).runId;
    runIds.add(localId);
    await until(
      () => prisma.syncRun.findUniqueOrThrow({ where: { id: localId } }),
      (run) => run.status !== 'running' && emitted.some((event) => event.payload.syncRunId === localId),
      'Event not emitted',
    );
    assert.equal(
      (await prisma.syncRun.findUniqueOrThrow({ where: { id: localId } })).stats.eventPending,
      true,
    );
    listenerFails = false;
    await localRuns.dispatchCompleted();
    const localEvents = emitted.filter((event) => event.payload.syncRunId === localId);
    assert(localEvents.length >= 2);
    assert(localEvents.every((event) => event.id === `stag-sync:${localId}`));
    assert.equal(
      (await prisma.syncRun.findUniqueOrThrow({ where: { id: localId } })).stats.eventPending,
      false,
    );

    const registry = new SchedulerRegistry();
    scheduler = new StagSyncScheduler(new ConfigService({ STAG_SYNC_ENABLED: 'false' }), registry, localRuns);
    scheduler.onModuleInit();
    assert.equal(registry.doesExist('cron', 'stag-sync'), false);
    scheduler.onModuleDestroy();
    scheduler = new StagSyncScheduler(
      new ConfigService({
        STAG_SYNC_ENABLED: 'true',
        STAG_SYNC_BUILDINGS: source.code,
        STAG_SYNC_ROOM_CODES: 'MAIN',
        STAG_SYNC_CRON: '0 3 * * *',
        STAG_SYNC_DAYS: '1',
      }),
      registry,
      localRuns,
    );
    scheduler.onModuleInit();
    assert.equal(registry.doesExist('cron', 'stag-sync'), true);
    const cronIds = new Set((await runs()).map((run) => run.id));
    await registry.getCronJob('stag-sync').fireOnTick();
    const cronRun = await until(
      async () => (await runs()).find((run) => !cronIds.has(run.id)),
      Boolean,
      'Cron did not create a run',
    );
    runIds.add(cronRun.id);
    assert.equal((await waitFor(cronRun.id)).stats.trigger, 'cron');
    scheduler.onModuleDestroy();
    scheduler = undefined;
    held = source.holdNext();
    const shutdownId = (await localRuns.startManual(input, actor)).runId;
    runIds.add(shutdownId);
    await held.entered;
    const shuttingDown = localRuns.onModuleDestroy();
    await until(
      () => prisma.syncRun.findUniqueOrThrow({ where: { id: shutdownId } }),
      (run) => run.status === 'failed',
      'Shutdown did not persist interruption',
    );
    held.release();
    held = undefined;
    await shuttingDown;
    assert.equal(
      (await prisma.syncRun.findUniqueOrThrow({ where: { id: shutdownId } })).error,
      'INTERRUPTED_SHUTDOWN',
    );
    await assert.rejects(() => localRuns.startManual(input, actor));
    console.log(
      'I-04 OK: ADMIN 202→DB→LIVE API, 401/403, souběh/DB pojistka, lease/obnova/fencing, chyba/částečný běh, durable event retry, cron Praha a shutdown.',
    );
  } finally {
    held?.release();
    scheduler?.onModuleDestroy();
    if (localRuns) await localRuns.onModuleDestroy();
    if (eventId) await prisma.event.delete({ where: { id: eventId } });
    await prisma.syncRun.deleteMany({ where: { id: { in: [...runIds] } } });
    await prisma.room.deleteMany({ where: { building: { code: source.code } } });
    await prisma.building.deleteMany({ where: { code: source.code } });
  }
}
