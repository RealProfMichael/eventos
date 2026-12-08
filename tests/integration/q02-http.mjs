import assert from 'node:assert/strict';
import { withQ02Fixture, concurrent, status } from './q02-fixture.mjs';

/** Acceptance tests for real business endpoints. HTTP 501 must fail, never skip or pass. */
export async function verifyQ02Http(context) {
  await withQ02Fixture(
    context,
    async ({
      prisma,
      request,
      shared,
      actors,
      startsAt,
      endsAt,
      makeRoom,
      makeEvent,
      makeReservation,
      suffix,
    }) => {
      status(await request('/reservations?mine=true', { token: actors.owner.token }), 200, 'B-13 list');
      const post = (body, actor = actors.owner) =>
        request('/reservations', { method: 'POST', token: actor.token, body });
      const guardedRoom = await makeRoom();
      const guardedEvent = await makeEvent();
      const guardedBody = {
        eventId: guardedEvent.id,
        roomId: guardedRoom.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      };
      status(
        await request('/reservations', { method: 'POST', body: guardedBody }),
        401,
        'Anonymous reservation',
      );
      status(await post(guardedBody, actors.member), 403, 'MEMBER reservation');
      const denied = await post(guardedBody, actors.other);
      status(denied, 404, 'Foreign DRAFT reservation');
      assert.deepEqual(denied, await post({ ...guardedBody, eventId: `missing-${suffix}` }, actors.other));
      status(
        await post({ ...guardedBody, endsAt: guardedBody.startsAt }),
        400,
        'Invalid reservation interval',
      );
      assert.equal(await prisma.reservation.count({ where: { roomId: guardedRoom.id } }), 0);
      for (const requiresApproval of [false, true]) {
        const room = await makeRoom({ requiresApproval });
        const events = [await makeEvent(), await makeEvent({ organizerId: actors.other.id })];
        const responses = await concurrent(
          events.map((event, index) =>
            post(
              {
                eventId: event.id,
                roomId: room.id,
                startsAt: startsAt.toISOString(),
                endsAt: endsAt.toISOString(),
              },
              index === 0 ? actors.owner : actors.other,
            ),
          ),
        );
        assert.deepEqual(
          responses.map((response) => response.status).sort(),
          [201, 409],
          'Exactly one reservation must win; its competitor must return a domain conflict.',
        );
        const winnerIndex = responses.findIndex((response) => response.status === 201);
        const saved = shared.ReservationSchema.parse(responses[winnerIndex].data);
        assert.equal(saved.eventId, events[winnerIndex].id);
        assert.equal(saved.roomId, room.id);
        assert.equal(saved.requestedById, events[winnerIndex].organizerId);
        assert.equal(Date.parse(saved.startsAt), startsAt.getTime());
        assert.equal(Date.parse(saved.endsAt), endsAt.getTime());
        assert.equal(saved.status, requiresApproval ? 'PENDING' : 'CONFIRMED');
        const occupancyQuery = new URLSearchParams({ from: saved.startsAt, to: saved.endsAt });
        const occupancy = await request(`/rooms/${room.id}/occupancy?${occupancyQuery}`, {
          token: actors.member.token,
        });
        status(occupancy, 200, 'B-13 room occupancy');
        const slot = shared.OccupancyResponseSchema.parse(occupancy.data).items.find(
          (item) => item.refId === saved.id,
        );
        assert.equal(slot?.reservationStatus, saved.status);
        assert.equal(slot?.title, 'Rezervováno');
        shared.ApiErrorSchema.parse(responses[1 - winnerIndex].data);
        const rows = await prisma.reservation.findMany({ where: { roomId: room.id } });
        assert.equal(rows.length, 1, 'A losing request must not leave a partial reservation.');
        assert.equal(rows[0].id, saved.id);
        const actor = winnerIndex === 0 ? actors.owner : actors.other;
        const cancelled = await request(`/reservations/${saved.id}/cancel`, {
          method: 'POST',
          token: actor.token,
        });
        status(cancelled, 201, 'B-13 cancel');
        assert.equal(shared.ReservationSchema.parse(cancelled.data).status, 'CANCELLED');
        const retried = await post(
          {
            eventId: events[1 - winnerIndex].id,
            roomId: room.id,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
          },
          winnerIndex === 0 ? actors.other : actors.owner,
        );
        status(retried, 201, 'A cancelled reservation releases its room');
        assert.equal(
          shared.ReservationSchema.parse(retried.data).status,
          requiresApproval ? 'PENDING' : 'CONFIRMED',
        );
      }

      // Both explicit capacityLimit and its expectedAttendees fallback must serialize the last seat.
      for (const capacityLimit of [1, null]) {
        const room = await makeRoom();
        const event = await makeEvent({
          status: 'PUBLISHED',
          registrationOpen: true,
          expectedAttendees: 1,
          capacityLimit,
        });
        await makeReservation(event, room);
        const registrationPath = `/events/${event.id}/registrations`;
        const participants = [actors.member, actors.secondMember];
        const responses = await concurrent(
          participants.map((actor) => request(registrationPath, { method: 'POST', token: actor.token })),
        );
        const registrations = responses.map((response, index) => {
          status(response, 201, 'B-14 last seat');
          const row = shared.RegistrationSchema.parse(response.data);
          assert.equal(row.eventId, event.id);
          assert.equal(row.userId, participants[index].id);
          return row;
        });
        assert.deepEqual(registrations.map((row) => row.status).sort(), ['REGISTERED', 'WAITLISTED']);
        const persisted = await prisma.registration.findMany({ where: { eventId: event.id } });
        assert.equal(persisted.length, 2);
        for (const row of registrations)
          assert(
            persisted.some(
              (item) => item.id === row.id && item.status === row.status && item.userId === row.userId,
            ),
          );
        const winner = participants[registrations.findIndex((row) => row.status === 'REGISTERED')];
        const waiting = participants.find((actor) => actor.id !== winner.id);
        const cancelled = await request(`${registrationPath}/me`, { method: 'DELETE', token: winner.token });
        status(cancelled, 200, 'B-14 unregister');
        assert.equal(shared.RegistrationSchema.parse(cancelled.data).status, 'CANCELLED');
        const afterCancellation = await prisma.registration.findMany({ where: { eventId: event.id } });
        assert.deepEqual(
          afterCancellation.map((row) => row.status).sort(),
          ['CANCELLED', 'REGISTERED'],
          'Cancellation/promotion must persist without overbooking.',
        );
        assert.equal(
          (
            await prisma.registration.findUniqueOrThrow({
              where: { eventId_userId: { eventId: event.id, userId: waiting.id } },
            })
          ).status,
          'REGISTERED',
          'The waiting participant must take the released seat.',
        );
        const ownerList = await request(registrationPath, { token: actors.owner.token });
        status(ownerList, 200, 'B-14 owner participant list');
        assert(
          shared.RegistrationSchema.array()
            .parse(ownerList.data)
            .some((row) => row.userId === waiting.id && row.status === 'REGISTERED'),
        );
      }

      const room = await makeRoom();
      const published = await makeEvent({ status: 'PUBLISHED', registrationOpen: true });
      await makeReservation(published, room);
      const repeated = await concurrent(
        [0, 1].map(() =>
          request(`/events/${published.id}/registrations`, { method: 'POST', token: actors.member.token }),
        ),
      );
      assert(repeated.some((response) => response.status === 201));
      for (const response of repeated) {
        assert(
          [200, 201, 409].includes(response.status),
          'Duplicate registration must be idempotent or a controlled conflict, never 500/501.',
        );
        if (response.status === 409) shared.ApiErrorSchema.parse(response.data);
        else assert.equal(shared.RegistrationSchema.parse(response.data).userId, actors.member.id);
      }
      assert.equal(
        await prisma.registration.count({ where: { eventId: published.id, userId: actors.member.id } }),
        1,
      );

      const draft = await makeEvent();
      const privateRoom = await makeRoom();
      const reservation = await makeReservation(draft, privateRoom);
      // Even a pre-existing participant must not gain access to somebody else's DRAFT or full history.
      await prisma.registration.create({ data: { eventId: draft.id, userId: actors.member.id } });
      const snapshot = async () => ({
        reservations: await prisma.reservation.findMany({
          where: { eventId: draft.id },
          orderBy: { id: 'asc' },
        }),
        registrations: await prisma.registration.findMany({
          where: { eventId: draft.id },
          orderBy: { id: 'asc' },
        }),
        audits: await prisma.auditLog.findMany({ where: { entityId: draft.id }, orderBy: { id: 'asc' } }),
      });
      const before = await snapshot();
      for (const actor of [actors.other, actors.member, actors.secondMember, actors.manager]) {
        const query = (id) => request(`/events/${id}`, { token: actor.token });
        const [foreign, missing] = await Promise.all([query(draft.id), query(`missing-${suffix}`)]);
        status(foreign, 404, 'B-12 foreign DRAFT detail');
        assert.deepEqual(foreign, missing, 'DRAFT detail must not disclose its existence.');
        const participants = await request(`/events/${draft.id}/registrations`, { token: actor.token });
        status(participants, 404, 'B-14 foreign DRAFT participants');
        const registration = await request(`/events/${draft.id}/registrations`, {
          method: 'POST',
          token: actor.token,
        });
        status(registration, 404, 'B-14 registration must not disclose a foreign DRAFT.');
        const cancel = await request(`/reservations/${reservation.id}/cancel`, {
          method: 'POST',
          token: actor.token,
        });
        assert([403, 404].includes(cancel.status), 'No foreign reservation cancellation.');
        const list = await request('/events?pageSize=200', { token: actor.token });
        status(list, 200, 'B-12 event list');
        assert(!list.data.items.some((event) => event.id === draft.id));
      }
      assert.deepEqual(await snapshot(), before, 'Forbidden requests must not mutate private data.');
      for (const actor of [actors.owner, actors.admin]) {
        const detail = await request(`/events/${draft.id}`, { token: actor.token });
        status(detail, 200, 'Owner/admin DRAFT detail positive control');
        assert.equal(shared.EventDetailSchema.parse(detail.data).id, draft.id);
        const participants = await request(`/events/${draft.id}/registrations`, { token: actor.token });
        status(participants, 200, 'Owner/admin DRAFT participants positive control');
        assert(
          shared.RegistrationSchema.array()
            .parse(participants.data)
            .some((row) => row.userId === actors.member.id),
        );
      }
      console.log(
        'Q02 HTTP OK: reservation races, last-seat races/waitlist promotion, duplicate registration and private DRAFT.',
      );
    },
  );
}

