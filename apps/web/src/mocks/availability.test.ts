import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { AvailabilityResponseSchema, ConflictCheckResultSchema } from '@eventos/shared';
import { handlers } from './handlers';
const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
const base = 'http://localhost:5173/api';
const search = {
  minCapacity: 50,
  windowStart: '2026-10-21T11:00:00Z',
  windowEnd: '2026-10-21T14:00:00Z',
  durationMinutes: 60,
};
const post = (path: string, body: unknown, token = 'mock.organizer') =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
describe('availability mock contracts', () => {
  it('returns actual gaps with coverage and excludes unknown rooms', async () => {
    const response = await post('/availability/search', search);
    expect(response.status).toBe(200);
    const result = AvailabilityResponseSchema.parse(await response.json());
    expect(result.items.map((item) => item.room.id)).toEqual(['r3']);
    expect(result.items[0].freeSlots[0]).toEqual({
      startsAt: '2026-10-21T12:00:00.000Z',
      endsAt: '2026-10-21T14:00:00.000Z',
    });
    expect(result.summary).toEqual({
      matchingRooms: 3,
      verifiedRooms: 1,
      unverifiedRooms: 2,
      availableRooms: 1,
    });
  });
  it('distinguishes no filters matching from unverified coverage', async () => {
    expect(
      AvailabilityResponseSchema.parse(
        await (await post('/availability/search', { ...search, minCapacity: 999 })).json(),
      ).summary.matchingRooms,
    ).toBe(0);
    expect(
      AvailabilityResponseSchema.parse(
        await (
          await post('/availability/search', {
            ...search,
            windowStart: '2028-01-01T12:00:00Z',
            windowEnd: '2028-01-01T15:00:00Z',
          })
        ).json(),
      ).summary.verifiedRooms,
    ).toBe(0);
  });
  it('checks overlap and touching boundaries consistently', async () => {
    const body = { roomId: 'r3', startsAt: '2026-10-21T11:00:00Z', endsAt: '2026-10-21T12:00:00Z' };
    expect(
      ConflictCheckResultSchema.parse(await (await post('/availability/check', body)).json()).conflicts[0]
        .kind,
    ).toBe('SCHEDULE');
    expect(
      ConflictCheckResultSchema.parse(
        await (
          await post('/availability/check', {
            ...body,
            startsAt: body.endsAt,
            endsAt: '2026-10-21T13:00:00Z',
          })
        ).json(),
      ).ok,
    ).toBe(true);
  });
  it('rejects invalid input, anonymous calls and foreign ignore ids', async () => {
    expect((await post('/availability/search', { ...search, windowEnd: search.windowStart })).status).toBe(
      400,
    );
    expect((await post('/availability/search', search, '')).status).toBe(401);
    expect(
      (
        await post('/availability/check', {
          roomId: 'r3',
          startsAt: search.windowStart,
          endsAt: search.windowEnd,
          ignoreReservationId: 'foreign',
        })
      ).status,
    ).toBe(404);
  });
});
