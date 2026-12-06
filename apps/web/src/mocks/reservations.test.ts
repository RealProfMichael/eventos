import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import {
  ConflictCheckResultSchema,
  EventDetailSchema,
  EventSchema,
  ReservationAlternativeSchema,
  ReservationChangeConflictSchema,
  ReservationSchema,
} from '@eventos/shared';
import { handlers } from './handlers';
import { rooms } from './data';
import { mockEvents, mockEventRoomBlocks } from './event-data';
import { resetMockEvents } from './events';

function resetMockReservations() {
  resetMockEvents();
  mockEvents.push(
    ...['organizer', 'manager', 'member'].map((organizerId) => ({
      id: `reservation-demo-${organizerId}`,
      title: 'Ukázkový koncept pro rezervaci',
      description: null,
      organizerId,
      status: 'DRAFT' as const,
      visibility: 'INTERNAL' as const,
      expectedAttendees: 10,
      capacityLimit: null,
      registrationOpen: false,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      reservations: [],
      registrations: [],
    })),
  );
}
const reservations = () => mockEvents.flatMap((event) => event.reservations);

const server = setupServer(...handlers);
const base = 'http://localhost/api';
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
  resetMockReservations();
});
afterEach(() => {
  vi.useRealTimers();
  resetMockReservations();
});
const body = {
  eventId: 'reservation-demo-organizer',
  roomId: 'r3',
  startsAt: '2026-11-18T17:00:00Z',
  endsAt: '2026-11-18T18:00:00Z',
};
const request = (path: string, data?: unknown, actor = 'organizer', method = data ? 'POST' : 'GET') =>
  fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(actor ? { Authorization: `Bearer mock.${actor}` } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });

