import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Building, Room, RoomQuery, OccupancyQuery, OccupancyResponse } from '@eventos/shared';
import { PrismaService } from '../../common/prisma/prisma.service';

type RoomWithBuilding = Prisma.RoomGetPayload<{ include: { building: true } }>;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async listBuildings(): Promise<Building[]> {
    return this.prisma.building.findMany({ orderBy: { code: 'asc' } });
  }

  async listRooms(query: RoomQuery): Promise<Room[]> {
    const rooms = await this.prisma.room.findMany({
      where: {
        isActive: true,
        buildingId: query.buildingId,
        building: query.buildingCode ? { code: query.buildingCode } : undefined,
        capacity: query.minCapacity ? { gte: query.minCapacity } : undefined,
        type: query.type ? { equals: query.type, mode: 'insensitive' } : undefined,
        features: query.feature ? { has: query.feature } : undefined,
        OR: query.q
          ? [
              { code: { contains: query.q, mode: 'insensitive' } },
              { note: { contains: query.q, mode: 'insensitive' } },
            ]
          : undefined,
      },
      include: { building: true },
      orderBy: [{ capacity: 'asc' }, { code: 'asc' }],
    });
    return rooms.map(toRoomDto);
  }

  async getRoom(id: string): Promise<Room> {
    const room = await this.prisma.room.findUnique({ where: { id }, include: { building: true } });
    if (!room) throw new NotFoundException('Místnost nenalezena');
    return toRoomDto(room);
  }

  async getOccupancy(roomId: string, query: OccupancyQuery): Promise<OccupancyResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        const room = await tx.room.findUnique({ where: { id: roomId } });
        if (!room) throw new NotFoundException('Místnost nenalezena');
        const from = new Date(query.from);
        const to = new Date(query.to);
        const overlap = { roomId, startsAt: { lt: to }, endsAt: { gt: from } };
        const [schedule, reservations, blocks] = await Promise.all([
          tx.scheduleOccurrence.findMany({ where: overlap, include: { slot: true } }),
          tx.reservation.findMany({
            where: { ...overlap, status: { in: ['PENDING', 'CONFIRMED'] } },
            include: { event: true },
          }),
          tx.roomBlock.findMany({ where: overlap }),
        ]);
        const fresh =
          room.scheduleSource === 'FIXTURE' ||
          (!!room.scheduleSyncedAt && Date.now() - room.scheduleSyncedAt.getTime() <= 86_400_000);
        return {
          coverage: {
            verified:
              !!room.scheduleCoveredFrom &&
              !!room.scheduleCoveredTo &&
              room.scheduleCoveredFrom <= from &&
              room.scheduleCoveredTo >= to &&
              fresh,
            coveredFrom: room.scheduleCoveredFrom?.toISOString() ?? null,
            coveredTo: room.scheduleCoveredTo?.toISOString() ?? null,
            syncedAt: room.scheduleSyncedAt?.toISOString() ?? null,
            source:
              room.scheduleSource === 'LIVE' || room.scheduleSource === 'FIXTURE'
                ? room.scheduleSource
                : null,
          },
          items: [
            ...schedule.map((item) => ({
              kind: 'SCHEDULE' as const,
              title: item.slot.title,
              startsAt: item.startsAt.toISOString(),
              endsAt: item.endsAt.toISOString(),
              refId: item.id,
            })),
            ...reservations.map((item) => ({
              kind: 'RESERVATION' as const,
              // Occupancy is visible to all members; foreign drafts/internal titles are private.
              title:
                item.event.status === 'PUBLISHED' && item.event.visibility === 'PUBLIC'
                  ? item.event.title
                  : 'Rezervováno',
              startsAt: item.startsAt.toISOString(),
              endsAt: item.endsAt.toISOString(),
              refId: item.id,
            })),
            ...blocks.map((item) => ({
              kind: 'BLOCK' as const,
              title: item.reason,
              startsAt: item.startsAt.toISOString(),
              endsAt: item.endsAt.toISOString(),
              refId: item.id,
            })),
          ].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}

export function toRoomDto(r: RoomWithBuilding): Room {
  return {
    id: r.id,
    buildingId: r.buildingId,
    buildingCode: r.building.code,
    code: r.code,
    type: r.type,
    capacity: r.capacity,
    floor: r.floor,
    department: r.department,
    note: r.note,
    features: r.features,
    requiresApproval: r.requiresApproval,
    isActive: r.isActive,
    source: r.source,
  };
}
