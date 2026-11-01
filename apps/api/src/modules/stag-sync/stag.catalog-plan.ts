import { z } from 'zod';
import { pragueDateTime } from '@eventos/shared';
import { mapStagRoom, parseStagDate, type MappedRoom } from './stag.mapper';
import type { StagClient, StagSnapshot } from './stag.client';
import type { StagRoom } from './stag.schemas';

export const CatalogBuildingCodesSchema = z
  .array(z.string().trim().min(1).max(64))
  .min(1)
  .max(32)
  .refine((codes) => new Set(codes).size === codes.length, 'Budovy nesmějí být uvedené vícekrát.');

export type CatalogInactiveReason =
  'NOT_PUBLIC' | 'RESTRICTED_TYPE' | 'NO_CAPACITY' | 'NO_IDENTITY' | 'NOT_YET_VALID' | 'EXPIRED';
export type CatalogRoomPlan = MappedRoom & {
  isActive: boolean;
  reasons: CatalogInactiveReason[];
  validFrom: Date | null;
  validTo: Date | null;
};
export interface CatalogBuildingPlan {
  code: string;
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  fetchedAt: Date;
  rooms: CatalogRoomPlan[];
}
export interface StagCatalogPlan {
  buildings: CatalogBuildingPlan[];
}
export type StagCatalogReader = Pick<StagClient, 'getBuildings' | 'getRooms'>;

export class StagCatalogError extends Error {
  constructor(
    public readonly code: 'INVALID_CATALOG' | 'LOCAL_COLLISION' | 'STALE_SNAPSHOT' | 'IDENTITY_IN_USE',
  ) {
    super(`STAG katalog: ${code}`);
    this.name = 'StagCatalogError';
  }
}

function validSnapshot<T>(snapshot: StagSnapshot<T>, now: Date) {
  if (
    !(snapshot.fetchedAt instanceof Date) ||
    !Number.isFinite(snapshot.fetchedAt.getTime()) ||
    snapshot.fetchedAt > now
  )
    throw new StagCatalogError('INVALID_CATALOG');
}

/** Conservative EventOS policy, not an assertion of university booking permission. */
export function planCatalogRoom(raw: StagRoom, today: Date): CatalogRoomPlan {
  const typeCode = z.string().nullable().optional().parse(raw.typCiselne)?.trim();
  const room = mapStagRoom(raw);
  if (room.capacity > 2_147_483_647) throw new StagCatalogError('INVALID_CATALOG');
  const reasons: CatalogInactiveReason[] = [];
  if (raw.spolecnyFond?.trim().toLowerCase() !== 'ano') reasons.push('NOT_PUBLIC');
  if (!['U', 'L'].includes(typeCode ?? '')) reasons.push('RESTRICTED_TYPE');
  if (room.capacity <= 0) reasons.push('NO_CAPACITY');
  if (!room.stagId) reasons.push('NO_IDENTITY');
  const from = raw.provozOd ? parseStagDate(raw.provozOd.value) : null;
  const to = raw.provozDo ? parseStagDate(raw.provozDo.value) : null;
  if ((raw.provozOd && !from) || (raw.provozDo && !to) || (from && to && from > to))
    throw new StagCatalogError('INVALID_CATALOG');
  // STAG validity dates are inclusive calendar dates in Prague, not UTC instants.
  const date = new Date(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(today) + 'T00:00:00Z',
  );
  if (from && from > date) reasons.push('NOT_YET_VALID');
  if (to && to < date) reasons.push('EXPIRED');
  return {
    ...room,
    isActive: reasons.length === 0,
    reasons,
    validFrom: from ? pragueDateTime(from, '00:00') : null,
    validTo: to ? pragueDateTime(new Date(to.getTime() + 86_400_000), '00:00') : null,
  };
}

/** Finish every HTTP read and validate the complete selected snapshot before opening a DB transaction. */
export async function readStagCatalog(
  client: StagCatalogReader,
  input: string[],
  now = () => new Date(),
): Promise<StagCatalogPlan> {
  const codes = CatalogBuildingCodesSchema.parse(input).sort();
  const dictionary = await client.getBuildings();
  const names = new Map<string, string>();
  for (const building of dictionary.items) {
    if (names.has(building.key)) throw new StagCatalogError('INVALID_CATALOG');
    names.set(building.key, building.nazev.trim() || `Budova ${building.key}`);
  }
  if (codes.some((code) => code === '?' || !names.has(code))) throw new StagCatalogError('INVALID_CATALOG');
  const snapshots = await Promise.all(codes.map((code) => client.getRooms(code)));
  const today = now();
  validSnapshot(dictionary, today);
  const buildings = snapshots.map((snapshot, index) => {
    validSnapshot(snapshot, today);
    const code = codes[index];
    const seen = new Set<string>();
    const rows = [...snapshot.items].sort((a, b) => a.cisloMistnosti.localeCompare(b.cisloMistnosti));
    for (const room of rows) {
      if (room.zkrBudovy !== code || seen.has(room.cisloMistnosti))
        throw new StagCatalogError('INVALID_CATALOG');
      seen.add(room.cisloMistnosti);
      if (
        (room.budovaGPSX !== null && Math.abs(room.budovaGPSX) > 90) ||
        (room.budovaGPSY !== null && Math.abs(room.budovaGPSY) > 180)
      )
        throw new StagCatalogError('INVALID_CATALOG');
    }
    const address = rows.find((row) => row.adresaBudovy?.trim())?.adresaBudovy?.trim();
    const gps = rows.find((row) => row.budovaGPSX !== null && row.budovaGPSY !== null);
    return {
      code,
      name: names.get(code)!,
      address,
      lat: gps?.budovaGPSX ?? undefined,
      lng: gps?.budovaGPSY ?? undefined,
      fetchedAt: snapshot.fetchedAt,
      rooms: rows.map((row) => planCatalogRoom(row, today)),
    };
  });
  return { buildings };
}
