import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { StagRoomsSchema } from './stag.schemas';
import { planCatalogRoom, readStagCatalog, type StagCatalogReader } from './stag.catalog-plan';

const now = new Date('2026-10-19T12:00:00Z');
const raw = JSON.parse(readFileSync(resolve(__dirname, '../../../../../fixtures/stag/rooms/J.json'), 'utf8'));
const room = StagRoomsSchema.parse(raw).mistnostInfo[0];
const reader = (): StagCatalogReader => ({
  getBuildings: vi.fn().mockResolvedValue({
    items: [{ domena: 'BUDOVA', key: 'J', nazev: 'Hradecká', zkratka: null }],
    fetchedAt: now,
  }),
  getRooms: vi.fn().mockResolvedValue({ items: [room], fetchedAt: now }),
});

describe('catalog policy', () => {
  it('stores the inclusive final Prague day as an exclusive UTC boundary across DST', () => {
    const planned = planCatalogRoom(
      { ...room, provozOd: { value: '25.10.2026' }, provozDo: { value: '25.10.2026' } },
      new Date('2026-10-25T12:00:00Z'),
    );
    expect(planned.validFrom).toEqual(new Date('2026-10-24T22:00:00Z'));
    expect(planned.validTo).toEqual(new Date('2026-10-25T23:00:00Z'));
    expect(planned.validTo!.getTime() - planned.validFrom!.getTime()).toBe(25 * 3_600_000);
  });
  it('maps a real public classroom without inventing equipment or approval permissions', () => {
    expect(planCatalogRoom(room, now)).toMatchObject({
      code: 'J1',
      capacity: 150,
      type: 'Učebna',
      stagId: 'PAS-4390',
      requiresApproval: true,
      isActive: true,
      reasons: [],
    });
    expect(planCatalogRoom(room, now).features).not.toContain('projektor');
  });

  it.each([
    [{ spolecnyFond: 'ne' }, 'NOT_PUBLIC'],
    [{ spolecnyFond: null }, 'NOT_PUBLIC'],
    [{ typCiselne: 'K' }, 'RESTRICTED_TYPE'],
    [{ typCiselne: 'LO' }, 'RESTRICTED_TYPE'],
    [{ typCiselne: 'UO' }, 'RESTRICTED_TYPE'],
    [{ typCiselne: undefined }, 'RESTRICTED_TYPE'],
    [{ kapacita: null }, 'NO_CAPACITY'],
    [{ identifikatorMistnost: null }, 'NO_IDENTITY'],
    [{ provozOd: { value: '20.10.2026' } }, 'NOT_YET_VALID'],
    [{ provozDo: { value: '18.10.2026' } }, 'EXPIRED'],
  ])('does not activate an unsuitable room (%s)', (extra, reason) => {
    const planned = planCatalogRoom({ ...room, ...extra }, now);
    expect(planned.isActive).toBe(false);
    expect(planned.reasons).toContain(reason);
  });

  it('treats STAG validity as inclusive Prague dates across UTC midnight', () => {
    const lastDay = { ...room, provozDo: { value: '19.10.2026' } };
    expect(planCatalogRoom(lastDay, new Date('2026-10-19T21:59:59Z')).isActive).toBe(true);
    expect(planCatalogRoom(lastDay, new Date('2026-10-19T22:00:00Z')).isActive).toBe(false);
    expect(
      planCatalogRoom({ ...room, provozOd: { value: '20.10.2026' } }, new Date('2026-10-19T22:00:00Z'))
        .isActive,
    ).toBe(true);
  });

  it.each([
    { provozDo: { value: '31.2.2026' } },
    { provozOd: { value: '2.11.2026' }, provozDo: { value: '1.11.2026' } },
    { kapacita: 2_147_483_648 },
  ])('rejects malformed source data before DB writes', (extra) => {
    expect(() => planCatalogRoom({ ...room, ...extra }, now)).toThrow();
  });
});

describe('complete catalog snapshot', () => {
  it('uses the actual building name and keeps all rooms, including excluded ones', async () => {
    const client = reader();
    vi.mocked(client.getRooms).mockResolvedValue({
      items: [room, { ...room, cisloMistnosti: 'office', typCiselne: 'K' }],
      fetchedAt: now,
    });
    const plan = await readStagCatalog(client, ['J'], () => now);
    expect(plan.buildings[0]).toMatchObject({
      code: 'J',
      name: 'Hradecká',
      address: room.adresaBudovy,
      fetchedAt: now,
    });
    expect(plan.buildings[0].rooms).toHaveLength(2);
    expect(plan.buildings[0].rooms.find((item) => item.code === 'office')?.isActive).toBe(false);
  });

  it.each([[], ['J', 'J'], [''], ['?'], ['UNKNOWN']].map((codes) => ({ codes })))(
    'rejects invalid selection $codes',
    async ({ codes }) => {
      const client = reader();
      await expect(readStagCatalog(client, codes, () => now)).rejects.toThrow();
      expect(client.getRooms).not.toHaveBeenCalled();
    },
  );

  it('rejects duplicate room codes, wrong context and invalid coordinates', async () => {
    for (const items of [[room, room], [{ ...room, zkrBudovy: 'A' }], [{ ...room, budovaGPSX: 180 }]]) {
      const client = reader();
      vi.mocked(client.getRooms).mockResolvedValue({ items, fetchedAt: now });
      await expect(readStagCatalog(client, ['J'], () => now)).rejects.toMatchObject({
        code: 'INVALID_CATALOG',
      });
    }
  });

  it('rejects future acquisition timestamps and retains the original timestamp otherwise', async () => {
    const client = reader();
    vi.mocked(client.getRooms).mockResolvedValueOnce({
      items: [room],
      fetchedAt: new Date(now.getTime() + 1),
    });
    await expect(readStagCatalog(client, ['J'], () => now)).rejects.toMatchObject({
      code: 'INVALID_CATALOG',
    });
    vi.mocked(client.getRooms).mockResolvedValue({
      items: [room],
      fetchedAt: new Date(now.getTime() - 60_000),
    });
    expect((await readStagCatalog(client, ['J'], () => now)).buildings[0].fetchedAt.getTime()).toBe(
      now.getTime() - 60_000,
    );
  });
});