export async function verifyQ02Audit(context) {
  await withQ02Fixture(context, async ({ prisma, request, shared, actors, makeEvent, suffix }) => {
    const draft = await makeEvent();
    await prisma.registration.create({ data: { eventId: draft.id, userId: actors.member.id } });
    const secret = `Q02 audit secret ${suffix}`;
    const audit = await prisma.auditLog.create({
      data: {
        actorId: actors.owner.id,
        actorType: 'USER',
        entityType: 'Event',
        entityId: draft.id,
        action: 'q02-private-history',
        changes: { secret },
      },
    });
    const path = `/audit?entityType=Event&entityId=${draft.id}`;
    for (const actor of [actors.owner, actors.admin]) {
      const history = await request(path, { token: actor.token });
      status(history, 200, 'B-24 owner/admin history');
      assert(
        shared.AuditLogSchema.array()
          .parse(history.data)
          .some((row) => row.id === audit.id),
      );
    }
    for (const actor of [actors.other, actors.member, actors.secondMember, actors.manager]) {
      const history = await request(path, { token: actor.token });
      status(history, 200, 'B-24 filtered foreign history');
      assert.deepEqual(shared.AuditLogSchema.array().parse(history.data), []);

      const broadHistory = await request('/audit', { token: actor.token });
      status(broadHistory, 200, 'B-24 unfiltered foreign history');
      const rows = shared.AuditLogSchema.array().parse(broadHistory.data);
      assert(!rows.some((row) => row.entityId === draft.id || row.id === audit.id));
      assert(!JSON.stringify(rows).includes(secret));
    }
    console.log('Q02 audit HTTP OK: owner/admin can read private history, foreign actors cannot.');
  });
}
