import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { notificationsApi } from '../lib/notifications';
import { handlers } from './handlers';
import { resetMockEvents } from './events';
import { mockEvents } from './event-data';
import { mockNotifications } from './notification-data';

const server = setupServer(...handlers);
const base = 'http://localhost:5173/api';
const headers = (actor: string) => ({
  Authorization: `Bearer mock.${actor}`,
  'Content-Type': 'application/json',
});
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  resetMockEvents();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-02T20:00:00Z'));
});
afterEach(() => {
  resetMockEvents();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function fixture() {
  const created = await fetch(`${base}/events`, {
    method: 'POST',
    headers: headers('organizer'),
    body: JSON.stringify({ title: 'Public event', expectedAttendees: 10 }),
  });
  const event = (await created.json()) as { id: string };
  mockEvents
    .find((row) => row.id === event.id)!
    .registrations.push({
      id: 'registration',
      eventId: event.id,
      userId: 'member',
      status: 'REGISTERED',
      createdAt: new Date().toISOString(),
    });
  return event;
}
function asActor(actor: string) {
  vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
  vi.stubGlobal('sessionStorage', { getItem: () => `mock.${actor}` });
}
describe('notification mock and typed client', () => {
  it('sends idempotently and reads only the caller’s messages', async () => {
    const event = await fixture();
    asActor('organizer');
    expect(await notificationsApi.notify(event.id, 'Approved message', 'request-1')).toEqual({
      recipientCount: 1,
    });
    expect(await notificationsApi.notify(event.id, 'Approved message', 'request-1')).toEqual({
      recipientCount: 1,
    });
    expect(mockNotifications).toHaveLength(1);
    expect(await notificationsApi.list()).toEqual([]);
    const conflict = await fetch(`${base}/events/${event.id}/notify`, {
      method: 'POST',
      headers: { ...headers('organizer'), 'Idempotency-Key': 'request-1' },
      body: JSON.stringify({ message: 'Different' }),
    });
    expect(conflict.status).toBe(409);
    asActor('member');
    const rows = await notificationsApi.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty('userId');
    expect((await notificationsApi.markRead(rows[0].id)).readAt).toBeTruthy();
    expect(await notificationsApi.markAllRead()).toEqual({ updatedCount: 0 });
    asActor('organizer');
    await notificationsApi.notify(event.id, 'Second message');
    asActor('member');
    expect(await notificationsApi.markAllRead()).toEqual({ updatedCount: 1 });
    expect(await notificationsApi.markAllRead()).toEqual({ updatedCount: 0 });
  });
  it('does not grant admin/foreign users access to another inbox and enforces write roles', async () => {
    const event = await fixture();
    asActor('organizer');
    await notificationsApi.notify(event.id, 'Private inbox');
    for (const actor of ['admin', 'manager', 'organizer']) {
      expect(
        (
          await fetch(`${base}/notifications/${mockNotifications[0].id}/read`, {
            method: 'POST',
            headers: headers(actor),
          })
        ).status,
      ).toBe(404);
    }
    expect((await fetch(`${base}/notifications`)).status).toBe(401);
    for (const [actor, status] of [
      ['member', 403],
      ['manager', 404],
    ] as const) {
      expect(
        (
          await fetch(`${base}/events/${event.id}/notify`, {
            method: 'POST',
            headers: headers(actor),
            body: JSON.stringify({ message: 'Denied' }),
          })
        ).status,
      ).toBe(status);
    }
  });
  it('does not copy a private reservation note into automatic participant messages', async () => {
    const event = await fixture();
    const startsAt = new Date(Date.now() + 86_400_000),
      endsAt = new Date(startsAt.getTime() + 3_600_000);
    const result = await fetch(`${base}/reservations`, {
      method: 'POST',
      headers: headers('organizer'),
      body: JSON.stringify({
        eventId: event.id,
        roomId: 'r2',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        note: 'PRIVATE_RESERVATION_NOTE',
      }),
    });
    expect(result.status).toBe(201);
    asActor('member');
    const rows = await notificationsApi.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toBe('Rezervace vytvořena: Public event.');
    expect(JSON.stringify(rows)).not.toContain('PRIVATE_RESERVATION_NOTE');
  });
});
