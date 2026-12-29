ALTER TYPE "NotificationStatus" ADD VALUE 'SENDING';
ALTER TYPE "NotificationStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "NotificationStatus" ADD VALUE 'SKIPPED';
ALTER TYPE "NotificationStatus" ADD VALUE 'NEEDS_REVIEW';

ALTER TABLE "NotificationLog"
  ADD COLUMN "nextCheckAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "attemptedAt" TIMESTAMPTZ(3),
  ADD COLUMN "providerRequestId" VARCHAR(200),
  ADD COLUMN "providerRecipientSeq" INTEGER,
  ADD COLUMN "lastErrorCode" VARCHAR(60);

CREATE INDEX "NotificationLog_provider_status_nextCheckAt_id_idx"
  ON "NotificationLog" ("provider", "status", "nextCheckAt", "id");
