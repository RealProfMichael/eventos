BEGIN;

CREATE TABLE "NotificationMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "link" TEXT
);
ALTER TABLE "Notification" ADD COLUMN "messageId" TEXT;

-- Keep exact legacy text, including any differing snapshots sharing a deduplication key.
CREATE TEMP TABLE notification_delivery_backfill ON COMMIT DROP AS
WITH grouped AS (
  SELECT "id", "dedupeKey", "createdAt",
    first_value("id") OVER (
      PARTITION BY COALESCE('source:' || "dedupeKey", 'legacy:' || "id"), "type", "title", "body", "link"
      ORDER BY "createdAt", "id"
    ) AS representative
  FROM "Notification"
), representatives AS (
  SELECT "id", "dedupeKey",
    row_number() OVER (PARTITION BY "dedupeKey" ORDER BY "createdAt", "id") AS variant
  FROM grouped
  WHERE "id" = representative
)
SELECT g."id" AS delivery_id, r."id" AS content_id,
  CASE WHEN r."dedupeKey" IS NOT NULL AND r.variant = 1 THEN 'source:' || r."dedupeKey"
       ELSE 'legacy:' || r."id" END AS message_id
FROM grouped g
JOIN representatives r ON r."id" = g.representative;

INSERT INTO "NotificationMessage" ("id", "type", "title", "body", "link")
SELECT DISTINCT b.message_id, n."type", n."title", n."body", n."link"
FROM notification_delivery_backfill b
JOIN "Notification" n ON n."id" = b.content_id;

UPDATE "Notification" n
SET "messageId" = b.message_id
FROM notification_delivery_backfill b
WHERE n."id" = b.delivery_id;

ALTER TABLE "Notification"
  ALTER COLUMN "messageId" SET NOT NULL,
  ADD CONSTRAINT "Notification_messageId_fkey" FOREIGN KEY ("messageId")
    REFERENCES "NotificationMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  DROP COLUMN "type",
  DROP COLUMN "title",
  DROP COLUMN "body",
  DROP COLUMN "link";
CREATE INDEX "Notification_messageId_idx" ON "Notification"("messageId");

ALTER TABLE "NotificationRequest" ADD COLUMN "messageHash" TEXT;
UPDATE "NotificationRequest" SET "messageHash" = encode(sha256(convert_to("message", 'UTF8')), 'hex');
ALTER TABLE "NotificationRequest" ALTER COLUMN "messageHash" SET NOT NULL, DROP COLUMN "message";

COMMIT;
