import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** Real PostgreSQL + HTTP assertions. All additional records belong to a unique test building. */
export async function verifyAvailability({ prisma, request, token, organizer, shared, requireApi }) {
  const suffix = randomUUID();
  const building = await prisma.building.create({
    data: { code: `TST-${suffix}`, name: 'Availability integration', source: 'LOCAL' },
  });
  const eventIds = [];
  const type = 'IntegrationAvailability';
  try {
    const metadata = {
      scheduleSource: 'LIVE',
      scheduleSyncedAt: new Date(Date.now() - 60_000),
      scheduleCoveredFrom: new Date('2026-12-01T00:00:00Z'),
      scheduleCoveredTo: new Date('2026-12-02T00:00:00Z'),
    };
    const makeRoom = (code, extra = {}) =>
      prisma.room.create({
        data: {
          buildingId: building.id,
          code,
          type,
          capacity: 80,
          features: ['projektor'],
          source: 'LOCAL',
          ...metadata,
          ...extra,
        },
      });
    const fit = await makeRoom('fit', { capacity: 60 });
    const large = await makeRoom('large', { capacity: 150, requiresApproval: true });
    await makeRoom('small', { capacity: 30 });
    const unknown = await makeRoom('unknown', {
      scheduleSource: null,
      scheduleSyncedAt: null,
      scheduleCoveredFrom: null,
      scheduleCoveredTo: null,
    });
    await makeRoom('stale', { scheduleSyncedAt: new Date(Date.now() - 25 * 3_600_000) });
    await makeRoom('partial', { scheduleCoveredTo: new Date('2026-12-01T12:00:00Z') });
    const inactive = await makeRoom('inactive', { isActive: false });
    await makeRoom('wrong-feature', { features: ['PC'] });
    const ownerEvent = await prisma.event.create({
      data: { title: 'Own private draft', organizerId: organizer.id, expectedAttendees: 50 },
    });
    eventIds.push(ownerEvent.id);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@eventos.local' } });
    const foreignEvent = await prisma.event.create({
      data: {
        title: 'Foreign private title must stay private',
        organizerId: admin.id,
        expectedAttendees: 50,
      },
    });
    eventIds.push(foreignEvent.id);
    const slot = await prisma.scheduleSlot.create({
      data: {
        sourceKey: `test-${suffix}`,
        sourceKind: 'R',
        roomId: fit.id,
        title: 'Integration lecture',
        startTime: '11:00',
        endTime: '12:00',
        dateFrom: new Date('2026-12-01'),
        dateTo: new Date('2026-12-01'),
        year: '2026',
        raw: {},
      },
    });
    await prisma.scheduleOccurrence.createMany({
      data: [
        {
          slotId: slot.id,
          roomId: fit.id,
          startsAt: new Date('2026-12-01T09:00:00Z'),
          endsAt: new Date('2026-12-01T10:00:00Z'),
        },
        {
          slotId: slot.id,
          roomId: fit.id,
          startsAt: new Date('2026-12-01T10:00:00Z'),
          endsAt: new Date('2026-12-01T11:00:00Z'),
        },
      ],
    });
    const reserve = (status, start, end, event = ownerEvent) =>
      prisma.reservation.create({
        data: {
          eventId: event.id,
          roomId: fit.id,
          status,
          startsAt: new Date(`2026-12-01T${start}:00Z`),
          endsAt: new Date(`2026-12-01T${end}:00Z`),
          requestedById: event.organizerId,
        },
      });
    const foreign = await reserve('CONFIRMED', '11:00', '12:00', foreignEvent);
    const pending = await reserve('PENDING', '12:00', '12:30');
    await reserve('CANCELLED', '13:00', '14:00');
    await reserve('REJECTED', '14:00', '15:00');
    await prisma.roomBlock.create({
      data: {
        roomId: fit.id,
        startsAt: new Date('2026-12-01T14:00:00Z'),
        endsAt: new Date('2026-12-01T14:30:00Z'),
        reason: 'Maintenance',
        createdById: admin.id,
      },
    });
    const search = {
      minCapacity: 50,
      windowStart: '2026-12-01T10:00:00Z',
      windowEnd: '2026-12-01T15:00:00Z',
      durationMinutes: 60,
      buildingCodes: [building.code],
      roomType: type,
      features: ['projektor'],
    };
    const post = (path, body, caller = token) => request(path, { method: 'POST', token: caller, body });
    const result = await post('/availability/search', search);
    assert.equal(result.status, 200);
    const response = shared.AvailabilityResponseSchema.parse(result.data);
    assert.deepEqual(response.summary, {
      matchingRooms: 5,
      verifiedRooms: 2,
      unverifiedRooms: 3,
      availableRooms: 2,
    });
    assert.deepEqual(
      response.items.map((item) => item.room.id),
      [fit.id, large.id],
    );
    assert.deepEqual(response.items[0].freeSlots, [
      { startsAt: '2026-12-01T12:30:00.000Z', endsAt: '2026-12-01T14:00:00.000Z' },
    ]);
    assert(!JSON.stringify(response).includes(foreignEvent.title));
    const limited = shared.AvailabilityResponseSchema.parse(
      (await post('/availability/search', { ...search, limit: 1 })).data,
    );
    assert.equal(limited.items.length, 1);
    assert.equal(limited.summary.availableRooms, 2);
    assert.deepEqual(
      shared.AvailabilityResponseSchema.parse(
        (await post('/availability/search', { ...search, durationMinutes: undefined })).data,
      ).items.map((item) => item.room.id),
      [large.id],
    );
    assert.equal(
      shared.AvailabilityResponseSchema.parse(
        (await post('/availability/search', { ...search, features: ['PC', 'projektor'] })).data,
      ).summary.matchingRooms,
      0,
      'All requested features must be present.',
    );
    assert.equal(
      shared.AvailabilityResponseSchema.parse(
        (await post('/availability/search', { ...search, roomType: type.toLowerCase() })).data,
      ).items.length,
      2,
    );
    assert.equal(
      shared.AvailabilityResponseSchema.parse(
        (await post('/availability/search', { ...search, minCapacity: 999 })).data,
      ).summary.matchingRooms,
      0,
    );
    assert.equal(
      shared.AvailabilityResponseSchema.parse(
        (
          await post('/availability/search', {
            ...search,
            windowStart: '2027-01-01T10:00:00Z',
            windowEnd: '2027-01-01T15:00:00Z',
          })
        ).data,
      ).summary.verifiedRooms,
      0,
    );
    for (const invalid of [
      { windowEnd: search.windowStart },
      { minCapacity: 2_147_483_648 },
      { durationMinutes: 301 },
      { windowEnd: '2027-02-01T15:00:00Z' },
    ])
      assert.equal((await post('/availability/search', { ...search, ...invalid })).status, 400);
    assert.equal((await post('/availability/search', search, '')).status, 401);
    const check = {
      roomId: fit.id,
      startsAt: search.windowStart,
      endsAt: search.windowEnd,
      expectedAttendees: 50,
    };
    const conflicts = shared.ConflictCheckResultSchema.parse((await post('/availability/check', check)).data);
    assert.deepEqual([...new Set(conflicts.conflicts.map((item) => item.kind))].sort(), [
      'BLOCK',
      'RESERVATION',
      'SCHEDULE',
    ]);
    assert(!JSON.stringify(conflicts).includes(foreignEvent.title));
    for (const interval of [
      { startsAt: '2026-12-01T12:30:00Z', endsAt: '2026-12-01T13:30:00Z' },
      { startsAt: '2026-12-01T14:30:00Z', endsAt: '2026-12-01T15:00:00Z' },
    ])
      assert.equal(
        shared.ConflictCheckResultSchema.parse(
          (await post('/availability/check', { ...check, ...interval })).data,
        ).ok,
        true,
        'Touching boundaries and cancelled/rejected records do not block.',
      );
    const own = { ...check, startsAt: '2026-12-01T12:00:00Z', endsAt: '2026-12-01T12:30:00Z' };
    assert.equal(
      shared.ConflictCheckResultSchema.parse((await post('/availability/check', own)).data).ok,
      false,
      'Pending reservations block.',
    );
    assert.equal(
      shared.ConflictCheckResultSchema.parse(
        (await post('/availability/check', { ...own, ignoreReservationId: pending.id })).data,
      ).ok,
      true,
    );
    const hidden = {
      ...check,
      startsAt: '2026-12-01T11:00:00Z',
      endsAt: '2026-12-01T12:00:00Z',
      ignoreReservationId: foreign.id,
    };
    assert.equal(
      (await post('/availability/check', hidden)).status,
      404,
      'Foreign reservation ids cannot be used to fabricate freedom.',
    );
    const managerLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'spravce@eventos.local', password: 'eventos123' },
    });
    assert.equal(managerLogin.status, 201);
    assert.equal(
      (await post('/availability/check', hidden, managerLogin.data.accessToken)).status,
      404,
      'Approval rights must not grant ownership of a foreign event/reservation.',
    );
    assert.equal(
      (await post('/availability/check', { ...hidden, ignoreReservationId: 'missing' })).status,
      404,
    );
    assert.equal((await post('/availability/check', { ...check, roomId: 'missing' })).status, 404);
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: admin.email, password: 'eventos123' },
    });
    assert.equal(
      shared.ConflictCheckResultSchema.parse(
        (await post('/availability/check', hidden, adminLogin.data.accessToken)).data,
      ).ok,
      true,
    );
    assert.equal(
      shared.ConflictCheckResultSchema.parse(
        (
          await post(
            '/availability/check',
            { ...own, ignoreReservationId: pending.id },
            adminLogin.data.accessToken,
          )
        ).data,
      ).ok,
      true,
      'Admin can manage a reservation owned by a different organizer.',
    );
    const memberLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'student@eventos.local', password: 'eventos123' },
    });
    assert.equal(
      (
        await post(
          '/availability/check',
          { ...own, ignoreReservationId: pending.id },
          memberLogin.data.accessToken,
        )
      ).status,
      404,
    );
    const invalidRoom = shared.ConflictCheckResultSchema.parse(
      (await post('/availability/check', { ...check, roomId: inactive.id, expectedAttendees: 100 })).data,
    );
    assert.deepEqual(
      invalidRoom.conflicts.map((item) => item.kind),
      ['INACTIVE_ROOM', 'CAPACITY'],
    );
    assert.equal(
      shared.ConflictCheckResultSchema.parse(
        (await post('/availability/check', { ...check, roomId: unknown.id })).data,
      ).conflicts[0].kind,
      'UNVERIFIED_SCHEDULE',
    );
    await prisma.room.update({
      where: { id: fit.id },
      data: { scheduleSyncedAt: new Date(Date.now() + 3_600_000) },
    });
    assert(
      (
        await post('/availability/check', {
          ...check,
          startsAt: '2026-12-01T12:30:00Z',
          endsAt: '2026-12-01T13:30:00Z',
        })
      ).data.conflicts.some((item) => item.kind === 'UNVERIFIED_SCHEDULE'),
    );
    await prisma.room.update({
      where: { id: fit.id },
      data: { scheduleSyncedAt: metadata.scheduleSyncedAt },
    });
    const { withResourceLocks } = requireApi('./dist/common/prisma/resource-locks.js');
    const { AvailabilityService } = requireApi('./dist/modules/availability/availability.service.js');
    const service = new AvailabilityService(prisma);
    assert.equal(
      (
        await withResourceLocks(prisma, [`room:${fit.id}`], (tx) =>
          service.check(
            { ...check, startsAt: '2026-12-01T12:30:00Z', endsAt: '2026-12-01T13:30:00Z' },
            organizer,
            tx,
          ),
        )
      ).ok,
      true,
    );
    console.log(
      'Vyhledávání OK: skutečné filtry, řazení, mezery, všechny zdroje konfliktů, pokrytí, soukromí a autorizované přesuny.',
    );
  } finally {
    await prisma.$transaction(async (tx) => {
      await tx.event.deleteMany({ where: { id: { in: eventIds } } });
      await tx.room.deleteMany({ where: { buildingId: building.id } });
      await tx.building.delete({ where: { id: building.id } });
    });
  }
}
