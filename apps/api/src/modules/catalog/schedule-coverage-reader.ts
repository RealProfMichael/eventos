import type { Prisma, RoomScheduleCoverage } from '@prisma/client';
import { scheduleCoverage, type ScheduleMetadata } from '@eventos/shared';

type TrackedRoom = ScheduleMetadata & { id: string };

export async function readLiveCoverage(tx: Prisma.TransactionClient, rooms: TrackedRoom[]) {
  const roomIds = rooms.filter((room) => room.scheduleSource === 'LIVE').map((room) => room.id);
  const byRoom = new Map<string, RoomScheduleCoverage[]>();
  if (!roomIds.length) return byRoom;
  const rows = await tx.roomScheduleCoverage.findMany({
    where: { roomId: { in: roomIds } },
    orderBy: [{ coveredFrom: 'asc' }, { coveredTo: 'desc' }, { fetchedAt: 'desc' }],
  });
  for (const row of rows) {
    const entries = byRoom.get(row.roomId) ?? [];
    entries.push(row);
    byRoom.set(row.roomId, entries);
  }
  return byRoom;
}

export function coverageFor(
  room: TrackedRoom,
  ranges: RoomScheduleCoverage[] | undefined,
  from: Date,
  to: Date,
  now = new Date(),
) {
  if (room.scheduleSource !== 'LIVE' || !ranges?.length) return scheduleCoverage(room, from, to, now);
  // Reach the requested end through fresh, adjacent or overlapping ranges. A gap is unknown.
  let end = from;
  let oldest = now;
  let first: Date | undefined;
  for (const range of ranges) {
    if (range.fetchedAt > now || now.getTime() - range.fetchedAt.getTime() > 86_400_000) continue;
    if (range.coveredFrom > end) break;
    if (range.coveredTo <= end) continue;
    first ??= range.coveredFrom;
    end = range.coveredTo;
    if (range.fetchedAt < oldest) oldest = range.fetchedAt;
    if (end >= to)
      return scheduleCoverage(
        { ...room, scheduleCoveredFrom: first, scheduleCoveredTo: end, scheduleSyncedAt: oldest },
        from,
        to,
        now,
      );
  }
  return { ...scheduleCoverage(room, from, to, now), verified: false };
}
