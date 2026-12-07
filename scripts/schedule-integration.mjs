import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Real HTTP STAG client, PostgreSQL replacement and public API; never calls the university in CI. */
export async function verifySchedules({ prisma, request, token, organizer, requireApi }) {
  const { StagClient } = requireApi('./dist/modules/stag-sync/stag.client.js');
  const { StagScheduleImporter } = requireApi('./dist/modules/stag-sync/stag.schedule-import.js');
  const suffix = randomUUID();
  const code = `SCHEDULE-${suffix}`;
  const from = new Date('2026-12-20T23:00:00Z'),
    to = new Date('2026-12-23T23:00:00Z');
  const template = JSON.parse(
    readFileSync(new URL('../fixtures/stag/edge-cases/room-block.json', import.meta.url), 'utf8'),
  ).rozvrhovaAkce[0];
  let rows = [{ ...template, budova: code, mistnost: 'MAIN', rok: '2025' }];
  let fail = false,
    beforeResponse,
    guard,
    eventId;
  const queries = [];
  const server = createServer(async (incoming, response) => {
    const url = new URL(incoming.url, 'http://localhost');
    queries.push(Object.fromEntries(url.searchParams));
    response.setHeader('Content-Type', 'application/json');
    if (fail) response.writeHead(503).end();
    else {
      await beforeResponse?.();
      response.end(JSON.stringify({ rozvrhovaAkce: rows }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const client = new StagClient({
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    cacheTtlMs: 0,
    maxAttempts: 1,
  });
  const importer = new StagScheduleImporter(prisma, client);
  let building;
  try {
    building = await prisma.building.create({
      data: {
        code,
        name: 'Schedule integration',
        source: 'STAG',
        rooms: {
          create: [
            {
              code: 'MAIN',
              type: 'Učebna',
              capacity: 60,
              source: 'STAG',
              stagId: suffix,
              lastSyncedAt: new Date(),
            },
            {
              code: 'OTHER',
              type: 'Učebna',
              capacity: 60,
              source: 'STAG',
              stagId: `${suffix}-other`,
              lastSyncedAt: new Date(),
            },
          ],
        },
      },
      include: { rooms: true },
    });
    const room = building.rooms.find((item) => item.code === 'MAIN');
    const other = building.rooms.find((item) => item.code === 'OTHER');
    const input = { roomId: room.id, from, to };
    const snapshot = async () => ({
      room: await prisma.room.findUniqueOrThrow({ where: { id: room.id } }),
      slots: await prisma.scheduleSlot.findMany({ where: { roomId: room.id }, orderBy: { id: 'asc' } }),
      occurrences: await prisma.scheduleOccurrence.findMany({
        where: { roomId: room.id },
        orderBy: { startsAt: 'asc' },
      }),
      coverage: await prisma.roomScheduleCoverage.findMany({
        where: { roomId: room.id },
        orderBy: { coveredFrom: 'asc' },
      }),
    });
    const check = async (startsAt, endsAt) => {
      const response = await request('/availability/check', {
        method: 'POST',
        token,
        body: { roomId: room.id, startsAt, endsAt, expectedAttendees: 20 },
      });
      assert.equal(response.status, 200);
      return response.data;
    };
    const first = await importer.sync(input);
    assert.equal(first.slots, 1);
    assert.equal(first.occurrences, 1);
    assert.equal(first.source, 'LIVE');
    assert.deepEqual(queries[0], {
      outputFormat: 'JSON',
      budova: code,
      mistnost: 'MAIN',
      datumOd: '21.12.2026',
      datumDo: '23.12.2026',
      vsechnyAkce: 'true',
      jenRozvrhoveAkce: 'false',
      jenBudouciAkce: 'false',
    });
    const initial = await snapshot();
    assert.equal(initial.slots[0].year, '2025', 'Previous-year reservations are not silently excluded.');
    const busy = await check('2026-12-21T08:00:00Z', '2026-12-21T09:00:00Z');
    assert(busy.conflicts.some((item) => item.kind === 'SCHEDULE'));
    assert(!busy.conflicts.some((item) => item.kind === 'UNVERIFIED_SCHEDULE'));
    assert.equal((await check('2026-12-23T10:00:00Z', '2026-12-23T11:00:00Z')).ok, true);
    const occupancy = await request(
      `/rooms/${room.id}/occupancy?from=${from.toISOString()}&to=${to.toISOString()}`,
      { token },
    );
    assert.equal(occupancy.status, 200);
    assert.equal(occupancy.data.coverage.source, 'LIVE');
    assert.equal(occupancy.data.coverage.verified, true);
    const event = await prisma.event.create({
      data: {
        title: 'Retained during live import',
        organizerId: organizer.id,
        expectedAttendees: 20,
        reservations: {
          create: {
            roomId: room.id,
            startsAt: new Date('2026-12-22T12:00Z'),
            endsAt: new Date('2026-12-22T13:00Z'),
            status: 'CONFIRMED',
            requestedById: organizer.id,
          },
        },
      },
      include: { reservations: true },
    });
    eventId = event.id;
    const block = await prisma.roomBlock.create({
      data: {
        roomId: room.id,
        startsAt: new Date('2026-12-22T14:00Z'),
        endsAt: new Date('2026-12-22T15:00Z'),
        reason: 'Retained block',
        createdById: organizer.id,
      },
    });
    await importer.sync(input);
    assert.deepEqual(
      (await snapshot()).slots.map((item) => item.id),
      initial.slots.map((item) => item.id),
    );
    assert.deepEqual(await prisma.room.findUnique({ where: { id: other.id } }), other);
    const before = await snapshot();
    fail = true;
    await assert.rejects(() => importer.sync(input));
    fail = false;
    assert.deepEqual(await snapshot(), before, 'HTTP failure cannot change records or refresh freshness.');
    const good = rows;
    rows = [
      {
        ...template,
        budova: code,
        mistnost: 'MAIN',
        datum: null,
        tydenZkr: 'UNKNOWN',
        datumOd: { value: '1.12.2026' },
        datumDo: { value: '31.12.2026' },
      },
    ];
    await assert.rejects(() => importer.sync(input));
    rows = good;
    assert.deepEqual(await snapshot(), before);
    const stale = new StagScheduleImporter(prisma, {
      getRoomScheduleWindow: async () => ({ items: rows, fetchedAt: new Date(Date.now() - 60_000) }),
    });
    await assert.rejects(() => stale.sync(input), { code: 'STALE_SNAPSHOT' });
    assert.deepEqual(await snapshot(), before);

    // Fail the final coverage UPDATE, after occurrences have already been replaced.
    guard = `eventos_i03_${randomUUID().replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${guard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id = '${room.id}' THEN RAISE EXCEPTION 'schedule integration failure'; END IF; RETURN NEW; END; $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${guard} BEFORE UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION ${guard}()`,
    );
    rows = [];
    await assert.rejects(() => importer.sync(input));
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${guard} ON "Room"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${guard}()`);
    guard = undefined;
    assert.deepEqual(await snapshot(), before, 'Coverage and all slots/occurrences roll back together.');
    rows = good;
    beforeResponse = async () => {
      await prisma.room.update({ where: { id: room.id }, data: { isActive: false } });
    };
    await assert.rejects(() => importer.sync(input), { code: 'CATALOG_CHANGED' });
    beforeResponse = undefined;
    await prisma.room.update({ where: { id: room.id }, data: { isActive: true } });
    assert.deepEqual(await snapshot(), before);
    await prisma.room.update({ where: { id: other.id }, data: { stagId: ` ${suffix} ` } });
    await assert.rejects(() => importer.sync(input), { code: 'ROOM_NOT_READY' });
    await prisma.room.update({ where: { id: other.id }, data: { stagId: other.stagId } });
    assert.deepEqual(await snapshot(), before);
    await Promise.all([importer.sync(input), importer.sync(input)]);
    assert.equal(await prisma.scheduleSlot.count({ where: { roomId: room.id } }), 1);
    assert.equal(await prisma.scheduleOccurrence.count({ where: { roomId: room.id } }), 1);

    // An empty refresh preserves both coverage and occupancy outside its checked interval.
    rows = [];
    const empty = await importer.sync({
      ...input,
      from: new Date('2026-12-21T23:00Z'),
      to: new Date('2026-12-22T23:00Z'),
    });
    assert.equal(empty.slots, 0);
    assert.equal(empty.occurrences, 0);
    assert.equal(await prisma.scheduleSlot.count({ where: { roomId: room.id } }), 1);
    assert.equal(await prisma.scheduleOccurrence.count({ where: { roomId: room.id } }), 1);
    assert.equal((await check('2026-12-22T09:00:00Z', '2026-12-22T10:00:00Z')).ok, true);
    const preserved = await check('2026-12-21T08:00:00Z', '2026-12-21T09:00:00Z');
    assert.deepEqual(
      preserved.conflicts.map((item) => item.kind),
      ['SCHEDULE'],
    );
    await importer.sync({
      ...input,
      from: new Date('2027-01-02T23:00:00Z'),
      to: new Date('2027-01-09T23:00:00Z'),
    });
    assert.equal((await check('2027-01-03T09:00:00Z', '2027-01-03T10:00:00Z')).ok, true);
    assert(
      (await check('2026-12-29T09:00:00Z', '2026-12-29T10:00:00Z')).conflicts.some(
        (item) => item.kind === 'UNVERIFIED_SCHEDULE',
      ),
    );
    await importer.sync({ ...input, from: to, to: new Date('2027-01-02T23:00:00Z') });
    assert.equal((await check('2027-01-02T22:00:00Z', '2027-01-03T00:00:00Z')).ok, true);
    assert(
      (await check('2026-12-22T12:00:00Z', '2026-12-22T13:00:00Z')).conflicts.some(
        (item) => item.kind === 'RESERVATION',
      ),
    );
    assert(
      (await check('2026-12-22T14:00:00Z', '2026-12-22T15:00:00Z')).conflicts.some(
        (item) => item.kind === 'BLOCK',
      ),
    );
    assert.deepEqual(
      await prisma.reservation.findUnique({ where: { id: event.reservations[0].id } }),
      event.reservations[0],
    );
    assert.deepEqual(await prisma.roomBlock.findUnique({ where: { id: block.id } }), block);
    await prisma.roomScheduleCoverage.updateMany({
      where: { roomId: room.id, coveredFrom: { lt: to } },
      data: { fetchedAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    assert(
      (await check('2026-12-22T09:00:00Z', '2026-12-22T10:00:00Z')).conflicts.some(
        (item) => item.kind === 'UNVERIFIED_SCHEDULE',
      ),
    );
    assert.equal((await check('2027-01-03T09:00:00Z', '2027-01-03T10:00:00Z')).ok, true);
    await importer.sync(input);
    assert.equal(await prisma.scheduleOccurrence.count({ where: { roomId: room.id } }), 0);
    console.log(
      'Rozvrhy I-03 OK: HTTP→DB→API, B a předchozí rok, navazující i oddělená pokrytí, čerstvost po intervalech, souběh, rollback a zachování rezervací/blokací.',
    );
  } finally {
    if (guard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${guard} ON "Room"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${guard}()`);
    }
    if (eventId) await prisma.event.delete({ where: { id: eventId } });
    if (building) {
      await prisma.roomBlock.deleteMany({ where: { room: { buildingId: building.id } } });
      await prisma.room.deleteMany({ where: { buildingId: building.id } });
      await prisma.building.delete({ where: { id: building.id } });
    }
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}
