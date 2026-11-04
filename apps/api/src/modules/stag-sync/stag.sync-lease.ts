import type { Prisma, PrismaClient } from '@prisma/client';
import { lockResources } from '../../common/prisma/resource-locks';
import { ConflictException } from '@nestjs/common';

export class StagSyncLeaseLost extends Error {
  constructor() {
    super('SYNC_LEASE_LOST');
  }
}

/** Always acquire this row before catalog/room locks. A reclaimed worker cannot commit new data. */
export async function lockSyncRun(tx: Prisma.TransactionClient, runId?: string) {
  if (!runId) return;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "SyncRun" WHERE id = ${runId} AND status = 'running'
      AND "leaseExpiresAt" > (clock_timestamp() AT TIME ZONE 'UTC') FOR UPDATE`;
  if (!rows.length) throw new StagSyncLeaseLost();
}

export async function recoverExpired(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`
    UPDATE "SyncRun" SET status = 'failed', "finishedAt" = (clock_timestamp() AT TIME ZONE 'UTC'),
      error = 'INTERRUPTED_LEASE_EXPIRED', "leaseExpiresAt" = NULL,
      stats = CASE WHEN stats->>'version' = '1' THEN jsonb_set(stats, '{eventPending}', 'true') ELSE stats END
    WHERE status = 'running' AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC'))`;
}

export async function createSyncRun(prisma: PrismaClient, kind: string, stats: Prisma.InputJsonValue) {
  return prisma.$transaction(async (tx) => {
    await lockResources(tx, ['sync:stag']);
    await recoverExpired(tx);
    if (await tx.syncRun.count({ where: { status: 'running' } }))
      throw new ConflictException('Synchronizace již běží.');
    const run = await tx.syncRun.create({ data: { kind, status: 'running', stats } });
    await tx.$executeRaw`UPDATE "SyncRun" SET "leaseExpiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '120 seconds' WHERE id = ${run.id}`;
    return run.id;
  });
}

export async function renewSyncRun(prisma: PrismaClient, runId: string) {
  const count = await prisma.$executeRaw`
    UPDATE "SyncRun" SET "leaseExpiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '120 seconds'
    WHERE id = ${runId} AND status = 'running' AND "leaseExpiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')`;
  if (!count) throw new StagSyncLeaseLost();
}
