ALTER TABLE "Notification"
  ADD COLUMN "dedupeKey" TEXT,
  ADD COLUMN "emailAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextEmailAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "emailClaimUntil" TIMESTAMP(3),
  ADD COLUMN "emailClaimToken" TEXT,
  ADD COLUMN "lastEmailError" TEXT;
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");
CREATE INDEX "Notification_emailSentAt_nextEmailAttemptAt_idx" ON "Notification"("emailSentAt", "nextEmailAttemptAt");
CREATE TABLE "NotificationRequest" (
  "sourceKey" TEXT NOT NULL PRIMARY KEY,
  "eventId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "recipientCount" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
