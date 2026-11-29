import type { Prisma } from '@prisma/client';
import {
  alternateReservationTimes,
  rankAvailability,
  type Reservation,
  type ReservationAlternative,
} from '@eventos/shared';
import { searchRooms } from '../availability/availability.engine';
import { toRoomDto } from '../catalog/catalog.service';
import { readOccupancy } from '../catalog/occupancy-reader';
import { coverageFor, readLiveCoverage } from '../catalog/schedule-coverage-reader';

export async function readReservationAlternatives(
  tx: Prisma.TransactionClient,
  reservation: Reservation,
  minCapacity: number,
): Promise<ReservationAlternative[]> {
  const { id, roomId, startsAt, endsAt } = reservation;
  const now = Date.now();
  const sameTime =
    Date.parse(startsAt) > now
      ? await searchRooms(tx, { minCapacity, windowStart: startsAt, windowEnd: endsAt, limit: 5 }, roomId)
      : { items: [] };
  const alternatives: ReservationAlternative[] = sameTime.items.map(({ room, reasons }) => ({
    room,
    startsAt,
    endsAt,
    reasons: ['Jiná místnost ve stejném čase.', ...reasons],
  }));

  const windows = alternateReservationTimes(reservation, now);
  const room = await tx.room.findUnique({ where: { id: roomId }, include: { building: true } });
  if (!room?.isActive || !windows.length || room.capacity < minCapacity) return alternatives;
  const [occupancy, coverage] = await Promise.all([
    readOccupancy(
      tx,
      [roomId],
      new Date(windows[0].startsAt),
      new Date(windows[windows.length - 1].endsAt),
      id,
    ),
    readLiveCoverage(tx, [room]),
  ]);
  const dto = toRoomDto(room);
  for (const window of windows) {
    const from = new Date(window.startsAt);
    const to = new Date(window.endsAt);
    const result = rankAvailability(
      dto,
      coverageFor(room, coverage.get(room.id), from, to),
      occupancy.get(roomId)!,
      {
        minCapacity,
        windowStart: window.startsAt,
        windowEnd: window.endsAt,
        limit: 1,
      },
    );
    if (result)
      alternatives.push({
        room: dto,
        ...window,
        reasons: ['Stejná místnost v jiný den.', ...result.reasons],
      });
  }
  return alternatives;
}
