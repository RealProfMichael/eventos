import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Actual HTTP reader + actual PostgreSQL writes + actual catalog/availability API. No public STAG calls. */
export async function verifyCatalog({ prisma, request, token, shared, requireApi }) {
  const { StagClient } = requireApi('./dist/modules/stag-sync/stag.client.js');
  const { StagCatalogImporter } = requireApi('./dist/modules/stag-sync/stag.catalog.js');
  const { StagRoomsSchema } = requireApi('./dist/modules/stag-sync/stag.schemas.js');
  const suffix = randomUUID();
  const a = `CAT-A-${suffix}`,
    b = `CAT-B-${suffix}`,
    empty = `CAT-EMPTY-${suffix}`;
  const base = JSON.parse(readFileSync(new URL('../fixtures/stag/rooms/J.json', import.meta.url), 'utf8'))
    .mistnostInfo[0];
  const makeRoom = (code, extra = {}) => ({
    ...base,
    zkrBudovy: a,
    cisloMistnosti: code,
    identifikatorMistnost: `${suffix}-${code}`,
    kapacita: 60,
    poznamka: 'PC20, projektor',
    ...extra,
  });
  const original = [
    makeRoom('MAIN'),
    makeRoom('LAB', { typCiselne: 'L', typ: 'Laboratoř' }),
    makeRoom('OFFICE', { typCiselne: 'K', typ: 'Kancelář' }),
    makeRoom('RESTRICTED', { typCiselne: 'LO' }),
    makeRoom('NO_ID', { identifikatorMistnost: null }),
    makeRoom('EXPIRED', { provozDo: { value: '1.1.2000' } }),
    makeRoom('ALIAS1', { identifikatorMistnost: `${suffix}-shared` }),
    makeRoom('ALIAS2', { identifikatorMistnost: `${suffix}-shared` }),
  ];
  const remote = new Map([
    [a, original],
    [b, [makeRoom('OTHER', { zkrBudovy: b })]],
  ]);
  let failBuilding;
  let databaseGuard;
  let eventId;
  const unrelatedBefore = await prisma.room.findMany({ where: { source: 'STAG' }, orderBy: { id: 'asc' } });
  const server = createServer((incoming, response) => {
    const url = new URL(incoming.url, 'http://localhost');
    response.setHeader('Content-Type', 'application/json');
    if (url.pathname.endsWith('/getCiselnik'))
      response.end(
        JSON.stringify({
          ciselnikItem: [a, b].map((code) => ({
            domena: 'BUDOVA',
            key: code,
            nazev: `Živý název ${code}`,
            zkratka: null,
          })),
        }),
      );
    else {
      const code = url.searchParams.get('zkrBudovy');
      if (code === failBuilding) response.writeHead(503).end();
      else response.end(JSON.stringify({ mistnostInfo: remote.get(code) ?? [] }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new StagClient({
    baseUrl: `http://127.0.0.1:${server.address().port}/rest2`,
    cacheTtlMs: 0,
    maxAttempts: 1,
  });
  const importer = new StagCatalogImporter(prisma, client);
  const snapshot = async () => ({
    buildings: await prisma.building.findMany({ where: { code: { in: [a, b] } }, orderBy: { code: 'asc' } }),
    rooms: await prisma.room.findMany({
      where: { building: { code: { in: [a, b] } } },
      orderBy: { id: 'asc' },
    }),
  });
  const startsAt = new Date(Date.now() + 7 * 86_400_000),
    endsAt = new Date(startsAt.getTime() + 3_600_000);
  const check = async (roomId) => {
    const response = await request('/availability/check', {
      method: 'POST',
      token,
      body: {
        roomId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        expectedAttendees: 10,
      },
    });
    assert.equal(response.status, 200);
    return shared.ConflictCheckResultSchema.parse(response.data);
  };
  try {
    // A first empty import must fence older snapshots even though no Room timestamp exists.
    const acceptedAt = new Date(Date.now() - 1000);
    const datedReader = (fetchedAt, rooms) => ({
      getBuildings: async () => ({
        items: [{ domena: 'BUDOVA', key: empty, nazev: 'Empty catalog' }],
        fetchedAt,
      }),
      getRooms: async () => ({
        items: StagRoomsSchema.parse({ mistnostInfo: rooms }).mistnostInfo,
        fetchedAt,
      }),
    });
    const emptyImporter = new StagCatalogImporter(prisma, datedReader(acceptedAt, []));
    await emptyImporter.sync([empty]);
    const emptyBefore = await prisma.building.findUniqueOrThrow({
      where: { code: empty },
      include: { rooms: true },
    });
    assert.deepEqual(emptyBefore.catalogSyncedAt, acceptedAt);
    const lateReader = datedReader(new Date(acceptedAt.getTime() - 60_000), [
      makeRoom('LATE', { zkrBudovy: empty }),
    ]);
    await assert.rejects(() => new StagCatalogImporter(prisma, lateReader).sync([empty]), {
      code: 'STALE_SNAPSHOT',
    });
    assert.deepEqual(
      await prisma.building.findUniqueOrThrow({ where: { code: empty }, include: { rooms: true } }),
      emptyBefore,
      'Rejected older snapshot must not change metadata, watermark or rooms.',
    );
    // An equal snapshot is an idempotent replay; a genuinely newer snapshot can add rooms.
    await emptyImporter.sync([empty]);
    const freshReader = datedReader(new Date(acceptedAt.getTime() + 500), [
      makeRoom('FRESH', { zkrBudovy: empty }),
    ]);
    await new StagCatalogImporter(prisma, freshReader).sync([empty]);
    assert.equal(await prisma.room.count({ where: { building: { code: empty } } }), 1);
    await prisma.room.deleteMany({ where: { building: { code: empty } } });
    await prisma.building.delete({ where: { code: empty } });

    const first = await importer.sync([a]);
    assert.deepEqual(first, {
      buildings: 1,
      rooms: 8,
      activeRooms: 2,
      inactiveRooms: 6,
      missingRooms: 0,
      ambiguousRooms: 2,
    });
    assert.deepEqual(
      await prisma.room.findMany({
        where: { id: { in: unrelatedBefore.map((room) => room.id) } },
        orderBy: { id: 'asc' },
      }),
      unrelatedBefore,
      'Import must not mutate unrelated catalog buildings.',
    );
    const building = await prisma.building.findUniqueOrThrow({ where: { code: a } });
    assert.equal(building.name, `Živý název ${a}`);
    const main = await prisma.room.findUniqueOrThrow({
      where: { buildingId_code: { buildingId: building.id, code: 'MAIN' } },
    });
    assert.deepEqual(main.features, ['PC', 'projektor']);
    const list = await request(`/rooms?buildingCode=${a}`, { token });
    assert.equal(list.status, 200);
    assert.deepEqual(list.data.map((room) => room.code).sort(), ['LAB', 'MAIN']);
    assert((await check(main.id)).conflicts.some((conflict) => conflict.kind === 'UNVERIFIED_SCHEDULE'));
    const member = await request('/auth/login', {
      method: 'POST',
      body: { email: 'student@eventos.local', password: 'eventos123' },
    });
    assert.equal(member.status, 201);
    assert.equal((await request(`/rooms?buildingCode=${a}`, { token: member.data.accessToken })).status, 200);
    assert.equal((await request(`/rooms?buildingCode=${a}`)).status, 401);

    const actor = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
    const event = await prisma.event.create({
      data: {
        title: 'Catalog integration',
        organizerId: actor.id,
        expectedAttendees: 10,
        reservations: {
          create: { roomId: main.id, startsAt, endsAt, status: 'CONFIRMED', requestedById: actor.id },
        },
      },
      include: { reservations: true },
    });
    eventId = event.id;
    const reservation = event.reservations[0];
    const local = await prisma.room.create({
      data: { buildingId: building.id, code: 'LOCAL', type: 'Local room', capacity: 10, source: 'LOCAL' },
    });
    const slot = await prisma.scheduleSlot.create({
      data: {
        sourceKey: `catalog-${suffix}`,
        roomId: main.id,
        sourceKind: 'R',
        title: 'Retained schedule',
        startTime: '08:00',
        endTime: '09:00',
        dateFrom: startsAt,
        dateTo: endsAt,
        year: String(startsAt.getUTCFullYear()),
        raw: {},
        occurrences: { create: { roomId: main.id, startsAt, endsAt } },
      },
    });
    await prisma.room.update({
      where: { id: main.id },
      data: {
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
      },
    });

    remote.set(
      a,
      original.map((room) => (room.cisloMistnosti === 'MAIN' ? { ...room, kapacita: 30 } : room)),
    );
    const beforeCount = await prisma.room.count();
    await importer.sync([a]);
    assert.equal(await prisma.room.count(), beforeCount);
    const repeated = await prisma.room.findUniqueOrThrow({ where: { id: main.id } });
    assert.equal(repeated.capacity, 30);
    assert.equal(
      repeated.scheduleSource,
      'FIXTURE',
      'Catalog import does not promote or discard unchanged schedule coverage.',
    );
    assert.deepEqual(await prisma.reservation.findUnique({ where: { id: reservation.id } }), reservation);
    assert.deepEqual(await prisma.room.findUnique({ where: { id: local.id } }), local);

    // A room can be active today but cannot be offered after its future operating end.
    const expires = new Date(Date.now() + 2 * 86_400_000);
    const parts = new Intl.DateTimeFormat('cs-CZ', {
      timeZone: 'Europe/Prague',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).formatToParts(expires);
    const part = (kind) => parts.find((item) => item.type === kind).value;
    remote.set(
      a,
      remote
        .get(a)
        .map((room) =>
          room.cisloMistnosti === 'LAB'
            ? { ...room, provozDo: { value: `${part('day')}.${part('month')}.${part('year')}` } }
            : room,
        ),
    );
    await importer.sync([a]);
    const lab = await prisma.room.findFirstOrThrow({ where: { buildingId: building.id, code: 'LAB' } });
    assert.equal(lab.isActive, true);
    await prisma.room.update({
      where: { id: lab.id },
      data: {
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(Date.now() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 30 * 86_400_000),
      },
    });
    assert(
      (await check(lab.id)).conflicts.some((conflict) => conflict.kind === 'UNVERIFIED_SCHEDULE'),
      'Even fresh broad schedule coverage must not make a room available after provozDo.',
    );
    const occupancy = await request(
      `/rooms/${lab.id}/occupancy?from=${startsAt.toISOString()}&to=${endsAt.toISOString()}`,
      { token },
    );
    assert.equal(occupancy.status, 200);
    assert.equal(occupancy.data.coverage.verified, false);
    assert.equal(occupancy.data.coverage.coveredTo, lab.validTo.toISOString());
    const boundary = await request('/availability/check', {
      method: 'POST',
      token,
      body: {
        roomId: lab.id,
        startsAt: new Date(lab.validTo.getTime() - 3_600_000).toISOString(),
        endsAt: lab.validTo.toISOString(),
        expectedAttendees: 10,
      },
    });
    assert.equal(boundary.status, 200);
    assert.equal(boundary.data.ok, true, 'An interval ending exactly at the exclusive bound is valid.');
    const futureSearch = await request('/availability/search', {
      method: 'POST',
      token,
      body: {
        minCapacity: 10,
        buildingCodes: [a],
        windowStart: startsAt.toISOString(),
        windowEnd: endsAt.toISOString(),
      },
    });
    assert.equal(futureSearch.status, 200);
    assert(!futureSearch.data.items.some((item) => item.room.id === lab.id));
    await assert.rejects(
      () => prisma.room.update({ where: { id: lab.id }, data: { validFrom: endsAt, validTo: startsAt } }),
      'The additive DB constraint must reject an inverted operating interval.',
    );

    const before = await snapshot();
    failBuilding = b;
    await assert.rejects(() => importer.sync([a, b]), { code: 'HTTP', status: 503 });
    failBuilding = undefined;
    assert.deepEqual(await snapshot(), before, 'Failed HTTP must leave all selected buildings untouched.');

    remote.set(a, [...remote.get(a), makeRoom('LOCAL')]);
    await assert.rejects(() => importer.sync([a]), { code: 'LOCAL_COLLISION' });
    remote.set(
      a,
      remote.get(a).filter((room) => room.cisloMistnosti !== 'LOCAL'),
    );
    assert.deepEqual(await snapshot(), before);
    const old = new Date(Date.now() - 3_600_000);
    const stale = new StagCatalogImporter(prisma, {
      getBuildings: async () => ({
        items: [{ domena: 'BUDOVA', key: a, nazev: 'Old name' }],
        fetchedAt: old,
      }),
      getRooms: async () => ({
        items: StagRoomsSchema.parse({ mistnostInfo: remote.get(a) }).mistnostInfo,
        fetchedAt: old,
      }),
    });
    await assert.rejects(() => stale.sync([a]), { code: 'STALE_SNAPSHOT' });
    assert.deepEqual(await snapshot(), before);

    const previousRows = remote.get(a);
    remote.set(
      a,
      previousRows.map((room) =>
        room.cisloMistnosti === 'MAIN'
          ? { ...room, identifikatorMistnost: `${suffix}-different-physical-room` }
          : room,
      ),
    );
    await assert.rejects(() => importer.sync([a]), { code: 'IDENTITY_IN_USE' });
    remote.set(a, previousRows);
    assert.deepEqual(await snapshot(), before);

    // Force an actual DB failure after earlier upserts, to prove rollback rather than only input validation.
    databaseGuard = `eventos_i02_${randomUUID().replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${databaseGuard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.code = 'ZZZ_FAIL_CATALOG_WRITE' THEN RAISE EXCEPTION 'catalog integration failure'; END IF; RETURN NEW; END; $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${databaseGuard} BEFORE INSERT OR UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION ${databaseGuard}()`,
    );
    remote.set(a, [...previousRows, makeRoom('ZZZ_FAIL_CATALOG_WRITE')]);
    await assert.rejects(() => importer.sync([a, b]));
    remote.set(a, previousRows);
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${databaseGuard} ON "Room"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${databaseGuard}()`);
    databaseGuard = undefined;
    assert.deepEqual(
      await snapshot(),
      before,
      'A late database failure must roll back earlier room/building updates.',
    );

    // A simultaneous replay is serialized and retains the same IDs/counts.
    await Promise.all([importer.sync([a]), importer.sync([a])]);
    assert.equal(await prisma.room.count(), beforeCount);
    assert.equal((await prisma.room.findUniqueOrThrow({ where: { id: main.id } })).capacity, 30);

    remote.set(
      a,
      previousRows.filter((room) => room.cisloMistnosti !== 'MAIN'),
    );
    await importer.sync([a]);
    const missing = await prisma.room.findUniqueOrThrow({ where: { id: main.id } });
    assert.equal(missing.isActive, false);
    assert.equal(missing.scheduleSource, null);
    assert.equal(
      missing.stagId,
      main.stagId,
      'Keep the identity of removed aliases with historical references.',
    );
    assert((await check(main.id)).conflicts.some((conflict) => conflict.kind === 'INACTIVE_ROOM'));
    assert.deepEqual(await prisma.reservation.findUnique({ where: { id: reservation.id } }), reservation);
    assert.equal(await prisma.scheduleSlot.count({ where: { id: slot.id } }), 1);
    assert.equal(await prisma.scheduleOccurrence.count({ where: { slotId: slot.id } }), 1);

    remote.set(b, [makeRoom('OTHER', { zkrBudovy: b, identifikatorMistnost: main.stagId })]);
    await importer.sync([b]);
    const alias = await prisma.room.findFirstOrThrow({ where: { building: { code: b }, code: 'OTHER' } });
    assert.equal(
      alias.isActive,
      false,
      'A cross-building alias must not bypass reservations of a removed room code.',
    );
    assert.equal(alias.scheduleSource, null);
    assert((await check(alias.id)).conflicts.some((conflict) => conflict.kind === 'INACTIVE_ROOM'));
    assert.deepEqual(await prisma.room.findUnique({ where: { id: local.id } }), local);
    console.log(
      'Katalog I-02 OK: HTTP→DB→API, opakování, veřejnost/platnost, aliasy, lokální data, rollback, souběh a zachované rezervace.',
    );
  } finally {
    if (databaseGuard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${databaseGuard} ON "Room"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${databaseGuard}()`);
    }
    if (eventId) await prisma.event.delete({ where: { id: eventId } });
    const ids = (
      await prisma.room.findMany({
        where: { building: { code: { in: [a, b, empty] } } },
        select: { id: true },
      })
    ).map((room) => room.id);
    await prisma.roomBlock.deleteMany({ where: { roomId: { in: ids } } });
    await prisma.room.deleteMany({ where: { id: { in: ids } } });
    await prisma.building.deleteMany({ where: { code: { in: [a, b, empty] } } });
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}
