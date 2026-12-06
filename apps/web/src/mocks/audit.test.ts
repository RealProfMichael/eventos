import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { AuditLogSchema } from '@eventos/shared';
import { auditApi } from '../lib/audit';
import { handlers } from './handlers';
import { mockEvents } from './event-data';
import { resetMockEvents } from './events';
import { mockAuditLogs, recordMockAudit } from './audit-data';
import { users } from './data';

const server = setupServer(...handlers);
const base = 'http://localhost:5173/api';
const headers = (id: string) => ({ Authorization: `Bearer mock.${id}`, 'Content-Type': 'application/json' });
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => resetMockEvents());
afterEach(() => {
  resetMockEvents();
  vi.unstubAllGlobals();
});

async function create(actor = 'organizer') {
  const result = await fetch(`${base}/events`, {
    method: 'POST',
    headers: { ...headers(actor), 'X-Actor-Type': 'AI' },
    body: JSON.stringify({ title: 'Audit mock', expectedAttendees: 10, actorType: 'AI', actorId: 'admin' }),
  });
  expect(result.status).toBe(201);
  return result.json() as Promise<{ id: string }>;
}
async function list(actor: string, query: Record<string, string> = {}) {
  const result = await fetch(`${base}/audit?${new URLSearchParams(query)}`, { headers: headers(actor) });
  expect(result.status).toBe(200);
  return AuditLogSchema.array().parse(await result.json());
}

describe('audit mock and client', () => {
  it('records USER writes and filters through the typed client', async () => {
    const event = await create();
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubGlobal('sessionStorage', { getItem: () => 'mock.organizer' });
    const rows = await auditApi.list({ entityType: 'Event', entityId: event.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: 'organizer', actorType: 'USER', action: 'created' });
    expect(await auditApi.list({ actorType: 'AI' })).toEqual([]);
    const changed = await fetch(`${base}/events/${event.id}`, {
      method: 'PATCH',
      headers: { ...headers('organizer'), 'X-Actor-Type': 'SYSTEM' },
      body: JSON.stringify({ title: 'Changed', actorType: 'SYSTEM' }),
    });
    expect(changed.status).toBe(200);
    const logs = await auditApi.list();
    expect(logs).toHaveLength(2);
    expect(logs.find((row) => row.action === 'updated')).toMatchObject({
      actorType: 'USER',
      changes: { title: { before: 'Audit mock', after: 'Changed' } },
    });
  });

  it('hides foreign events, reservations and other registrations, including unfiltered history', async () => {
    const event = await create();
    const stored = mockEvents.find((row) => row.id === event.id)!;
    stored.status = 'PUBLISHED';
    stored.reservations.push({
      id: 'reservation',
      eventId: event.id,
      roomId: 'r1',
      status: 'CANCELLED',
      startsAt: '2035-01-01T10:00:00Z',
      endsAt: '2035-01-01T11:00:00Z',
      requestedById: 'manager',
      decidedById: null,
      decidedAt: null,
      note: 'Private',
    });
    stored.registrations.push(
      {
        id: 'own',
        eventId: event.id,
        userId: 'member',
        status: 'REGISTERED',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'foreign',
        eventId: event.id,
        userId: 'manager',
        status: 'WAITLISTED',
        createdAt: new Date().toISOString(),
      },
    );
    const member = users.find((user) => user.id === 'member')!;
    recordMockAudit(member, 'Reservation', 'reservation', 'updated', { secret: 'reservation' });
    recordMockAudit(member, 'Registration', 'own', 'created', { secret: 'own' });
    recordMockAudit(member, 'Registration', 'foreign', 'created', { secret: 'foreign' });
    recordMockAudit(member, 'Unknown', 'unknown', 'updated', { secret: 'unknown' });
    expect((await list('organizer')).map((row) => row.entityId).sort()).toEqual(
      [event.id, 'reservation', 'own', 'foreign'].sort(),
    );
    expect((await list('member')).map((row) => row.entityId)).toEqual(['own']);
    expect((await list('manager')).map((row) => row.entityId)).toEqual(['foreign']);
    expect(await list('member', { entityType: 'Event', entityId: event.id })).toEqual([]);
    expect(await list('member', { entityId: 'reservation' })).toEqual([]);
    expect((await list('admin')).length).toBe(mockAuditLogs.length);
    const timeline = await list('organizer', { eventId: event.id });
    expect(timeline.map((row) => row.entityId).sort()).toEqual(
      [event.id, 'reservation', 'own', 'foreign'].sort(),
    );
    expect(await list('admin', { eventId: event.id })).toEqual(timeline);
    const createdAt = timeline.find((row) => row.entityId === 'reservation')!.createdAt;
    expect(
      await list('organizer', {
        eventId: event.id,
        entityType: 'Reservation',
        action: 'updated',
        from: createdAt,
      }),
    ).toHaveLength(1);
    expect(await list('organizer', { eventId: event.id, entityType: 'Reservation', to: createdAt })).toEqual(
      [],
    );
    for (const id of [event.id, 'unknown']) {
      expect((await fetch(`${base}/audit?eventId=${id}`, { headers: headers('member') })).status).toBe(404);
    }
    // Ownership is retained when the role changes; restore global fixture after the assertion.
    const owner = users.find((user) => user.id === 'organizer')!;
    const role = owner.role;
    try {
      owner.role = 'MEMBER';
      expect(await list('organizer')).toHaveLength(4);
      expect(await list('organizer', { eventId: event.id })).toEqual(timeline);
    } finally {
      owner.role = role;
    }
  });

  it('rejects missing authentication and bad filters and returns no foreign/missing matches', async () => {
    await create();
    expect((await fetch(`${base}/audit`)).status).toBe(401);
    expect((await fetch(`${base}/audit?actorType=INVALID`, { headers: headers('admin') })).status).toBe(400);
    expect(await list('organizer', { entityId: "' OR TRUE --" })).toEqual([]);
    expect(await list('member')).toEqual([]);
  });
});
