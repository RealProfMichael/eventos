-- Prisma cannot express these PostgreSQL constraints. Keep this migration in version control.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Room" ADD CONSTRAINT "Room_capacity_nonnegative" CHECK ("capacity" >= 0);
ALTER TABLE "Room" ADD CONSTRAINT "Room_schedule_coverage_valid" CHECK (
  ("scheduleCoveredFrom" IS NULL AND "scheduleCoveredTo" IS NULL AND "scheduleSyncedAt" IS NULL AND "scheduleSource" IS NULL)
  OR
  ("scheduleCoveredFrom" IS NOT NULL AND "scheduleCoveredTo" IS NOT NULL AND "scheduleSyncedAt" IS NOT NULL
   AND "scheduleSource" IS NOT NULL AND "scheduleSource" IN ('LIVE', 'FIXTURE') AND "scheduleCoveredFrom" < "scheduleCoveredTo")
);
ALTER TABLE "ScheduleOccurrence" ADD CONSTRAINT "ScheduleOccurrence_time_order" CHECK ("startsAt" < "endsAt");
ALTER TABLE "RoomBlock" ADD CONSTRAINT "RoomBlock_time_order" CHECK ("startsAt" < "endsAt");
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_time_order" CHECK ("startsAt" < "endsAt");
ALTER TABLE "Event" ADD CONSTRAINT "Event_capacity_positive" CHECK ("expectedAttendees" > 0 AND ("capacityLimit" IS NULL OR "capacityLimit" > 0));

-- Touching intervals are allowed. Rejected/cancelled reservations do not occupy a room.
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_no_active_overlap"
EXCLUDE USING gist ("roomId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&)
WHERE ("status" IN ('PENDING', 'CONFIRMED'));

ALTER TABLE "AiAction" ADD CONSTRAINT "AiAction_status_valid"
CHECK ("status" IN ('PROPOSED','EXECUTED','CANCELLED','EXPIRED','FAILED'));
