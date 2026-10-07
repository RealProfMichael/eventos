import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PrismaClient, Prisma } from '@prisma/client';
import { parseStagDate, parseStagDay, type StagScheduleAction } from './stag.mapper';
import { materializeSchedule, scheduleSourceKey } from './stag.schedule';

/** Development snapshot. Live sync must use the same per-room atomic replacement. */
export async function importScheduleFixtures(prisma: PrismaClient, directory: string) {
  const from = new Date('2026-09-01T00:00:00Z');
  const to = new Date('2027-02-01T00:00:00Z');
  let count = 0;
  for (const filename of readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .sort()) {
    const rows = JSON.parse(readFileSync(resolve(directory, filename), 'utf8'))
      .rozvrhovaAkce as StagScheduleAction[];
    if (!rows?.length) throw new Error(`Prázdný fixture ${filename} nemá identifikaci místnosti`);
    const room = await prisma.room.findFirstOrThrow({
      where: { code: rows[0].mistnost, building: { code: rows[0].budova } },
    });
    const mapped = rows.map((raw) => ({
      raw,
      occurrences: materializeSchedule(raw, from, to),
      sourceKey: scheduleSourceKey(raw),
    }));
    await prisma.$transaction(
      async (tx) => {
        for (const { raw, occurrences, sourceKey } of mapped) {
          const data = {
            roomId: room.id,
            stagId: raw.roakIdno,
            referencedId: raw.referencedIdno,
            sourceKind: raw.druhAkce,
            title: raw.nazev,
            subjectCode: raw.predmet,
            kind: raw.typAkce,
            teacher: raw.vsichniUciteleJmenaTituly,
            dayOfWeek: parseStagDay(raw.denZkr),
            startTime: raw.hodinaSkutOd!.value,
            endTime: raw.hodinaSkutDo!.value,
            parity:
              raw.tydenZkr === 'S'
                ? ('EVEN' as const)
                : raw.tydenZkr === 'L'
                  ? ('ODD' as const)
                  : ('EVERY' as const),
            dateFrom: parseStagDate(raw.datumOd?.value)!,
            dateTo: parseStagDate(raw.datumDo?.value)!,
            semester: raw.semestr,
            year: raw.rok,
            raw: raw as unknown as Prisma.InputJsonValue,
            syncedAt: new Date(),
          };
          const slot = await tx.scheduleSlot.upsert({
            where: { sourceKey },
            create: { ...data, sourceKey },
            update: data,
          });
          await tx.scheduleOccurrence.deleteMany({ where: { slotId: slot.id } });
          if (occurrences.length)
            await tx.scheduleOccurrence.createMany({
              data: occurrences.map((item) => ({ ...item, slotId: slot.id, roomId: room.id })),
            });
          count += occurrences.length;
        }
        await tx.scheduleSlot.deleteMany({
          where: { roomId: room.id, sourceKey: { notIn: mapped.map((item) => item.sourceKey) } },
        });
        await tx.room.update({
          where: { id: room.id },
          data: {
            scheduleCoveredFrom: from,
            scheduleCoveredTo: to,
            scheduleSyncedAt: new Date(),
            scheduleSource: 'FIXTURE',
          },
        });
      },
      { timeout: 60_000 },
    );
  }
  return count;
}
