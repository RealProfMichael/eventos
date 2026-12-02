import type { PrismaClient } from '@prisma/client';
import { lockResources } from '../../common/prisma/resource-locks';
import type { StagClient } from './stag.client';
import { ScheduleWindowSchema } from './stag.schedule-window';
import { planRoomSchedule, replaceRoomSchedule } from './stag.schedule-plan';
import { lockSyncRun } from './stag.sync-lease';

export class StagScheduleImportError extends Error {
  constructor(
    public readonly code: 'ROOM_NOT_READY' | 'CATALOG_CHANGED' | 'STALE_SNAPSHOT' | 'INVALID_SNAPSHOT',
  ) {
    super(`STAG rozvrh: ${code}`);
  }
}

export class StagScheduleImporter {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly client: Pick<StagClient, 'getRoomScheduleWindow'>,
  ) {}

  async sync(input: { roomId: string; from: Date; to: Date }, runId?: string) {
    const { from, to } = ScheduleWindowSchema.parse(input);
    const before = await this.prisma.room.findUnique({
      where: { id: input.roomId },
      include: { building: true },
    });
    const now = new Date();
    if (
      !before ||
      before.source !== 'STAG' ||
      before.building.source !== 'STAG' ||
      !before.isActive ||
      !before.stagId?.trim() ||
      !before.lastSyncedAt ||
      now.getTime() - before.lastSyncedAt.getTime() > 86_400_000 ||
      before.lastSyncedAt > now
    )
      throw new StagScheduleImportError('ROOM_NOT_READY');
    // HTTP and all recurrence validation happen before the transaction, including empty schedules.
    const location = { buildingCode: before.building.code, roomCode: before.code };
    const snapshot = await this.client.getRoomScheduleWindow({ ...location, from, to });
    if (
      !Number.isFinite(snapshot.fetchedAt.getTime()) ||
      snapshot.fetchedAt > new Date() ||
      Date.now() - snapshot.fetchedAt.getTime() > 86_400_000
    )
      throw new StagScheduleImportError('INVALID_SNAPSHOT');
    const plan = planRoomSchedule(snapshot.items, location, from, to);
    return this.prisma.$transaction(
      async (tx) => {
        await lockSyncRun(tx, runId);
        await lockResources(tx, [`room:${before.id}`]);
        const room = await tx.room.findUnique({ where: { id: before.id }, include: { building: true } });
        if (
          !room ||
          !room.isActive ||
          room.source !== 'STAG' ||
          room.building.source !== 'STAG' ||
          room.stagId !== before.stagId ||
          room.code !== before.code ||
          room.building.code !== before.building.code ||
          room.lastSyncedAt?.getTime() !== before.lastSyncedAt!.getTime()
        )
          throw new StagScheduleImportError('CATALOG_CHANGED');
        // Catalog updates hold all STAG room locks; recheck aliases after obtaining our lock.
        const identities = await tx.room.findMany({
          where: { stagId: { not: null } },
          select: { id: true, stagId: true },
        });
        if (identities.some((other) => other.id !== room.id && other.stagId?.trim() === room.stagId?.trim()))
          throw new StagScheduleImportError('ROOM_NOT_READY');
        if (
          room.scheduleSource === 'LIVE' &&
          room.scheduleSyncedAt &&
          room.scheduleSyncedAt > snapshot.fetchedAt
        )
          throw new StagScheduleImportError('STALE_SNAPSHOT');
        const occurrences = await replaceRoomSchedule(
          tx,
          room.id,
          plan,
          { from, to, fetchedAt: snapshot.fetchedAt, source: 'LIVE' },
          room.scheduleSource === 'LIVE',
        );
        return {
          roomId: room.id,
          source: 'LIVE' as const,
          slots: plan.length,
          occurrences,
          coveredFrom: from,
          coveredTo: to,
          fetchedAt: snapshot.fetchedAt,
        };
      },
      { timeout: 60_000 },
    );
  }
}