describe('reservation mock and shared availability', () => {
  it('creates, blocks the room, redacts the note and releases after idempotent cancellation', async () => {
    const created = await request('/reservations', {
      ...body,
      note: 'secret',
      requestedById: 'admin',
      status: 'CONFIRMED',
      actorType: 'AI',
    });
    expect(created.status).toBe(201);
    const row = ReservationSchema.parse(await created.json());
    expect(row.requestedById).toBe('organizer');
    const ignored = { ...body, expectedAttendees: 10, ignoreReservationId: row.id };
    expect(
      ConflictCheckResultSchema.parse(await (await request('/availability/check', ignored)).json()).ok,
    ).toBe(true);
    expect(
      ConflictCheckResultSchema.parse(await (await request('/availability/check', ignored, 'admin')).json())
        .ok,
    ).toBe(true);
    expect((await request('/availability/check', ignored, 'member')).status).toBe(404);
    expect((await request('/availability/check', ignored, 'manager')).status).toBe(404);
    const check = async () => {
      const response = await request('/availability/check', { ...body, expectedAttendees: 10 }, 'member');
      return ConflictCheckResultSchema.parse(await response.json());
    };
    expect((await check()).conflicts[0].kind).toBe('RESERVATION');
    expect(JSON.stringify(await check())).not.toContain('secret');
    expect((await request('/reservations')).status).toBe(200);
    expect(await (await request('/reservations', undefined, 'member')).json()).toEqual([]);
    expect((await request(`/reservations/${row.id}/cancel`, {}, 'manager')).status).toBe(404);
    for (let n = 0; n < 2; n++)
      expect((await request(`/reservations/${row.id}/cancel`, {})).status).toBe(201);
    expect(reservations()).toHaveLength(1);
    expect((await check()).ok).toBe(true);
  });

  it('serializes simultaneous mock requests and enforces one active room per event', async () => {
    const responses = await Promise.all([request('/reservations', body), request('/reservations', body)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await request('/reservations', { ...body, roomId: 'r2' })).status).toBe(409);
    expect(reservations()).toHaveLength(1);
  });

  it('derives PENDING from the room and closes registrations', async () => {
    const room = rooms.find((row) => row.id === 'r3')!;
    const previous = room.requiresApproval;
    room.requiresApproval = true;
    mockEvents[0].registrationOpen = true;
    try {
      const response = await request('/reservations', body);
      expect(response.status).toBe(201);
      expect(ReservationSchema.parse(await response.json()).status).toBe('PENDING');
      expect(mockEvents[0].registrationOpen).toBe(false);
    } finally {
      room.requiresApproval = previous;
    }
  });

  it('checks identity, terminal states, capacity and unverified coverage', async () => {
    expect((await request('/reservations', body, '')).status).toBe(401);
    expect((await request('/reservations', body, 'member')).status).toBe(403);
    expect((await request('/reservations', { ...body, eventId: 'reservation-demo-manager' })).status).toBe(
      404,
    );
    expect((await request('/reservations?eventId=reservation-demo-manager')).status).toBe(404);
    expect((await request('/reservations?mine=invalid')).status).toBe(400);
    expect((await request('/reservations', { ...body, endsAt: body.startsAt })).status).toBe(400);
    mockEvents[0].capacityLimit = 70;
    const capacity = await request('/reservations', body);
    expect(capacity.status).toBe(409);
    expect(JSON.stringify(await capacity.json())).toContain('CAPACITY');
    mockEvents[0].capacityLimit = null;
    const uncovered = await request('/reservations', { ...body, roomId: 'r1' });
    expect(uncovered.status).toBe(409);
    expect(JSON.stringify(await uncovered.json())).toContain('UNVERIFIED_SCHEDULE');
    mockEvents[0].status = 'CANCELLED';
    expect((await request('/reservations', body)).status).toBe(409);
    expect(reservations()).toHaveLength(0);
  });

  it('shares actual event writes, reservations, publish, blocks and event cancellation through handlers', async () => {
    const eventResponse = await request('/events', {
      title: 'Společný mockový tok',
      expectedAttendees: 10,
    });
    expect(eventResponse.status).toBe(201);
    const event = EventSchema.parse(await eventResponse.json());
    const created = await request('/reservations', { ...body, eventId: event.id });
    expect(created.status).toBe(201);
    const booking = ReservationSchema.parse(await created.json());
    const detail = EventDetailSchema.parse(await (await request(`/events/${event.id}`)).json());
    expect(detail.reservations).toEqual([booking]);
    expect(
      ReservationSchema.array().parse(await (await request(`/reservations?eventId=${event.id}`)).json()),
    ).toEqual([booking]);
    expect((await request(`/events/${event.id}/publish`, {})).status).toBe(201);
    expect(
      (await request(`/events/${event.id}`, { registrationOpen: true }, 'organizer', 'PATCH')).status,
    ).toBe(200);
    mockEventRoomBlocks.push({
      id: 'shared-outage',
      roomId: body.roomId,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      reason: 'Výpadek',
      createdById: 'manager',
      createdAt: body.startsAt,
    });
    expect(
      (await request(`/events/${event.id}`, { registrationOpen: false }, 'organizer', 'PATCH')).status,
    ).toBe(200);
    expect(
      (await request(`/events/${event.id}`, { registrationOpen: true }, 'organizer', 'PATCH')).status,
    ).toBe(409);
    mockEventRoomBlocks.length = 0;
    expect((await request(`/events/${event.id}/cancel`, {})).status).toBe(201);
    const cancelled = ReservationSchema.array().parse(
      await (await request(`/reservations?eventId=${event.id}`)).json(),
    );
    expect(cancelled).toEqual([{ ...booking, status: 'CANCELLED' }]);
    expect(
      ConflictCheckResultSchema.parse(
        await (await request('/availability/check', { ...body, expectedAttendees: 10 }, 'member')).json(),
      ).ok,
    ).toBe(true);
  });
});

