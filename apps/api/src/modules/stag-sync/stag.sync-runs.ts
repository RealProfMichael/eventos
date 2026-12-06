import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import {
  DomainEvents,
  StagSyncRequestSchema,
  StagSyncRunSchema,
  type StagSyncRequest,
  type StagSyncRunsQuery,
  type DomainEvent,
} from '@eventos/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../../common/auth/decorators';
import { lockResources } from '../../common/prisma/resource-locks';
import { StagCatalogImporter, type StagCatalogReport } from './stag.catalog';
import { StagScheduleImporter } from './stag.schedule-import';
import {
  createSyncRun,
  lockSyncRun,
  recoverExpired,
  renewSyncRun,
  StagSyncLeaseLost,
} from './stag.sync-lease';

interface RunStats {
  version: 1;
  trigger: 'manual' | 'cron';
  requestedById: string | null;
  input: StagSyncRequest;
  catalog: StagCatalogReport | null;
  roomResults: {
    roomId: string;
    buildingCode: string;
    roomCode: string;
    status: 'success' | 'failed';
    slots?: number;
    occurrences?: number;
    error?: string;
  }[];
  roomIds: string[];
  affectedReservationIds: string[];
  eventPending: boolean;
}
const asJson = (stats: RunStats) => stats as unknown as Prisma.InputJsonValue;

/** A stalled listener must not keep a worker or graceful shutdown alive forever. */
export async function emitSyncFinished(events: EventEmitter2, event: DomainEvent<'stag.sync.finished'>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      events.emitAsync(DomainEvents.StagSyncFinished, event),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('EVENT_DELIVERY_TIMEOUT')), 5_000);
        timer.unref();
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Store only diagnostic codes, never URLs, SQL errors, response bodies, tokens or credentials. */
export function syncErrorCode(error: unknown): string {
  if (error instanceof StagSyncLeaseLost) return 'SYNC_LEASE_LOST';
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (/^[A-Z][A-Z0-9_]{1,63}$/.test(code)) return code;
  if (error instanceof Error && ['ROOM_SELECTION_NOT_READY', 'TOO_MANY_ROOMS'].includes(error.message))
    return error.message;
  return 'IMPORT_FAILED';
}

