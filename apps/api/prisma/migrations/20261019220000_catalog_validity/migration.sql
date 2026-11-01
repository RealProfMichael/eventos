-- Preserve existing rooms; null means that STAG supplied no validity boundary.
ALTER TABLE "Room"
  ADD COLUMN "validFrom" TIMESTAMP(3),
  ADD COLUMN "validTo" TIMESTAMP(3);

ALTER TABLE "Room" ADD CONSTRAINT "Room_validity_order"
  CHECK ("validFrom" IS NULL OR "validTo" IS NULL OR "validFrom" < "validTo");
