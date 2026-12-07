CREATE TABLE "EventGroup" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL
);
CREATE UNIQUE INDEX "EventGroup_name_lower_key" ON "EventGroup"(lower("name"));

CREATE TABLE "EventGroupMember" (
  "groupId" TEXT NOT NULL REFERENCES "EventGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("groupId", "userId")
);
CREATE INDEX "EventGroupMember_userId_idx" ON "EventGroupMember"("userId");

ALTER TABLE "Event" ADD COLUMN "audienceGroupId" TEXT,
  ADD CONSTRAINT "Event_audienceGroupId_fkey" FOREIGN KEY ("audienceGroupId")
    REFERENCES "EventGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Event_group_requires_internal"
    CHECK ("audienceGroupId" IS NULL OR "visibility" = 'INTERNAL');
CREATE INDEX "Event_audienceGroupId_idx" ON "Event"("audienceGroupId");