@Injectable()
export class StagSyncRuns implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StagSyncRuns.name);
  private readonly workers = new Map<string, Promise<void>>();
  private maintenance?: ReturnType<typeof setInterval>;
  private maintaining = false;
  private maintenanceWork?: Promise<void>;
  private closing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: StagCatalogImporter,
    private readonly schedules: StagScheduleImporter,
    private readonly events: EventEmitter2,
  ) {}

  onModuleInit() {
    this.maintenance = setInterval(() => this.kickMaintenance(), 30_000);
    this.maintenance.unref();
    this.kickMaintenance();
  }

  async onModuleDestroy() {
    this.closing = true;
    clearInterval(this.maintenance);
    // Invalidate only jobs owned by this process. HTTP may finish, but its transaction is fenced.
    if (this.workers.size)
      await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "SyncRun" SET status = 'failed', "finishedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
        "leaseExpiresAt" = NULL, error = 'INTERRUPTED_SHUTDOWN',
        stats = CASE WHEN stats->>'version' = '1' THEN jsonb_set(stats, '{eventPending}', 'true') ELSE stats END
      WHERE id IN (${Prisma.join([...this.workers.keys()])}) AND status = 'running'`);
    await Promise.allSettled([...this.workers.values()]);
    await this.maintenanceWork;
  }

  async startManual(input: StagSyncRequest, actor: AuthUser) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    return this.start(input, 'manual', actor.id);
  }
  startScheduled(input: StagSyncRequest) {
    return this.start(input, 'cron', null);
  }

  private async start(input: StagSyncRequest, trigger: 'manual' | 'cron', requestedById: string | null) {
    if (this.closing) throw new ServiceUnavailableException('Aplikace se ukončuje.');
    const parsed = StagSyncRequestSchema.parse(input);
    const stats: RunStats = {
      version: 1,
      trigger,
      requestedById,
      input: parsed,
      catalog: null,
      roomResults: [],
      roomIds: [],
      affectedReservationIds: [],
      eventPending: false,
    };
    const runId = await createSyncRun(this.prisma, parsed.kind, asJson(stats));
    if (this.closing) {
      stats.eventPending = true;
      await this.prisma.syncRun.update({
        where: { id: runId },
        data: {
          status: 'failed',
          error: 'INTERRUPTED_SHUTDOWN',
          finishedAt: new Date(),
          leaseExpiresAt: null,
          stats: asJson(stats),
        },
      });
      throw new ServiceUnavailableException('Aplikace se ukončuje.');
    }
    const task = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.execute(runId, stats))
      .catch(() => this.logger.error('Synchronizace byla přerušena; stav zůstává v SyncRun.'))
      .finally(() => this.workers.delete(runId));
    this.workers.set(runId, task);
    return { runId };
  }

  async list(query: StagSyncRunsQuery, actor: AuthUser) {
    if (actor.role !== 'ADMIN') throw new ForbiddenException();
    const runs = await this.prisma.syncRun.findMany({
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
    });
    return runs.map((run) =>
      StagSyncRunSchema.parse({
        id: run.id,
        kind: run.kind,
        status: run.status,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
        stats: run.stats,
        error: run.error,
      }),
    );
  }

  private async checkpoint(runId: string, stats: RunStats) {
    await this.prisma.$transaction(async (tx) => {
      await lockSyncRun(tx, runId);
      await tx.syncRun.update({ where: { id: runId }, data: { stats: asJson(stats) } });
    });
  }

  private async execute(runId: string, stats: RunStats) {
    let lost = false,
      renewing = false;
    const heartbeat = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void renewSyncRun(this.prisma, runId)
        .catch(() => {
          lost = true;
        })
        .finally(() => {
          renewing = false;
        });
    }, 30_000);
    heartbeat.unref();
    let failure: string | null = null;
    try {
      const selected = { source: 'STAG' as const, building: { code: { in: stats.input.buildingCodes } } };
      if (stats.input.kind !== 'schedules') {
        const before = await this.prisma.room.findMany({
          where: { source: 'STAG' },
          select: { id: true, isActive: true },
        });
        stats.catalog = await this.catalog.sync(stats.input.buildingCodes, runId);
        const after = await this.prisma.room.findMany({
          where: { source: 'STAG' },
          select: { id: true, isActive: true, building: { select: { code: true } } },
        });
        const states = new Map(before.map((room) => [room.id, room.isActive]));
        stats.roomIds = after
          .filter(
            (room) =>
              stats.input.buildingCodes.includes(room.building.code) || states.get(room.id) !== room.isActive,
          )
          .map((room) => room.id);
        await this.checkpoint(runId, stats);
      }
      if (stats.input.kind !== 'catalog') {
        const buildings = await this.prisma.building.findMany({
          where: { source: 'STAG', code: { in: stats.input.buildingCodes } },
          select: { code: true },
        });
        if (stats.input.buildingCodes.some((code) => !buildings.some((building) => building.code === code)))
          throw new Error('ROOM_SELECTION_NOT_READY');
        const rooms = await this.prisma.room.findMany({
          where: {
            ...selected,
            isActive: true,
            ...(stats.input.roomCodes ? { code: { in: stats.input.roomCodes } } : {}),
          },
          include: { building: true },
          orderBy: { id: 'asc' },
        });
        if (!rooms.length || stats.input.roomCodes?.some((code) => !rooms.some((room) => room.code === code)))
          throw new Error('ROOM_SELECTION_NOT_READY');
        if (rooms.length > 512) throw new Error('TOO_MANY_ROOMS');
        for (const room of rooms) {
          if (lost || this.closing) throw new StagSyncLeaseLost();
          try {
            const result = await this.schedules.sync(
              { roomId: room.id, from: new Date(stats.input.from), to: new Date(stats.input.to) },
              runId,
            );
            stats.roomResults.push({
              roomId: room.id,
              buildingCode: room.building.code,
              roomCode: room.code,
              status: 'success',
              slots: result.slots,
              occurrences: result.occurrences,
            });
            if (!stats.roomIds.includes(room.id)) stats.roomIds.push(room.id);
          } catch (error) {
            if (error instanceof StagSyncLeaseLost) throw error;
            failure = 'SOME_ROOMS_FAILED';
            stats.roomResults.push({
              roomId: room.id,
              buildingCode: room.building.code,
              roomCode: room.code,
              status: 'failed',
              error: syncErrorCode(error),
            });
          }
          await this.checkpoint(runId, stats);
        }
      }
    } catch (error) {
      failure = syncErrorCode(error);
    } finally {
      clearInterval(heartbeat);
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockSyncRun(tx, runId);
        if (stats.roomIds.length) {
          const affected = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
            SELECT r.id FROM "Reservation" r JOIN "Room" m ON m.id = r."roomId"
            WHERE r."roomId" IN (${Prisma.join(stats.roomIds)}) AND r.status IN ('PENDING', 'CONFIRMED')
              AND r."endsAt" > (clock_timestamp() AT TIME ZONE 'UTC') AND (
                NOT m."isActive" OR (m."validFrom" IS NOT NULL AND r."startsAt" < m."validFrom")
                OR (m."validTo" IS NOT NULL AND r."endsAt" > m."validTo")
                OR EXISTS (SELECT 1 FROM "ScheduleOccurrence" s WHERE s."roomId" = r."roomId" AND s."startsAt" < r."endsAt" AND s."endsAt" > r."startsAt"))`);
          stats.affectedReservationIds = affected.map((item) => item.id);
        }
        stats.eventPending = true;
        await tx.syncRun.update({
          where: { id: runId },
          data: {
            status: failure ? 'failed' : 'success',
            error: failure,
            finishedAt: new Date(),
            leaseExpiresAt: null,
            stats: asJson(stats),
          },
        });
      });
      await this.dispatchCompleted();
    } catch (error) {
      if (error instanceof StagSyncLeaseLost) return;
      this.logger.warn('Běh nedokončil závěrečný zápis; stav ověří obnova lease.');
    }
  }

  /** Stable event ID permits duplicate delivery after a crash; SyncRun is the durable source. */
  async dispatchCompleted() {
    const pending = await this.prisma.syncRun.findMany({
      where: { status: { in: ['success', 'failed'] }, stats: { path: ['eventPending'], equals: true } },
      orderBy: { startedAt: 'asc' },
      take: 20,
    });
    for (const run of pending) {
      const stats = run.stats as unknown as RunStats;
      if (stats.version !== 1 || !run.finishedAt) continue;
      const event: DomainEvent<'stag.sync.finished'> = {
        id: `stag-sync:${run.id}`,
        name: DomainEvents.StagSyncFinished,
        occurredAt: run.finishedAt.toISOString(),
        payload: {
          syncRunId: run.id,
          roomIds: stats.roomIds,
          affectedReservationIds: stats.affectedReservationIds,
        },
      };
      try {
        await emitSyncFinished(this.events, event);
        await this.prisma.syncRun.update({
          where: { id: run.id },
          data: { stats: asJson({ ...stats, eventPending: false }) },
        });
      } catch {
        this.logger.warn('Událost synchronizace čeká na další pokus.');
      }
    }
  }

  private kickMaintenance() {
    if (!this.maintenanceWork && !this.closing)
      this.maintenanceWork = this.maintain().finally(() => {
        this.maintenanceWork = undefined;
      });
  }

  private async maintain() {
    if (this.maintaining || this.closing) return;
    this.maintaining = true;
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockResources(tx, ['sync:stag']);
        await recoverExpired(tx);
      });
      await this.dispatchCompleted();
    } catch {
      this.logger.warn('Údržba synchronizace se zopakuje.');
    } finally {
      this.maintaining = false;
    }
  }
}