describe('reservation change and alternatives mock (WP-B-21)', () => {
  const later = { startsAt: '2026-11-18T18:30:00.000Z', endsAt: '2026-11-18T19:30:00.000Z' };
  const create = async () => ReservationSchema.parse(await (await request('/reservations', body)).json());
  const patch = (id: string, data: unknown, actor = 'organizer') =>
    request(`/reservations/${id}`, data, actor, 'PATCH');

  it('moves the reservation with conflict checks, ignoring itself, and keeps note-only edits simple', async () => {
    const row = await create();
    // Posun o půl hodiny se překrývá jen se sebou samým – to konflikt není.
    const shifted = await patch(row.id, { startsAt: '2026-11-18T17:30:00Z', endsAt: '2026-11-18T18:30:00Z' });
    expect(shifted.status).toBe(200);
    expect(ReservationSchema.parse(await shifted.json())).toMatchObject({
      id: row.id,
      startsAt: '2026-11-18T17:30:00.000Z',
      endsAt: '2026-11-18T18:30:00.000Z',
    });
    const noted = ReservationSchema.parse(await (await patch(row.id, { note: 'Nová poznámka' })).json());
    expect(noted.note).toBe('Nová poznámka');
    expect(noted.status).toBe(row.status);

    const other = ReservationSchema.parse(
      await (
        await request('/reservations', { ...body, eventId: 'reservation-demo-manager', ...later }, 'manager')
      ).json(),
    );
    const clash = await patch(row.id, { endsAt: '2026-11-18T19:00:00Z' });
    expect(clash.status).toBe(409);
    const details = ReservationChangeConflictSchema.parse(
      ((await clash.json()) as { details: unknown }).details,
    );
    expect(details.conflicts).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'RESERVATION' })]),
    );
    // UC5 6a: 409 nese i nové alternativy pro původní rezervaci.
    expect(details.alternatives.length).toBeGreaterThan(0);
    expect(reservations().find((item) => item.id === row.id)?.endsAt).toBe('2026-11-18T18:30:00.000Z');
    expect(other.status).not.toBe('CANCELLED');
  });

  it('validates input, ownership, state and time', async () => {
    const row = await create();
    expect((await patch(row.id, {})).status).toBe(400);
    expect((await patch(row.id, { endsAt: '2026-11-18T16:00:00Z' })).status).toBe(400);
    expect((await patch(row.id, { note: 'x' }, 'member')).status).toBe(403);
    expect((await patch(row.id, { note: 'x' }, 'manager')).status).toBe(404);
    expect((await patch('missing', { note: 'x' })).status).toBe(404);
    expect((await patch(row.id, { roomId: 'missing' })).status).toBe(404);
    expect(
      (await patch(row.id, { startsAt: '2026-10-30T10:00:00Z', endsAt: '2026-10-30T11:00:00Z' })).status,
    ).toBe(409);
    expect((await request(`/reservations/${row.id}/cancel`, {})).status).toBe(201);
    expect((await patch(row.id, { note: 'x' })).status).toBe(409);
    expect((await request(`/reservations/${row.id}/alternatives`)).status).toBe(409);
  });

  it('offers other rooms at the same time and the same room at other times when the slot is blocked', async () => {
    const row = await create();
    mockEventRoomBlocks.push({
      id: 'outage-b21',
      roomId: row.roomId,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      reason: 'Výpadek',
      createdById: 'manager',
      createdAt: row.startsAt,
    });
    const response = await request(`/reservations/${row.id}/alternatives`);
    expect(response.status).toBe(200);
    const items = ReservationAlternativeSchema.array().parse(await response.json());
    const sameRoom = items.filter((item) => item.room.id === row.roomId);
    const otherRooms = items.filter((item) => item.room.id !== row.roomId);
    expect(sameRoom.length).toBeGreaterThan(0);
    for (const item of sameRoom) {
      expect(item.startsAt).not.toBe(row.startsAt);
      expect(Date.parse(item.endsAt) - Date.parse(item.startsAt)).toBe(3_600_000);
      expect(item.reasons[0]).toBe('Stejná místnost v jiném čase.');
    }
    for (const item of otherRooms) {
      expect(item).toMatchObject({ startsAt: row.startsAt, endsAt: row.endsAt });
      expect(item.reasons[0]).toBe('Jiná místnost ve stejném čase.');
    }
    // Navržený termín ve stejné místnosti opravdu projde změnou rezervace.
    const moved = await patch(row.id, { startsAt: sameRoom[0].startsAt, endsAt: sameRoom[0].endsAt });
    expect(moved.status).toBe(200);
  });

  it('shows alternatives to the owner, admin and space manager only', async () => {
    const row = await create();
    for (const actor of ['organizer', 'admin', 'manager'])
      expect((await request(`/reservations/${row.id}/alternatives`, undefined, actor)).status).toBe(200);
    expect((await request(`/reservations/${row.id}/alternatives`, undefined, 'member')).status).toBe(404);
    expect((await request(`/reservations/${row.id}/alternatives`, undefined, '')).status).toBe(401);
  });
});
