import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AiOperation } from '@eventos/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { lockResources, withResourceLocks } from '../../common/prisma/resource-locks';

const MAX_PER_MINUTE = 30;
const RETENTION_MS = 24 * 60 * 60_000;
const CLEANUP_BATCH = 500;

/** Shared by REST, MCP and chat; database locks keep the quota valid across API instances. */
@Injectable()
export class AiActionStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiActionStore.name);
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, operation: AiOperation) {
    return withResourceLocks(this.prisma, [`ai-action-creation:${userId}`], async (tx) => {
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      const count = await tx.aiAction.count({
        where: { userId, createdAt: { gte: new Date(clock.now.getTime() - 60_000) } },
      });
      if (count >= MAX_PER_MINUTE)
        throw new HttpException(
          'Limit 30 AI návrhů za minutu je vyčerpán. Zkuste to později.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      return tx.aiAction.create({
        data: { userId, operation, expiresAt: new Date(clock.now.getTime() + 10 * 60_000) },
      });
    });
  }

  async onModuleInit() {
    await this.sweep();
    this.timer = setInterval(() => void this.sweep(), 60_000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  private sweep(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.cleanup()
      .catch(() => this.logger.warn('Úklid AI návrhů se nezdařil; zopakuje se v dalším intervalu.'))
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private async cleanup() {
    await withResourceLocks(this.prisma, ['ai-action-retention'], async (tx) => {
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      const where: Prisma.AiActionWhereInput = {
        status: { in: ['PROPOSED', 'CANCELLED', 'EXPIRED', 'FAILED'] },
        expiresAt: { lt: new Date(clock.now.getTime() - RETENTION_MS) },
        result: { equals: Prisma.DbNull },
      };
      const rows = await tx.aiAction.findMany({
        where,
        select: { id: true },
        orderBy: { expiresAt: 'asc' },
        take: CLEANUP_BATCH,
      });
      if (!rows.length) return;
      // Use the resolver's locks, then recheck the predicate before deleting anything.
      await lockResources(
        tx,
        rows.map(({ id }) => `ai-action:${id}`),
      );
      await tx.aiAction.deleteMany({ where: { ...where, id: { in: rows.map(({ id }) => id) } } });
    });
  }
}
