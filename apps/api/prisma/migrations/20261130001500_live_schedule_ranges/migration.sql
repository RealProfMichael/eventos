CREATE TABLE "RoomScheduleCoverage" (
    "roomId" TEXT NOT NULL,
    "coveredFrom" TIMESTAMP(3) NOT NULL,
    "coveredTo" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RoomScheduleCoverage_pkey" PRIMARY KEY ("roomId", "coveredFrom", "coveredTo"),
    CONSTRAINT "RoomScheduleCoverage_positive_range" CHECK ("coveredFrom" < "coveredTo"),
    CONSTRAINT "RoomScheduleCoverage_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "RoomScheduleCoverage" ("roomId", "coveredFrom", "coveredTo", "fetchedAt")
SELECT "id", "scheduleCoveredFrom", "scheduleCoveredTo", "scheduleSyncedAt"
FROM "Room"
WHERE "scheduleSource" = 'LIVE' AND "scheduleSyncedAt" IS NOT NULL
  AND "scheduleCoveredFrom" < "scheduleCoveredTo";
