import type { Prisma } from '@prisma/client';
import type { OccupancyItem } from '@eventos/shared';

/** One batch per source, not three database requests per candidate room. Call inside a snapshot. */
export async function readOccupancy(
  tx: Prisma.TransactionClient,
  roomIds: string[],
  from: Date,
  to: Date,
  ignoreReservationId?: string,
): Promise<Map<string, OccupancyItem[]>> {
  const grouped = new Map(roomIds.map((id) => [id, [] as OccupancyItem[]]));
  if (!roomIds.length) return grouped;
  const where = { roomId: { in: roomIds }, startsAt: { lt: to }, endsAt: { gt: from } };
  const [schedule, reservations, blocks] = await Promise.all([
    tx.scheduleOccurrence.findMany({ where, include: { slot: { select: { title: true } } } }),
    tx.reservation.findMany({
      where: {
        ...where,
        status: { in: ['PENDING', 'CONFIRMED'] },
        ...(ignoreReservationId ? { id: { not: ignoreReservationId } } : {}),
      },
      include: { event: { select: { title: true, status: true, visibility: true } } },
    }),
    tx.roomBlock.findMany({ where }),
  ]);
  const add = (
    item: { id: string; roomId: string; startsAt: Date; endsAt: Date },
    kind: OccupancyItem['kind'],
    title: string,
    reservationStatus?: OccupancyItem['reservationStatus'],
  ) =>
    grouped.get(item.roomId)!.push({
      kind,
      title,
      startsAt: item.startsAt.toISOString(),
      endsAt: item.endsAt.toISOString(),
      refId: item.id,
      ...(reservationStatus ? { reservationStatus } : {}),
    });
  for (const item of schedule) add(item, 'SCHEDULE', item.slot.title);
  for (const item of reservations)
    add(
      item,
      'RESERVATION',
      item.event.status === 'PUBLISHED' && item.event.visibility === 'PUBLIC'
        ? item.event.title
        : 'Rezervováno',
      item.status === 'PENDING' ? 'PENDING' : 'CONFIRMED',
    );
  for (const item of blocks) add(item, 'BLOCK', item.reason);
  for (const items of grouped.values())
    items.sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.endsAt.localeCompare(b.endsAt) ||
        a.kind.localeCompare(b.kind) ||
        a.refId.localeCompare(b.refId),
    );
  return grouped;
}
