CREATE TYPE "TossOrderState" AS ENUM ('OPEN', 'CONFIRMING', 'DONE', 'FAILED');
CREATE TABLE "TossOrder" (
  "id" UUID PRIMARY KEY, "reservationId" TEXT NOT NULL REFERENCES "Reservation"("id") ON DELETE RESTRICT,
  "purpose" "PaymentPurpose" NOT NULL, "amountKrw" INTEGER NOT NULL CHECK ("amountKrw" > 0),
  "baseVersion" TIMESTAMPTZ(3) NOT NULL, "schedule" JSONB, "paymentKey" TEXT,
  "state" "TossOrderState" NOT NULL DEFAULT 'OPEN', "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TossOrder_reservationId_state_idx" ON "TossOrder" ("reservationId", "state");
CREATE TABLE "TossRefund" (
  "reservationId" TEXT PRIMARY KEY REFERENCES "Reservation"("id") ON DELETE RESTRICT,
  "idempotencyKey" UUID NOT NULL UNIQUE, "plan" JSONB NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "BrandPayCredential" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "accessToken" TEXT NOT NULL, "refreshToken" TEXT NOT NULL, "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "TossOrder_one_confirmation_per_reservation" ON "TossOrder" ("reservationId") WHERE "state" = 'CONFIRMING';
