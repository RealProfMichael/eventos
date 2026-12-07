import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type Building,
  type Room,
  type RoomQuery,
  type OccupancyQuery,
  type OccupancyResponse,
} from '@eventos/shared';
import { campusBuildingScope } from '../../common/campus-scope';
import { PrismaService } from '../../common/prisma/prisma.service';
import { readOccupancy } from './occupancy-reader';
import { coverageFor, readLiveCoverage } from './schedule-coverage-reader';
import { isRoomAvailableInCatalog, requiresRoomApproval } from './room-policy';

type RoomWithBuilding = Prisma.RoomGetPayload<{ include: { building: true } }>;

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}
  async listBuildings(): Promise<Building[]> {
    const codes = campusBuildingScope();
    return this.prisma.building.findMany({
      where: codes ? { code: { in: codes } } : undefined,
      orderBy: { code: 'asc' },
    });
  }
  async listRooms(query: RoomQuery): Promise<Room[]> {
    const search = query.q?.trim();
    const codes = campusBuildingScope();
    if (query.buildingCode && codes && !codes.includes(query.buildingCode)) return [];
    const rooms = await this.prisma.room.findMany({
      where: {
        isActive: true,
        archivedAt: null,
        buildingId: query.buildingId,
        building: query.buildingCode
          ? { code: query.buildingCode }
          : codes
            ? { code: { in: codes } }
            : undefined,
        capacity: query.minCapacity ? { gte: query.minCapacity } : undefined,
        type: query.type ? { equals: query.type, mode: 'insensitive' } : undefined,
        features: query.feature ? { has: query.feature } : undefined,
        OR: search
          ? [
              { code: { contains: search, mode: 'insensitive' } },
              { note: { contains: search, mode: 'insensitive' } },
              { type: { contains: search, mode: 'insensitive' } },
              { department: { contains: search, mode: 'insensitive' } },
              { building: { code: { contains: search, mode: 'insensitive' } } },
              { building: { name: { contains: search, mode: 'insensitive' } } },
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
        const from = new Date(query.from),
          to = new Date(query.to);
        const [occupancy, coverage] = await Promise.all([
          readOccupancy(tx, [room.id], from, to),
          readLiveCoverage(tx, [room]),
        ]);
        return {
          items: occupancy.get(room.id)!,
          coverage: coverageFor(room, coverage.get(room.id), from, to),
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
    requiresApproval: requiresRoomApproval(r),
    isActive: isRoomAvailableInCatalog(r),
    source: r.source,
  };
}
