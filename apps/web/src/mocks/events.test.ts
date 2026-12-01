import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { CalendarItemSchema, EventSchema, ReservationSchema } from '@eventos/shared';
import { handlers } from './handlers';
import { resetMockEvents } from './events';
import { mockEvents, mockEventRoomBlocks } from './event-data';

const server = setupServer(...handlers),
  base = 'http://localhost/api';
const headers = { Authorization: 'Bearer mock.organizer', 'Content-Type': 'application/json' };
const startsAt = '2026-11-18T17:00:00.000Z',
  endsAt = '2026-11-18T18:00:00.000Z';
const send = (path: string, method: string, body?: unknown) =>
  fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  resetMockEvents();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => server.close());
async function create() {
  const response = await send('/events', 'POST', { title: 'Lifecycle', expectedAttendees: 10 });
  expect(response.status).toBe(201);
  const result = EventSchema.parse(await response.json());
  const event = mockEvents.find((item) => item.id === result.id)!;
  // A reservation fixture represents B-13's independent write package.
  event.reservations.push(
    ReservationSchema.parse({
      id: 'booking',
      eventId: event.id,
      roomId: 'r3',
      startsAt,
      endsAt,
      status: 'CONFIRMED',
      requestedById: 'organizer',
      decidedById: null,
      decidedAt: null,
      note: 'Private',
    }),
  );
  return event;
}
it('publishes with verified availability and refuses blocked reopen without changes, then recovers', async () => {
  const event = await create();
  const published = await send(`/events/${event.id}/publish`, 'POST');
  expect(published.status).toBe(201);
  expect(EventSchema.parse(await published.json())).toMatchObject({
    status: 'PUBLISHED',
    registrationOpen: true,
  });
  expect((await send(`/events/${event.id}`, 'PATCH', { registrationOpen: false })).status).toBe(200);
  mockEventRoomBlocks.push({
    id: 'outage',
    roomId: 'r3',
    startsAt,
    endsAt,
    reason: 'Outage',
    createdById: 'manager',
    createdAt: startsAt,
  });
  const before = structuredClone(event);
  const rejected = await send(`/events/${event.id}`, 'PATCH', { registrationOpen: true });
  expect(rejected.status).toBe(409);
  expect(await rejected.json()).toMatchObject({
    details: { conflicts: [expect.objectContaining({ kind: 'BLOCK' })] },
  });
  expect(event).toEqual(before);
  mockEventRoomBlocks.length = 0;
  expect((await send(`/events/${event.id}`, 'PATCH', { registrationOpen: true })).status).toBe(200);
  mockEventRoomBlocks.push({
    id: 'outage2',
    roomId: 'r3',
    startsAt,
    endsAt,
    reason: 'Outage',
    createdById: 'manager',
    createdAt: startsAt,
  });
  expect((await send(`/events/${event.id}`, 'PATCH', { registrationOpen: false })).status).toBe(200);
  expect(event.registrationOpen).toBe(false);
});
it.each(['PENDING', 'CANCELLED'] as const)(
  'requires a CONFIRMED reservation for reopen, not %s',
  async (status) => {
    const event = await create();
    event.status = 'PUBLISHED';
    event.reservations[0].status = status;
    expect((await send(`/events/${event.id}`, 'PATCH', { registrationOpen: true })).status).toBe(409);
    expect(event.registrationOpen).toBe(false);
  },
);
it('shares reservations with availability and only permits an owner to ignore their booking', async () => {
  const event = await create();
  const check = { roomId: 'r3', startsAt, endsAt, expectedAttendees: 10 };
  expect(await (await send('/availability/check', 'POST', check)).json()).toMatchObject({ ok: false });
  expect(
    await (await send('/availability/check', 'POST', { ...check, ignoreReservationId: 'booking' })).json(),
  ).toMatchObject({ ok: true });
  const foreign = await fetch(base + '/availability/check', {
    method: 'POST',
    headers: { ...headers, Authorization: 'Bearer mock.manager' },
    body: JSON.stringify({ ...check, ignoreReservationId: 'booking' }),
  });
  expect(foreign.status).toBe(404);
  expect(event.reservations).toHaveLength(1);
});
it('does not publish unverified intervals or accept a capacity update larger than the booked room', async () => {
  const event = await create();
  expect((await send(`/events/${event.id}`, 'PATCH', { capacityLimit: 61 })).status).toBe(409);
  expect(event.capacityLimit).toBeNull();
  event.reservations[0].startsAt = '2027-03-01T17:00:00.000Z';
  event.reservations[0].endsAt = '2027-03-01T18:00:00.000Z';
  expect((await send(`/events/${event.id}/publish`, 'POST')).status).toBe(409);
  expect(event.status).toBe('DRAFT');
});
it.each(['expectedAttendees', 'capacityLimit'])(
  'uses shared numeric bounds for mock create/update (%s)',
  async (field) => {
    const event = await create();
    const before = structuredClone(event);
    expect(
      (await send('/events', 'POST', { title: 'Overflow', expectedAttendees: 10, [field]: 2_147_483_648 }))
        .status,
    ).toBe(400);
    expect((await send(`/events/${event.id}`, 'PATCH', { [field]: 2_147_483_648 })).status).toBe(400);
    expect(mockEvents).toHaveLength(1);
    expect(event).toEqual(before);
  },
);
it('keeps a cancelled event in the calendar like the API, only for those who may read it', async () => {
  const event = await create();
  expect((await send(`/events/${event.id}/publish`, 'POST')).status).toBe(201);
  expect((await send(`/events/${event.id}/cancel`, 'POST')).status).toBe(201);
  const range = '?from=2026-11-16T00:00:00.000Z&to=2026-11-23T00:00:00.000Z';
  const own = CalendarItemSchema.array().parse(await (await send(`/calendar${range}`, 'GET')).json());
  expect(own.filter((item) => item.eventId === event.id)).toEqual([
    expect.objectContaining({ id: 'booking', status: 'CANCELLED' }),
  ]);
  const student = await fetch(`${base}/calendar${range}`, {
    headers: { Authorization: 'Bearer mock.member' },
  });
  expect(student.status).toBe(200);
  const seen = CalendarItemSchema.array().parse(await student.json());
  expect(seen.some((item) => item.eventId === event.id)).toBe(false);
});
