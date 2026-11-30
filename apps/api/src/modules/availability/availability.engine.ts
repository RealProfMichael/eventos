import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ALTERNATIVE_LIMITS,
  compareAvailability,
  evaluateConflicts,
  rankAvailability,
  sameRoomSearchWindow,
  sameRoomSlots,
  scheduleCoverage,
  type AvailabilityResponse,
  type AvailabilitySearch,
  type ConflictCheck,
  type ConflictCheckResult,
  type ReservationAlternative,
} from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canManageEvent } from '../../common/auth/policies';
import { toRoomDto } from '../catalog/catalog.service';
import { readOccupancy } from '../catalog/occupancy-reader';

/** Transaction-aware entry point: reservation writes can reuse checks under their own locks. */
export async function checkRoomConflicts(
  tx: Prisma.TransactionClient,
  input: ConflictCheck,
  actor: AuthUser,
): Promise<ConflictCheckResult> {
  if (input.ignoreReservationId) {
    const reservation = await tx.reservation.findUnique({
      where: { id: input.ignoreReservationId },
      select: { event: { select: { organizerId: true } } },
    });
    // An arbitrary id must never let a caller hide somebody else's active reservation.
    if (!reservation || !canManageEvent(actor, reservation.event.organizerId))
      throw new NotFoundException('Rezervace pro změnu nenalezena.');
  }
  const room = await tx.room.findUnique({ where: { id: input.roomId }, include: { building: true } });
  if (!room) throw new NotFoundException('Místnost nenalezena.');
  const from = new Date(input.startsAt),
    to = new Date(input.endsAt);
  const occupancy = await readOccupancy(tx, [room.id], from, to, input.ignoreReservationId);
  return evaluateConflicts(toRoomDto(room), scheduleCoverage(room, from, to), occupancy.get(room.id)!, input);
}
export async function searchRooms(
  tx: Prisma.TransactionClient,
  input: AvailabilitySearch,
): Promise<AvailabilityResponse> {
  const rooms = await tx.room.findMany({
    where: {
      isActive: true,
      capacity: { gte: input.minCapacity },
      ...(input.buildingCodes?.length ? { building: { code: { in: input.buildingCodes } } } : {}),
      ...(input.features?.length ? { features: { hasEvery: input.features } } : {}),
      ...(input.roomType ? { type: { equals: input.roomType, mode: 'insensitive' } } : {}),
    },
    include: { building: true },
    orderBy: [{ capacity: 'asc' }, { code: 'asc' }, { id: 'asc' }],
  });
  const from = new Date(input.windowStart),
    to = new Date(input.windowEnd),
    now = new Date();
  const occupancy = await readOccupancy(
    tx,
    rooms.map((room) => room.id),
    from,
    to,
  );
  const items = [];
  let verifiedRooms = 0;
  for (const room of rooms) {
    const coverage = scheduleCoverage(room, from, to, now);
    if (coverage.verified) verifiedRooms++;
    const result = rankAvailability(toRoomDto(room), coverage, occupancy.get(room.id)!, input);
    if (result) items.push(result);
  }
  items.sort(compareAvailability);
  return {
    items: items.slice(0, input.limit),
    summary: {
      matchingRooms: rooms.length,
      verifiedRooms,
      unverifiedRooms: rooms.length - verifiedRooms,
      availableRooms: items.length,
    },
  };
}

/**
 * B-21: náhrady pro existující rezervaci ve stejném snapshotu jako ostatní čtení dostupnosti.
 * 1) jiná místnost ve stejném čase (stejná pravidla jako vyhledávání), 2) stejná místnost v jiném čase.
 * Vlastní rezervace se při hledání v původní místnosti nepočítá jako obsazenost.
 */
export async function findReservationAlternatives(
  tx: Prisma.TransactionClient,
  reservation: { id: string; roomId: string; startsAt: Date; endsAt: Date },
  minCapacity: number,
  now = new Date(),
): Promise<ReservationAlternative[]> {
  const original = { startsAt: reservation.startsAt.toISOString(), endsAt: reservation.endsAt.toISOString() };
  const sameTime = await searchRooms(tx, {
    minCapacity,
    windowStart: original.startsAt,
    windowEnd: original.endsAt,
    limit: ALTERNATIVE_LIMITS.otherRooms + 1,
  });
  const otherRooms = sameTime.items
    .filter((item) => item.room.id !== reservation.roomId)
    .slice(0, ALTERNATIVE_LIMITS.otherRooms)
    .map((item) => ({
      room: item.room,
      ...original,
      reasons: ['Jiná místnost ve stejném čase.', ...item.reasons],
    }));

  const room = await tx.room.findUnique({ where: { id: reservation.roomId }, include: { building: true } });
  if (!room || !room.isActive) return otherRooms;
  const full = sameRoomSearchWindow(original, now);
  if (!full) return otherRooms;
  const window = sameRoomSearchWindow(
    original,
    now,
    scheduleCoverage(room, new Date(full.windowStart), new Date(full.windowEnd), now),
  );
  if (!window) return otherRooms;
  const from = new Date(window.windowStart),
    to = new Date(window.windowEnd);
  const occupancy = await readOccupancy(tx, [room.id], from, to, reservation.id);
  const durationMinutes = (reservation.endsAt.getTime() - reservation.startsAt.getTime()) / 60_000;
  const ranked = rankAvailability(
    toRoomDto(room),
    scheduleCoverage(room, from, to, now),
    occupancy.get(room.id)!,
    { minCapacity, ...window, durationMinutes, limit: 1 },
  );
  const sameRoom = ranked
    ? sameRoomSlots(ranked.freeSlots, original).map((slot) => ({
        room: ranked.room,
        ...slot,
        reasons: ['Stejná místnost v jiném čase.', ...ranked.reasons],
      }))
    : [];
  return [...otherRooms, ...sameRoom];
}
