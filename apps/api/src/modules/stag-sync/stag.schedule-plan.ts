import type { Prisma } from '@prisma/client';
import { parseStagDate, parseStagDay, type StagScheduleAction } from './stag.mapper';
import { materializeSchedule, scheduleSourceKey } from './stag.schedule';
import { StagScheduleSchema } from './stag.schemas';

/** Shared by offline fixtures and LIVE. Validate the entire source before any write. */
export function planRoomSchedule(
  rows: StagScheduleAction[],
  location: { buildingCode: string; roomCode: string },
  from: Date,
  to: Date,
) {
  const parsed = StagScheduleSchema.parse({ rozvrhovaAkce: rows }).rozvrhovaAkce;
  const keys = new Set<string>();
  return parsed.map((raw) => {
    if (raw.budova !== location.buildingCode || raw.mistnost !== location.roomCode)
      throw new Error('Neočekávaná místnost rozvrhu');
    const sourceKey = scheduleSourceKey(raw);
    if (keys.has(sourceKey)) throw new Error('Duplicitní položka rozvrhu');
    keys.add(sourceKey);
    const occurrences = materializeSchedule(raw, from, to);
    const dateFrom = parseStagDate(raw.datumOd?.value ?? raw.datum?.value);
    const dateTo = parseStagDate(raw.datumDo?.value ?? raw.datum?.value);
    if (!dateFrom || !dateTo || dateFrom > dateTo || !raw.hodinaSkutOd || !raw.hodinaSkutDo)
      throw new Error('Neplatný podklad rozvrhu');
    return {
      sourceKey,
      occurrences,
      data: {
        stagId: raw.roakIdno,
        referencedId: raw.referencedIdno,
        sourceKind: raw.druhAkce,
        title: raw.nazev,
        subjectCode: raw.predmet,
        kind: raw.typAkce,
        teacher: raw.vsichniUciteleJmenaTituly,
        dayOfWeek: parseStagDay(raw.denZkr),
        startTime: raw.hodinaSkutOd.value,
        endTime: raw.hodinaSkutDo.value,
        parity:
          raw.tydenZkr === 'S'
            ? ('EVEN' as const)
            : raw.tydenZkr === 'L'
              ? ('ODD' as const)
              : ('EVERY' as const),
        dateFrom,
        dateTo,
        semester: raw.semestr,
        year: raw.rok,
        raw: raw as unknown as Prisma.InputJsonValue,
      },
    };
  });
}

/** Caller holds room:<id> in this transaction. Replace, never union two partially covered periods. */
export async function replaceRoomSchedule(
  tx: Prisma.TransactionClient,
  roomId: string,
  plan: ReturnType<typeof planRoomSchedule>,
  coverage: { from: Date; to: Date; fetchedAt: Date; source: 'LIVE' | 'FIXTURE' },
) {
  const keys = plan.map((item) => item.sourceKey);
  if (await tx.scheduleSlot.count({ where: { sourceKey: { in: keys }, roomId: { not: roomId } } }))
    throw new Error('Kolize identity rozvrhu jiné místnosti');
  let count = 0;
  for (const { sourceKey, data, occurrences } of plan) {
    const row = { ...data, roomId, syncedAt: coverage.fetchedAt };
    const slot = await tx.scheduleSlot.upsert({
      where: { sourceKey },
      create: { ...row, sourceKey },
      update: row,
    });
    await tx.scheduleOccurrence.deleteMany({ where: { slotId: slot.id } });
    if (occurrences.length)
      await tx.scheduleOccurrence.createMany({
        data: occurrences.map((item) => ({ ...item, slotId: slot.id, roomId })),
      });
    count += occurrences.length;
  }
  await tx.scheduleSlot.deleteMany({ where: { roomId, sourceKey: { notIn: keys } } });
  await tx.room.update({
    where: { id: roomId },
    data: {
      scheduleCoveredFrom: coverage.from,
      scheduleCoveredTo: coverage.to,
      scheduleSyncedAt: coverage.fetchedAt,
      scheduleSource: coverage.source,
    },
  });
  return count;
}
