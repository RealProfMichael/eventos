import { Prisma, type PrismaClient } from '@prisma/client';
import { lockResources } from '../../common/prisma/resource-locks';
import { readStagCatalog, StagCatalogError, type StagCatalogReader } from './stag.catalog-plan';
import { lockSyncRun } from './stag.sync-lease';

const unverified = {
  scheduleCoveredFrom: null,
  scheduleCoveredTo: null,
  scheduleSyncedAt: null,
  scheduleSource: null,
};

export interface StagCatalogReport {
  buildings: number;
  rooms: number;
  activeRooms: number;
  inactiveRooms: number;
  missingRooms: number;
  ambiguousRooms: number;
}

/** Catalog only: existing room IDs, reservations, blocks and schedules remain intact. */
export class StagCatalogImporter {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly client: StagCatalogReader,
  ) {}

  async sync(buildingCodes: string[], runId?: string): Promise<StagCatalogReport> {
    const plan = await readStagCatalog(this.client, buildingCodes);
    return this.prisma.$transaction(
      async (tx) => {
        await lockSyncRun(tx, runId);
        // Serialize identity changes first. Reservation/schedule writers share room:<id> locks.
        await lockResources(tx, ['catalog:stag']);
        const ids = await tx.room.findMany({ where: { source: 'STAG' }, select: { id: true } });
        await lockResources(
          tx,
          ids.map((room) => `room:${room.id}`),
        );
        // Read again after acquiring locks; do not decide against a pre-lock snapshot.
        const checkedAt = new Date();
        const existingBuildings = await tx.building.findMany({
          include: {
            rooms: {
              include: {
                _count: {
                  select: {
                    reservations: {
                      where: { status: { in: ['PENDING', 'CONFIRMED'] }, endsAt: { gt: checkedAt } },
                    },
                    blocks: { where: { endsAt: { gt: checkedAt } } },
                  },
                },
              },
            },
          },
        });
        for (const building of plan.buildings) {
          const previous = existingBuildings.find((item) => item.code === building.code);
          if (
            previous?.source === 'LOCAL' ||
            previous?.rooms.some(
              (room) => room.source === 'LOCAL' && building.rooms.some((item) => item.code === room.code),
            )
          ) {
            throw new StagCatalogError('LOCAL_COLLISION');
          }
          if (
            (previous?.catalogSyncedAt && previous.catalogSyncedAt > building.fetchedAt) ||
            previous?.rooms.some(
              (room) => room.source === 'STAG' && room.lastSyncedAt && room.lastSyncedAt > building.fetchedAt,
            )
          )
            throw new StagCatalogError('STALE_SNAPSHOT');
          for (const incoming of building.rooms) {
            const old = previous?.rooms.find((room) => room.code === incoming.code);
            if (old && old.stagId !== incoming.stagId && (old._count.reservations || old._count.blocks))
              throw new StagCatalogError('IDENTITY_IN_USE');
          }
        }

        let missingRooms = 0;
        const importedIds: string[] = [];
        const affectedIds = new Set<string>();
        const invalidatedCoverage = new Set<string>();
        for (const building of plan.buildings) {
          const { rooms, fetchedAt, ...metadata } = building;
          const saved = await tx.building.upsert({
            where: { code: building.code },
            create: { ...metadata, source: 'STAG', catalogSyncedAt: fetchedAt },
            update: { ...metadata, catalogSyncedAt: fetchedAt },
          });
          const oldRooms = existingBuildings.find((item) => item.id === saved.id)?.rooms ?? [];
          const currentCodes = rooms.map((room) => room.code);
          for (const old of oldRooms) {
            if (old.source === 'STAG' && !currentCodes.includes(old.code)) {
              affectedIds.add(old.id);
              invalidatedCoverage.add(old.id);
            }
          }
          // Keep the physical identity of removed aliases: their existing reservations/blocks
          // must still prevent a different code for the same space from appearing independent.
          const removed = await tx.room.updateMany({
            where: {
              buildingId: saved.id,
              source: 'STAG',
              code: { notIn: currentCodes },
            },
            data: { isActive: false, lastSyncedAt: fetchedAt, ...unverified },
          });
          missingRooms += removed.count;
          for (const room of rooms) {
            const { reasons: _reasons, ...data } = room;
            const old = oldRooms.find((item) => item.code === room.code);
            const invalidate = !room.isActive || (old && old.stagId !== room.stagId);
            const row = await tx.room.upsert({
              where: { buildingId_code: { buildingId: saved.id, code: room.code } },
              create: { ...data, buildingId: saved.id, source: 'STAG', lastSyncedAt: fetchedAt },
              update: { ...data, lastSyncedAt: fetchedAt, ...(invalidate ? unverified : {}) },
            });
            importedIds.push(row.id);
            affectedIds.add(row.id);
            if (invalidate) invalidatedCoverage.add(row.id);
          }
        }

        // Include identities outside the selected buildings and LOCAL rooms, too. Never merge aliases
        // automatically: all ambiguous STAG representations must remain unavailable for planning.
        const identities = await tx.room.findMany({
          where: { stagId: { not: null } },
          select: { id: true, stagId: true, source: true },
        });
        const groups = new Map<string, typeof identities>();
        for (const room of identities) {
          const identity = room.stagId!.trim();
          if (!identity) continue;
          const group = groups.get(identity) ?? [];
          group.push(room);
          groups.set(identity, group);
        }
        const ambiguousIds = [...groups.values()]
          .filter((group) => group.length > 1 && group.some((room) => affectedIds.has(room.id)))
          .flatMap((group) => group.filter((room) => room.source === 'STAG').map((room) => room.id));
        if (ambiguousIds.length)
          await tx.room.updateMany({
            where: { id: { in: ambiguousIds } },
            data: { isActive: false, ...unverified },
          });
        for (const id of ambiguousIds) invalidatedCoverage.add(id);
        if (invalidatedCoverage.size)
          await tx.roomScheduleCoverage.deleteMany({ where: { roomId: { in: [...invalidatedCoverage] } } });
        const activeRooms = await tx.room.count({ where: { id: { in: importedIds }, isActive: true } });
        return {
          buildings: plan.buildings.length,
          rooms: importedIds.length,
          activeRooms,
          inactiveRooms: importedIds.length - activeRooms,
          missingRooms,
          ambiguousRooms: ambiguousIds.length,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 60_000 },
    );
  }
}
