import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import {
  ConflictCheckResultSchema,
  EventDetailSchema,
  EventSchema,
  ReservationSchema,
  RoomBlockSchema,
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

describe('room block mock (WP-B-22)', () => {
  const block = {
    roomId: 'r3',
    startsAt: '2026-11-18T16:00:00Z',
    endsAt: '2026-11-18T17:30:00Z',
    reason: 'Výpadek topení',
  };

  it('reports overlapping reservations, blocks availability and releases it after delete', async () => {
    const created = ReservationSchema.parse(await (await request('/reservations', body)).json());
    mockEvents.find((item) => item.id === created.eventId)!.registrationOpen = true;
    const edge = { ...block, startsAt: '2026-11-18T18:00:00Z', endsAt: '2026-11-18T19:00:00Z' };
    const touching = await request('/room-blocks', edge, 'manager');
    expect(touching.status).toBe(201);
    expect((await touching.json()).affectedReservationIds).toEqual([]);

    const response = await request('/room-blocks', block, 'manager');
    expect(response.status).toBe(201);
    const { id, affectedReservationIds } = (await response.json()) as {
      id: string;
      affectedReservationIds: string[];
    };
    expect(affectedReservationIds).toEqual([created.id]);
    // Výpadek zavřel přihlašování zasažené akce (UC5 *a).
    expect(mockEvents.find((item) => item.id === created.eventId)?.registrationOpen).toBe(false);
    // Blokace nemění rezervaci, jen ji nahlásí.
    expect(reservations().find((row) => row.id === created.id)?.status).toBe(created.status);

    const listed = RoomBlockSchema.array().parse(
      await (await request('/room-blocks', undefined, 'member')).json(),
    );
    expect(listed.map((row) => row.id)).toEqual([id, listed[1].id]);

    const free = { ...block, eventId: 'reservation-demo-manager', expectedAttendees: 10 };
    const blocked = ConflictCheckResultSchema.parse(
      await (await request('/availability/check', free, 'manager')).json(),
    );
    expect(blocked.conflicts.some((conflict) => conflict.kind === 'BLOCK')).toBe(true);

    expect((await request(`/room-blocks/${id}`, undefined, 'manager', 'DELETE')).status).toBe(200);
    expect((await request(`/room-blocks/${id}`, undefined, 'manager', 'DELETE')).status).toBe(404);
    expect(mockEventRoomBlocks.map((row) => row.id)).not.toContain(id);
    // Smazání blokace přihlašování samo neotevře.
    expect(mockEvents.find((item) => item.id === created.eventId)?.registrationOpen).toBe(false);
  });

  it('enforces roles and validates input', async () => {
    expect((await request('/room-blocks', block, 'organizer')).status).toBe(403);
    expect((await request('/room-blocks', block, 'member')).status).toBe(403);
    expect((await request('/room-blocks', block, '')).status).toBe(401);
    expect((await request('/room-blocks', { ...block, roomId: 'missing' }, 'admin')).status).toBe(404);
    expect((await request('/room-blocks', { ...block, endsAt: block.startsAt }, 'admin')).status).toBe(400);
    expect((await request('/room-blocks/missing', undefined, 'organizer', 'DELETE')).status).toBe(403);
    expect((await request('/room-blocks/missing', undefined, 'admin', 'DELETE')).status).toBe(404);
  });
});
