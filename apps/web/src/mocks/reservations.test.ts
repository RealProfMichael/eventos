import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { ConflictCheckResultSchema, ReservationSchema } from '@eventos/shared';
import { handlers } from './handlers';
import { rooms } from './data';
import { mockReservationEvents, mockReservations, resetMockReservations } from './reservation-data';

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
    expect(mockReservations).toHaveLength(1);
    expect((await check()).ok).toBe(true);
  });

  it('serializes simultaneous mock requests and enforces one active room per event', async () => {
    const responses = await Promise.all([request('/reservations', body), request('/reservations', body)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await request('/reservations', { ...body, roomId: 'r2' })).status).toBe(409);
    expect(mockReservations).toHaveLength(1);
  });

  it('derives PENDING from the room and closes registrations', async () => {
    const room = rooms.find((row) => row.id === 'r3')!;
    const previous = room.requiresApproval;
    room.requiresApproval = true;
    mockReservationEvents[0].registrationOpen = true;
    try {
      const response = await request('/reservations', body);
      expect(response.status).toBe(201);
      expect(ReservationSchema.parse(await response.json()).status).toBe('PENDING');
      expect(mockReservationEvents[0].registrationOpen).toBe(false);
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
    mockReservationEvents[0].capacityLimit = 70;
    const capacity = await request('/reservations', body);
    expect(capacity.status).toBe(409);
    expect(JSON.stringify(await capacity.json())).toContain('CAPACITY');
    mockReservationEvents[0].capacityLimit = null;
    const uncovered = await request('/reservations', { ...body, roomId: 'r1' });
    expect(uncovered.status).toBe(409);
    expect(JSON.stringify(await uncovered.json())).toContain('UNVERIFIED_SCHEDULE');
    mockReservationEvents[0].status = 'CANCELLED';
    expect((await request('/reservations', body)).status).toBe(409);
    expect(mockReservations).toHaveLength(0);
  });
});
