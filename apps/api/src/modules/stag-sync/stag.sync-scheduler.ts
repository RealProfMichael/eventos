import { Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob, CronTime } from 'cron';
import { z } from 'zod';
import { parsePragueInput, toPragueInput, StagSyncRequestSchema } from '@eventos/shared';
import { StagSyncRuns } from './stag.sync-runs';

export function syncScheduleConfig(config: { get<T>(key: string): T | undefined }) {
  const enabled =
    z.enum(['true', 'false']).parse(config.get<string>('STAG_SYNC_ENABLED') ?? 'false') === 'true';
  if (!enabled) return { enabled: false as const };
  const expression = config.get<string>('STAG_SYNC_CRON') ?? '0 3 * * *';
  new CronTime(expression, 'Europe/Prague');
  const buildings = config.get<string>('STAG_SYNC_BUILDINGS');
  if (!buildings) throw new Error('Zapnutý cron vyžaduje STAG_SYNC_BUILDINGS.');
  const roomCodes = config.get<string>('STAG_SYNC_ROOM_CODES')?.trim();
  const days = z.coerce
    .number()
    .int()
    .min(1)
    .max(60)
    .parse(config.get<string>('STAG_SYNC_DAYS') ?? '14');
  return {
    enabled: true as const,
    expression,
    days,
    buildingCodes: buildings.split(','),
    roomCodes: roomCodes ? roomCodes.split(',').map((code) => code.trim()) : undefined,
  };
}

export function scheduledSyncInput(config: ReturnType<typeof syncScheduleConfig>, now = new Date()) {
  if (!config.enabled) throw new Error('Automatika je vypnutá.');
  const day = new Date(toPragueInput(now).slice(0, 10) + 'T00:00:00Z');
  const end = new Date(day.getTime() + config.days * 86_400_000);
  return StagSyncRequestSchema.parse({
    kind: 'full',
    buildingCodes: config.buildingCodes,
    roomCodes: config.roomCodes,
    from: parsePragueInput(day.toISOString().slice(0, 10) + 'T00:00'),
    to: parsePragueInput(end.toISOString().slice(0, 10) + 'T00:00'),
  });
}

@Injectable()
export class StagSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StagSyncScheduler.name);
  private config?: ReturnType<typeof syncScheduleConfig>;
  constructor(
    private readonly env: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly runs: StagSyncRuns,
  ) {}
  onModuleInit() {
    this.config = syncScheduleConfig(this.env);
    if (!this.config.enabled) return;
    scheduledSyncInput(this.config); // fail startup on invalid scope rather than silently scheduling a broken job
    const job = new CronJob(this.config.expression, () => this.tick(), null, false, 'Europe/Prague');
    this.registry.addCronJob('stag-sync', job);
    job.start();
  }
  async tick() {
    if (!this.config?.enabled) return;
    try {
      await this.runs.startScheduled(scheduledSyncInput(this.config));
    } catch {
      this.logger.warn('Plánovaný běh nebyl přijat; ověřte aktivní běh a databázi.');
    }
  }
  onModuleDestroy() {
    if (this.registry.doesExist('cron', 'stag-sync')) this.registry.deleteCronJob('stag-sync');
  }
}
