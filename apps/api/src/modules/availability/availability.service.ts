import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AvailabilitySearch, ConflictCheck } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { campusBuildingScope } from '../../common/campus-scope';
import { PrismaService } from '../../common/prisma/prisma.service';
import { checkRoomConflicts, searchRooms } from './availability.engine';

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
    const campus = campusBuildingScope();
    const requested = input.buildingCodes?.length ? input.buildingCodes : campus;
    const buildingCodes = campus ? requested?.filter((code) => campus.includes(code)) : requested;
    if (campus && !buildingCodes?.length)
      return Promise.resolve({
        items: [],
        summary: { matchingRooms: 0, verifiedRooms: 0, unverifiedRooms: 0, availableRooms: 0 },
      });
    return this.prisma.$transaction((tx) => searchRooms(tx, { ...input, buildingCodes }), {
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
}
