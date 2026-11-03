import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { lockResources } from '../../common/prisma/resource-locks';
import { planRoomSchedule, replaceRoomSchedule } from './stag.schedule-plan';
import { StagScheduleSchema } from './stag.schemas';

/** Offline and LIVE share recurrence validation and atomic per-room replacement. Do not seed during planning. */
export async function importScheduleFixtures(prisma: PrismaClient, directory: string) {
  const from = new Date('2026-09-01T00:00:00Z');
  const to = new Date('2027-02-01T00:00:00Z');
  let count = 0;
  for (const filename of readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .sort()) {
    const rows = StagScheduleSchema.parse(
      JSON.parse(readFileSync(resolve(directory, filename), 'utf8')),
    ).rozvrhovaAkce;
    if (!rows.length) throw new Error(`Prázdný fixture ${filename} nemá identifikaci místnosti`);
    const location = { buildingCode: rows[0].budova, roomCode: rows[0].mistnost };
    const room = await prisma.room.findFirstOrThrow({
      where: { code: location.roomCode, building: { code: location.buildingCode } },
    });
    const plan = planRoomSchedule(rows, location, from, to);
    count += await prisma.$transaction(
      async (tx) => {
        await lockResources(tx, [`room:${room.id}`]);
        return replaceRoomSchedule(tx, room.id, plan, { from, to, fetchedAt: new Date(), source: 'FIXTURE' });
      },
      { timeout: 60_000 },
    );
  }
  return count;
}
