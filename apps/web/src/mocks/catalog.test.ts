import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { RoomSchema } from '@eventos/shared';
import { catalogHandlers } from './catalog';

const server = setupServer(...catalogHandlers);
const base = 'http://localhost:5173/api';
const headers = { Authorization: 'Bearer mock.organizer' };
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

describe('catalogue search', () => {
  it.each([
    ['  UČEBNA  ', ['r2', 'r4', 'r3', 'r1']],
    ['fim', ['r2', 'r4', 'r3', 'r1']],
    ['budova a', ['r4']],
    ['j8', ['r2']],
    ['projektor', ['r3']],
    ['missing-value', []],
    ['  ', ['r2', 'r4', 'r3', 'r1']],
  ])('searches %s and sorts by capacity and code', async (q, ids) => {
    const response = await fetch(`${base}/rooms?${new URLSearchParams({ q })}`, { headers });
    expect(response.status).toBe(200);
    expect(
      RoomSchema.array()
        .parse(await response.json())
        .map((room) => room.id),
    ).toEqual(ids);
  });

  it('combines search with the other filters', async () => {
    const response = await fetch(
      `${base}/rooms?q=fim&buildingCode=J&type=učebna&minCapacity=50&feature=projektor`,
      { headers },
    );
    expect(
      RoomSchema.array()
        .parse(await response.json())
        .map((room) => room.id),
    ).toEqual(['r3']);
  });

  it('rejects invalid capacity, unauthenticated access and missing details', async () => {
    expect((await fetch(`${base}/rooms?minCapacity=0`, { headers })).status).toBe(400);
    expect((await fetch(`${base}/rooms?q=fim`)).status).toBe(401);
    expect((await fetch(`${base}/rooms/missing`, { headers })).status).toBe(404);
  });
});
