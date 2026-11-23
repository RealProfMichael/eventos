import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { EventDetailSchema, RegistrationSchema } from '@eventos/shared';
import { handlers } from './handlers';
import { mockEvents } from './event-data';
import { resetMockEvents } from './events';

const server = setupServer(...handlers);
const base = 'http://localhost/api';
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  resetMockEvents();
  const now = new Date().toISOString();
  mockEvents.push({
    id: 'event',
    title: 'Registrace',
    description: null,
    status: 'PUBLISHED',
    organizerId: 'organizer',
    visibility: 'PUBLIC',
    expectedAttendees: 1,
    capacityLimit: null,
    registrationOpen: true,
    createdAt: now,
    updatedAt: now,
    registrations: [],
    reservations: [
      {
        id: 'booking',
        eventId: 'event',
        roomId: 'r3',
        startsAt: new Date(Date.now() + 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 90_000_000).toISOString(),
        status: 'CONFIRMED',
        requestedById: 'organizer',
        decidedById: null,
        decidedAt: null,
        note: null,
      },
    ],
  });
});
const call = (actor = 'member', method = 'POST', eventId = 'event') =>
  fetch(`${base}/events/${eventId}/registrations${method === 'DELETE' ? '/me' : ''}`, {
    method,
    headers: actor ? { Authorization: `Bearer mock.${actor}` } : {},
  });
async function parse(response: Response, status = 201) {
  expect(response.status).toBe(status);
  return RegistrationSchema.parse(await response.json());
}

it('shares counts and current registration with event detail, replays and promotes FIFO while closed', async () => {
  const first = await parse(await call());
  expect(first.status).toBe('REGISTERED');
  expect(await parse(await call())).toEqual(first);
  const second = await parse(await call('manager'));
  const third = await parse(await call('admin'));
  expect(second.status).toBe('WAITLISTED');
  expect(third.status).toBe('WAITLISTED');
  const detail = await fetch(`${base}/events/event`, { headers: { Authorization: 'Bearer mock.member' } });
  expect(EventDetailSchema.parse(await detail.json())).toMatchObject({
    registeredCount: 1,
    waitlistedCount: 2,
    myRegistration: first,
  });
  mockEvents[0].registrationOpen = false;
  expect((await call('organizer')).status).toBe(409);
  const cancelled = await parse(await call('member', 'DELETE'), 200);
  expect(cancelled.status).toBe('CANCELLED');
  expect(mockEvents[0].registrations.find((row) => row.id === second.id)?.status).toBe('REGISTERED');
  expect(mockEvents[0].registrations.find((row) => row.id === third.id)?.status).toBe('WAITLISTED');
  expect(await parse(await call('member', 'DELETE'), 200)).toEqual(cancelled);
});

it('rejoins the same unique row at the end of the queue', async () => {
  await parse(await call());
  const second = await parse(await call('manager'));
  const third = await parse(await call('admin'));
  await parse(await call('manager', 'DELETE'), 200);
  const rejoined = await parse(await call('manager'));
  expect(rejoined.id).toBe(second.id);
  expect(Date.parse(rejoined.createdAt)).toBeGreaterThan(Date.parse(third.createdAt));
  expect(mockEvents[0].registrations).toHaveLength(3);
  await parse(await call('member', 'DELETE'), 200);
  expect(mockEvents[0].registrations.find((row) => row.id === third.id)?.status).toBe('REGISTERED');
});

it('serializes last-seat requests and permits participant lists only for owner/admin', async () => {
  const raced = await Promise.all([call('member'), call('manager')]);
  const parsed = await Promise.all(raced.map((response) => parse(response)));
  expect(parsed.map((row) => row.status).sort()).toEqual(['REGISTERED', 'WAITLISTED']);
  for (const actor of ['member', 'manager']) expect((await call(actor, 'GET')).status).toBe(404);
  for (const actor of ['organizer', 'admin']) {
    const response = await call(actor, 'GET');
    expect(response.status).toBe(200);
    expect(RegistrationSchema.array().parse(await response.json())).toEqual(mockEvents[0].registrations);
  }
});

it('enforces auth, visibility, publication, future confirmed booking and attendance', async () => {
  for (const method of ['GET', 'POST', 'DELETE']) expect((await call('', method)).status).toBe(401);
  expect((await call('member', 'DELETE')).status).toBe(404);
  mockEvents[0].visibility = 'INTERNAL';
  expect((await call()).status).toBe(404);
  mockEvents[0].visibility = 'PUBLIC';
  mockEvents[0].status = 'DRAFT';
  expect((await call('organizer')).status).toBe(409);
  mockEvents[0].status = 'PUBLISHED';
  mockEvents[0].reservations[0].status = 'PENDING';
  expect((await call()).status).toBe(409);
  mockEvents[0].reservations[0].status = 'CONFIRMED';
  await parse(await call());
  mockEvents[0].registrations[0].status = 'ATTENDED';
  expect((await call('member', 'DELETE')).status).toBe(409);
  expect((await parse(await call('manager'))).status).toBe('WAITLISTED');
});
