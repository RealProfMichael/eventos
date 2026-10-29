import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** Exercise catalogue filters through HTTP against real PostgreSQL, with isolated test data. */
export async function verifyCatalogSearch({ prisma, request, token, shared }) {
  const building = await prisma.building.create({
    data: { code: `CAT-${randomUUID()}`, name: 'Catalogue Search Campus', source: 'LOCAL' },
  });
  try {
    const makeRoom = (code, extra = {}) =>
      prisma.room.create({
        data: {
          buildingId: building.id,
          code,
          type: 'Computer Laboratory',
          department: 'Informatics',
          capacity: 30,
          features: ['PC'],
          source: 'LOCAL',
          ...extra,
        },
      });
    const first = await makeRoom('C1');
    const second = await makeRoom('C2', { capacity: 60, note: 'Wheelchair access' });
    await makeRoom('inactive', { isActive: false });
    const list = async (filters = {}) => {
      const response = await request(
        `/rooms?${new URLSearchParams({ buildingId: building.id, ...filters })}`,
        { token },
      );
      assert.equal(response.status, 200);
      return shared.RoomSchema.array().parse(response.data);
    };
    for (const q of ['  COMPUTER  ', 'informATics', 'search campus', building.code.toLowerCase(), '   ']) {
      assert.deepEqual(
        (await list({ q })).map((room) => room.id),
        [first.id, second.id],
        q,
      );
    }
    assert.deepEqual(
      (await list({ q: 'wheelchair' })).map((room) => room.id),
      [second.id],
    );
    assert.deepEqual(
      (await list({ q: 'c1' })).map((room) => room.id),
      [first.id],
    );
    assert.deepEqual(
      (await list({ q: 'laboratory', type: 'computer laboratory', feature: 'PC', minCapacity: '40' })).map(
        (room) => room.id,
      ),
      [second.id],
    );
    assert.deepEqual(await list({ q: 'missing-value' }), []);
    assert.deepEqual(await list({ q: 'laboratory', feature: 'projector' }), []);
    const detail = await request(`/rooms/${second.id}`, { token });
    assert.equal(detail.status, 200);
    assert.deepEqual(shared.RoomSchema.parse(detail.data), (await list({ q: 'c2' }))[0]);
    assert.equal((await request('/rooms?minCapacity=0', { token })).status, 400);
    assert.equal((await request('/rooms?minCapacity=abc', { token })).status, 400);
    assert.equal((await request(`/rooms/${randomUUID()}`, { token })).status, 404);
    assert.equal((await request('/rooms?q=computer')).status, 401);
  } finally {
    await prisma.room.deleteMany({ where: { buildingId: building.id } });
    await prisma.building.delete({ where: { id: building.id } });
  }
}
