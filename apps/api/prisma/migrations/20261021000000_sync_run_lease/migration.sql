ALTER TABLE "SyncRun" ADD COLUMN "leaseExpiresAt" TIMESTAMP(3);
-- Older process-owned jobs cannot be resumed safely after this upgrade.
UPDATE "SyncRun" SET status = 'failed', "finishedAt" = CURRENT_TIMESTAMP,
  error = 'INTERRUPTED_BEFORE_LEASE_MIGRATION' WHERE status = 'running';
CREATE UNIQUE INDEX "SyncRun_one_running" ON "SyncRun" (status) WHERE status = 'running';
