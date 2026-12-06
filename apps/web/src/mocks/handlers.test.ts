import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import {
  CalendarItemSchema,
  EventSchema,
  LoginResponseSchema,
  OccupancyResponseSchema,
  RoomSchema,
} from '@eventos/shared';
import { handlers } from './handlers';
import { mockEvents } from './event-data';
import { resetMockEvents } from './events';

const server = setupServer(...handlers);
const base = 'http://localhost:5173/api';
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
describe('mock API contracts', () => {
  it.each([
    ['admin', 'ADMIN'],
    ['spravce', 'SPACE_MANAGER'],
    ['organizator', 'ORGANIZER'],
    ['student', 'MEMBER'],
  ])('returns the selected %s role', async (email, role) => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${email}@eventos.local`, password: 'eventos123' }),
    });
    expect(LoginResponseSchema.parse(await response.json()).user.role).toBe(role);
  });
  it('filters catalogue consistently with the backend', async () => {
    const response = await fetch(`${base}/rooms?buildingCode=A&minCapacity=50`, {
      headers: { Authorization: 'Bearer mock.organizer' },
    });
    const result = RoomSchema.array().parse(await response.json());
    expect(result).toHaveLength(1);
    expect(result[0].buildingCode).toBe('A');
  });
  it('does not advertise missing occupancy as verified availability', async () => {
    const response = await fetch(
      `${base}/rooms/r1/occupancy?from=2026-10-14T13:00:00Z&to=2026-10-14T16:00:00Z`,
      { headers: { Authorization: 'Bearer mock.organizer' } },
    );
    expect(OccupancyResponseSchema.parse(await response.json()).coverage.verified).toBe(false);
  });
  it('rejects invalid credentials', async () => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@eventos.local', password: 'wrong' }),
    });
    expect(response.status).toBe(401);
  });
  it('registers a member and rejects a duplicate email', async () => {
    const response = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'Novy@eventos.local',
        name: '  Nový člen  ',
        password: 'heslo1234',
        role: 'ADMIN',
      }),
    });
    expect(response.status).toBe(201);
    const created = LoginResponseSchema.parse(await response.json());
    expect(created.user).toMatchObject({ email: 'novy@eventos.local', name: 'Nový člen', role: 'MEMBER' });
    expect(created.user).not.toHaveProperty('passwordHash');
    const duplicate = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'novy@eventos.local', name: 'Duplikát', password: 'heslo1234' }),
    });
    expect(duplicate.status).toBe(409);
  });
  it('rejects a new password longer than 72 UTF-8 bytes without changing the current one', async () => {
    const response = await fetch(`${base}/auth/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock.member' },
      body: JSON.stringify({ currentPassword: 'eventos123', newPassword: `${'ž'.repeat(36)}x` }),
    });
    expect(response.status).toBe(400);
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@eventos.local', password: 'eventos123' }),
    });
    expect(login.status).toBe(201);
  });
  it('rejects a wrong current password', async () => {
    const response = await fetch(`${base}/auth/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock.member' },
      body: JSON.stringify({ currentPassword: 'spatneheslo', newPassword: 'noveheslo1' }),
    });
    expect(response.status).toBe(400);
  });
  it('serves the calendar feed with backend-compatible visibility and filters', async () => {
    resetMockEvents();
    const iso = (hour: number) => `2026-11-18T${String(hour).padStart(2, '0')}:00:00.000Z`;
    const base_ = { description: null, capacityLimit: null, registrationOpen: false, registrations: [] };
    const reservation = (
      id: string,
      eventId: string,
      roomId: string,
      h: number,
      status: 'CONFIRMED' | 'CANCELLED',
    ) => ({
      id,
      eventId,
      roomId,
      startsAt: iso(h),
      endsAt: iso(h + 1),
      status,
      requestedById: 'organizer',
      decidedById: null,
      decidedAt: null,
      note: null,
    });
    const stamp = '2026-11-01T00:00:00.000Z';
    mockEvents.push(
      {
        ...base_,
        id: 'e1',
        title: 'Veřejná',
        organizerId: 'organizer',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        expectedAttendees: 10,
        createdAt: stamp,
        updatedAt: stamp,
        reservations: [
          reservation('x1', 'e1', 'r1', 10, 'CONFIRMED'),
          reservation('x2', 'e1', 'r4', 12, 'CONFIRMED'),
          reservation('x3', 'e1', 'r1', 14, 'CANCELLED'),
        ],
      },
      {
        ...base_,
        id: 'e2',
        title: 'Návrh',
        organizerId: 'organizer',
        status: 'DRAFT',
        visibility: 'PUBLIC',
        expectedAttendees: 10,
        createdAt: stamp,
        updatedAt: stamp,
        reservations: [reservation('x4', 'e2', 'r1', 16, 'CONFIRMED')],
      },
    );
    const get = async (query: string, token: string) =>
      await fetch(`${base}/calendar?from=${iso(0)}&to=${iso(23)}${query}`, {
        headers: { Authorization: `Bearer mock.${token}` },
      });
    const ids = async (query: string, token: string) =>
      CalendarItemSchema.array()
        .parse(await (await get(query, token)).json())
        .map((item) => item.id);
    expect(await ids('', 'organizer')).toEqual(['x1', 'x2', 'x4']);
    expect(await ids('', 'member')).toEqual(['x1', 'x2']);
    expect(await ids('&mine=true', 'member')).toEqual([]);
    expect(await ids('&roomId=r4', 'organizer')).toEqual(['x2']);
    expect(await ids('&buildingId=b2', 'organizer')).toEqual(['x2']);
    expect((await get('', 'organizer')).status).toBe(200);
    expect(
      (
        await fetch(`${base}/calendar?from=${iso(5)}&to=${iso(5)}`, {
          headers: { Authorization: 'Bearer mock.organizer' },
        })
      ).status,
    ).toBe(400);
    expect((await fetch(`${base}/calendar?from=${iso(0)}&to=${iso(23)}`)).status).toBe(401);
    resetMockEvents();
  });
  it('hides foreign drafts and refuses publish without a confirmed reservation', async () => {
    resetMockEvents();
    const created = await fetch(`${base}/events`, {
      method: 'POST',
      headers: { Authorization: 'Bearer mock.organizer', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Interní seminář', expectedAttendees: 12, visibility: 'INTERNAL' }),
    });
    const event = EventSchema.parse(await created.json());
    expect(created.status).toBe(201);
    expect(event.status).toBe('DRAFT');
    expect(event.organizerId).toBe('organizer');
    expect((await fetch(`${base}/events`, { headers: { Authorization: 'Bearer mock.member' } })).status).toBe(
      200,
    );
    const listed = await fetch(`${base}/events`, { headers: { Authorization: 'Bearer mock.member' } });
    expect((await listed.json()).items).toEqual([]);
    expect(
      (await fetch(`${base}/events/${event.id}`, { headers: { Authorization: 'Bearer mock.member' } }))
        .status,
    ).toBe(404);
    expect(
      (
        await fetch(`${base}/events`, {
          method: 'POST',
          headers: { Authorization: 'Bearer mock.member', 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Studentská akce', expectedAttendees: 5 }),
        })
      ).status,
    ).toBe(403);
    const published = await fetch(`${base}/events/${event.id}/publish`, {
      method: 'POST',
      headers: { Authorization: 'Bearer mock.organizer' },
    });
    expect(published.status).toBe(409);
    const cancelled = await fetch(`${base}/events/${event.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: 'Bearer mock.organizer' },
    });
    expect(EventSchema.parse(await cancelled.json()).status).toBe('CANCELLED');
  });
});
