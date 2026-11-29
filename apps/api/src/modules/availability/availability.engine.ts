import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  compareAvailability,
  evaluateConflicts,
  rankAvailability,
  scheduleCoverage,
  type AvailabilityResponse,
  type AvailabilitySearch,
  type ConflictCheck,
  type ConflictCheckResult,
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
  return evaluateRoomConflicts(tx, input);
}

/** For internal writes that have already authorized and locked the exact reservation they exclude. */
export async function evaluateRoomConflicts(tx: Prisma.TransactionClient, input: ConflictCheck) {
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
  excludeRoomId?: string,
): Promise<AvailabilityResponse> {
  const rooms = await tx.room.findMany({
    where: {
      isActive: true,
      ...(excludeRoomId ? { id: { not: excludeRoomId } } : {}),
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
