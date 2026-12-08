import assert from 'node:assert/strict';
import { withQ02Fixture } from './q02-fixture.mjs';

/** Existing storage constraints and actual read APIs; not a substitute for B-13/B-14 writes. */
export async function verifyQ02Storage(context) {
  await withQ02Fixture(
    context,
    async ({
      prisma,
      request,
      shared,
      actors,
      building,
      startsAt,
      endsAt,
      makeRoom,
      makeEvent,
      makeReservation,
      suffix,
    }) => {
      for (const states of [
        ['PENDING', 'PENDING'],
        ['CONFIRMED', 'CONFIRMED'],
        ['PENDING', 'CONFIRMED'],
      ]) {
        const room = await makeRoom();
        const events = [await makeEvent(), await makeEvent({ organizerId: actors.other.id })];
        const race = await Promise.allSettled(
          events.map((event, index) => makeReservation(event, room, { status: states[index] })),
        );
        assert.equal(
          race.filter((result) => result.status === 'fulfilled').length,
          1,
          `DB exclusion: ${states}`,
        );
        const loserIndex = race.findIndex((result) => result.status === 'rejected');
        const loser = race[loserIndex];
        assert(loser);
        assert.match(
          String(loser.reason),
          /Reservation_no_active_overlap|\b40P01\b/,
          'Only exclusion violation or PostgreSQL deadlock is valid for this raw insert race.',
        );
        // Concurrent GiST checks can abort one raw insert with SQLSTATE 40P01.
        // Once both operations finish, a single replay must hit the exact exclusion constraint.
        // HTTP acceptance still requires 201/409 and never accepts an unhandled DB error.
        await assert.rejects(
          () => makeReservation(events[loserIndex], room, { status: states[loserIndex] }),
          (error) => /Reservation_no_active_overlap/.test(String(error)),
        );
        assert.equal(
          await prisma.reservation.count({
            where: { roomId: room.id, status: { in: ['PENDING', 'CONFIRMED'] } },
          }),
          1,
        );
      }

      const duplicateEvent = await makeEvent();
      const data = { eventId: duplicateEvent.id, userId: actors.member.id };
      const duplicate = await Promise.allSettled([
        prisma.registration.create({ data }),
        prisma.registration.create({ data }),
      ]);
      assert.equal(duplicate.filter((result) => result.status === 'fulfilled').length, 1);
      assert.equal(duplicate.find((result) => result.status === 'rejected')?.reason.code, 'P2002');
      assert.equal(await prisma.registration.count({ where: data }), 1);

      const rollbackRoom = await makeRoom();
      await assert.rejects(
        () =>
          prisma.$transaction(async (tx) => {
            await tx.reservation.create({
              data: {
                eventId: duplicateEvent.id,
                roomId: rollbackRoom.id,
                startsAt,
                endsAt,
                status: 'CONFIRMED',
                requestedById: actors.owner.id,
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: actors.owner.id,
                actorType: 'USER',
                entityType: 'Event',
                entityId: duplicateEvent.id,
                action: 'q02-rollback',
                changes: { suffix },
              },
            });
            await tx.registration.create({ data }); // Deliberately violate the existing unique constraint late.
          }),
        (error) => error.code === 'P2002',
      );
      assert.equal(await prisma.reservation.count({ where: { roomId: rollbackRoom.id } }), 0);
      assert.equal(
        await prisma.auditLog.count({ where: { entityId: duplicateEvent.id, action: 'q02-rollback' } }),
        0,
      );

      const room = await makeRoom();
      const draft = await makeEvent();
      const active = await makeReservation(draft, room, { note: `Q02 private note ${suffix}` });
      await makeReservation(draft, room, { status: 'CANCELLED' });
      await makeReservation(draft, room, { status: 'REJECTED' });
      const audit = await prisma.auditLog.create({
        data: {
          actorId: actors.owner.id,
          actorType: 'USER',
          entityType: 'Event',
          entityId: draft.id,
          action: 'q02-private-history',
          changes: { secret: `Q02 history ${suffix}` },
        },
      });
      const secrets = [draft.title, draft.description, active.note, audit.id, audit.changes.secret, draft.id];
      const noLeak = (value) => {
        const raw = JSON.stringify(value);
        for (const secret of secrets)
          assert(!raw.includes(secret), `Private DRAFT/history leaked: ${secret}`);
      };
      const interval = {
        roomId: room.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        expectedAttendees: 2,
      };
      const path = `/rooms/${room.id}/occupancy?from=${interval.startsAt}&to=${interval.endsAt}`;
      assert.equal((await request(path)).status, 401);
      for (const actor of Object.values(actors)) {
        const occupancy = await request(path, { token: actor.token });
        assert.equal(occupancy.status, 200);
        const parsed = shared.OccupancyResponseSchema.parse(occupancy.data);
        assert.deepEqual(parsed.items, [
          {
            kind: 'RESERVATION',
            title: 'Rezervováno',
            reservationStatus: 'CONFIRMED',
            startsAt: interval.startsAt,
            endsAt: interval.endsAt,
            refId: active.id,
          },
        ]);
        noLeak(occupancy.data);
        const checked = await request('/availability/check', {
          method: 'POST',
          token: actor.token,
          body: interval,
        });
        assert.equal(checked.status, 200);
        assert.equal(shared.ConflictCheckResultSchema.parse(checked.data).ok, false);
        noLeak(checked.data);
        const search = await request('/availability/search', {
          method: 'POST',
          token: actor.token,
          body: {
            minCapacity: 2,
            buildingCodes: [building.code],
            windowStart: interval.startsAt,
            windowEnd: new Date(endsAt.getTime() + 3_600_000).toISOString(),
            durationMinutes: 60,
          },
        });
        assert.equal(search.status, 200);
        const result = shared.AvailabilityResponseSchema.parse(search.data);
        assert(
          result.items.some((item) => item.room.id === room.id),
          'Privacy must not be satisfied by returning no matching room.',
        );
        noLeak(search.data);
      }
      for (const actor of [actors.other, actors.member, actors.manager]) {
        const query = (id) =>
          request('/availability/check', {
            method: 'POST',
            token: actor.token,
            body: { ...interval, ignoreReservationId: id },
          });
        const [foreign, missing] = await Promise.all([query(active.id), query(`missing-${suffix}`)]);
        assert.equal(foreign.status, 404);
        assert.deepEqual(foreign, missing, 'Missing and foreign IDs must not form an existence oracle.');
      }
      console.log(
        'Q02 storage OK: mixed reservation races, registration uniqueness, transaction rollback and private DRAFT/history redaction over real HTTP.',
      );
    },
  );
}
