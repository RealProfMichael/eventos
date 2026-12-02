import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { handlers } from './handlers';
import { mockEvents } from './event-data';
import { resetMockEvents } from './events';

const reservations = () => mockEvents.flatMap((event) => event.reservations);

const server = setupServer(...handlers);
const base = 'http://localhost/api';
const details = { title: 'Workshop', expectedAttendees: 10, capacityLimit: 30 };
const selection = { roomId: 'r2', startsAt: '2026-11-18T17:00:00Z', endsAt: '2026-11-18T18:00:00Z' };
const post = (path: string, body: unknown, actor = 'organizer') =>
  fetch(base + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(actor ? { Authorization: `Bearer mock.${actor}` } : {}),
    },
    body: JSON.stringify(body),
  });
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  resetMockEvents();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => server.close());

it('rejects anonymous and MEMBER writes and hides another owner’s draft/reservations', async () => {
  expect((await post('/events', details, '')).status).toBe(401);
  expect((await post('/events', details, 'member')).status).toBe(403);
  const created = await post('/events', details);
  const event = await created.json();
  expect((await post('/reservations', { ...selection, eventId: event.id }, 'manager')).status).toBe(404);
  const response = await fetch(`${base}/reservations?eventId=${event.id}`, {
    headers: { Authorization: 'Bearer mock.manager' },
  });
  expect(response.status).toBe(404);
  expect(reservations()).toHaveLength(0);
});

it('rechecks capacity including the registration limit and rejects unverified schedule coverage', async () => {
  const created = await post('/events', details);
  const event = await created.json();
  const capacity = await post('/reservations', { ...selection, eventId: event.id });
  expect(capacity.status).toBe(409);
  expect(await capacity.json()).toMatchObject({
    details: { ok: false, conflicts: [expect.objectContaining({ kind: 'CAPACITY' })] },
  });
  const unverified = await post('/reservations', { ...selection, roomId: 'r1', eventId: event.id });
  expect(unverified.status).toBe(409);
  expect(await unverified.json()).toMatchObject({
    details: { conflicts: [expect.objectContaining({ kind: 'UNVERIFIED_SCHEDULE' })] },
  });
  expect(mockEvents).toHaveLength(1);
  expect(reservations()).toHaveLength(0);
});
