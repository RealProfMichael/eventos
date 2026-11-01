-- A building may have no rooms; room timestamps alone cannot fence stale snapshots.
ALTER TABLE "Building" ADD COLUMN "catalogSyncedAt" TIMESTAMP(3);

-- Preserve the newest known snapshot when upgrading an existing catalog.
UPDATE "Building" AS b
SET "catalogSyncedAt" = r."syncedAt"
FROM (
  SELECT "buildingId", MAX("lastSyncedAt") AS "syncedAt"
  FROM "Room"
  WHERE "source" = 'STAG'
  GROUP BY "buildingId"
) AS r
WHERE b."id" = r."buildingId" AND b."source" = 'STAG';
