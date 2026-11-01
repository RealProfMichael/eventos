import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const demo = JSON.parse(readFileSync(new URL('../fixtures/demo/scenario.json', import.meta.url), 'utf8'));

/** The presentation uses the seeded rooms and the real HTTP contract, never synthetic availability. */
export async function verifyDemo({ prisma, request, token, shared, seed }) {
  const event = await prisma.event.findFirstOrThrow({
    where: { title: demo.title },
    include: { reservations: true, registrations: true },
  });
  assert.equal(event.status, 'PUBLISHED');
  assert.equal(event.expectedAttendees, demo.expectedAttendees);
  assert.equal(event.capacityLimit, demo.capacityLimit);
  assert.equal(event.registrations.length, 1);
  const [reservation] = event.reservations;
  assert.equal(event.reservations.length, 1);
  assert.equal(reservation.status, 'CONFIRMED');
  assert.equal(reservation.startsAt.toISOString(), demo.startsAt);
  assert.equal(reservation.endsAt.toISOString(), demo.endsAt);
  const room = await prisma.room.findUniqueOrThrow({ where: { id: reservation.roomId } });
  assert.equal(room.code, demo.roomCode);
  const post = (body, caller = token) =>
    request('/availability/check', { method: 'POST', token: caller, body });
  const input = {
    roomId: room.id,
    startsAt: demo.startsAt,
    endsAt: demo.endsAt,
    expectedAttendees: demo.expectedAttendees,
    ignoreReservationId: reservation.id,
  };
  const check = async (body) => {
    const response = await post(body);
    assert.equal(response.status, 200);
    return shared.ConflictCheckResultSchema.parse(response.data);
  };
  assert.equal((await check(input)).ok, true, 'Seed musí mít ověřené pokrytí a žádnou kolizi.');
  assert(
    (await check({ ...input, ignoreReservationId: undefined })).conflicts.some(
      (c) => c.kind === 'RESERVATION',
    ),
  );
  assert(
    (
      await check({ ...input, startsAt: '2026-11-18T13:00:00Z', endsAt: '2026-11-18T14:00:00Z' })
    ).conflicts.some((c) => c.kind === 'SCHEDULE'),
  );
  assert(
    (
      await check({ ...input, startsAt: '2027-02-02T17:00:00Z', endsAt: '2027-02-02T20:00:00Z' })
    ).conflicts.some((c) => c.kind === 'UNVERIFIED_SCHEDULE'),
  );
  assert.equal((await post(input, '')).status, 401);
  const member = await request('/auth/login', {
    method: 'POST',
    body: { email: 'student@eventos.local', password: 'eventos123' },
  });
  assert.equal(member.status, 201);
  assert.equal(
    (await post(input, member.data.accessToken)).status,
    404,
    'Člen nesmí ignorovat cizí rezervaci.',
  );
  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'spravce@eventos.local' } });
  // Rehearse the future outage using a temporary DB setup, not an unimplemented write endpoint.
  const block = await prisma.roomBlock.create({
    data: {
      roomId: room.id,
      startsAt: new Date(demo.outage.startsAt),
      endsAt: new Date(demo.outage.endsAt),
      reason: demo.outage.reason,
      createdById: manager.id,
    },
  });
  try {
    await assert.rejects(
      seed,
      (error) => error.code !== 0 && /Demo termín/.test(String(error.stderr)),
      'Opakovaný seed nesmí tiše přijmout existující demo akci zasaženou výpadkem.',
    );
    assert((await check(input)).conflicts.some((c) => c.kind === 'BLOCK'));
    for (const alternative of demo.alternatives) {
      const candidate = await prisma.room.findFirstOrThrow({
        where: { code: alternative.roomCode, building: { code: demo.buildingCode } },
      });
      const result = await check({ ...input, ...alternative, roomId: candidate.id });
      assert.equal(result.ok, true, `Alternativa ${alternative.startsAt} musí být volná i při výpadku.`);
      const search = await request('/availability/search', {
        method: 'POST',
        token,
        body: {
          minCapacity: demo.expectedAttendees,
          buildingCodes: [demo.buildingCode],
          windowStart: alternative.startsAt,
          windowEnd: alternative.endsAt,
        },
      });
      assert.equal(search.status, 200);
      const found = shared.AvailabilityResponseSchema.parse(search.data).items.find(
        (i) => i.room.id === candidate.id,
      );
      assert(found, 'Alternativa musí být dohledatelná skutečným API.');
      assert.equal(found.coverage.verified, true);
      assert.equal(found.coverage.source, 'FIXTURE');
    }
    const rejected = await prisma.room.findFirstOrThrow({
      where: { code: demo.rejectedRoomCode, building: { code: demo.buildingCode } },
    });
    assert((await check({ ...input, roomId: rejected.id })).conflicts.some((c) => c.kind === 'CAPACITY'));
  } finally {
    await prisma.roomBlock.delete({ where: { id: block.id } });
  }
  assert.equal((await check(input)).ok, true, 'Nácvik výpadku musí uklidit vlastní blokaci.');
  console.log(
    'Demo Q-04 OK: seed bez HTTP, termín, dvě alternativy, výpadek, kapacita, rozvrh, pokrytí a oprávnění.',
  );
}
