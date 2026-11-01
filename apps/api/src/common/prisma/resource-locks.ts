import { Prisma, type PrismaClient } from '@prisma/client';

/** Reuse the same lock names and ordering inside an already open transaction. */
export async function lockResources(tx: Prisma.TransactionClient, keys: string[]): Promise<void> {
  for (const key of [...new Set(keys)].sort()) {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

/** All capacity/occupancy writes share these locks. Sort keys to avoid deadlocks on moves. */
export async function withResourceLocks<T>(
  prisma: PrismaClient,
  keys: string[],
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await lockResources(tx, keys);
      return run(tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
  );
}
