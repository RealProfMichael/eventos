import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Building, Room, RoomQuery } from '@eventos/shared';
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

  // TODO(WP-B-04): getOccupancy(roomId, from, to) – STAG výskyty + rezervace + blokace => OccupancyItem[]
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
