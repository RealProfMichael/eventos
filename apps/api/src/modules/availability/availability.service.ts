import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AvailabilitySearch, ConflictCheck } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { checkRoomConflicts, findReservationAlternatives, searchRooms } from './availability.engine';

/**
 * JÁDRO SYSTÉMU – dostupnost místností a konflikty.
 * Pomocné čisté funkce intervalsOverlap / freeGaps jsou v @eventos/shared (otestované).
 *
 * Tuto službu používají moduly reservations a ai/mcp – drž její veřejné API stabilní.
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}
  search(input: AvailabilitySearch) {
    return this.prisma.$transaction((tx) => searchRooms(tx, input), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
  check(input: ConflictCheck, actor: AuthUser, tx?: Prisma.TransactionClient) {
    return tx
      ? checkRoomConflicts(tx, input, actor)
      : this.prisma.$transaction((snapshot) => checkRoomConflicts(snapshot, input, actor), {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        });
  }
  /** Náhradní místnosti/časy pro rezervaci; oprávnění a stav ověřuje volající služba. */
  alternatives(
    reservation: { id: string; roomId: string; startsAt: Date; endsAt: Date },
    minCapacity: number,
  ) {
    return this.prisma.$transaction((tx) => findReservationAlternatives(tx, reservation, minCapacity), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
}
