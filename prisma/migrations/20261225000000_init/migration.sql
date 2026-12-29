-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CUSTOMER', 'MANAGER', 'ADMIN');

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('ko', 'en', 'zh');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING_PAYMENT', 'REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID', 'PARTIAL_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "StepKey" AS ENUM ('MEETING_DONE', 'CHECKIN_ASSIST', 'WAITING', 'RECOVERY_MEMO', 'PAYMENT_PHARMACY', 'ESCORT_DONE');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('CHARGE', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('BOOKING', 'RESCHEDULE', 'OVERTIME', 'CANCELLATION');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('TIMELINE', 'REPORT');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'RECORDED', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CUSTOMER',
    "name" VARCHAR(50) NOT NULL,
    "phone" VARCHAR(15) NOT NULL,
    "email" VARCHAR(254),
    "language" "Language" NOT NULL DEFAULT 'ko',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpChallenge" (
    "phoneHash" CHAR(64) NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 1,
    "lastSentAt" TIMESTAMPTZ(3) NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),

    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("phoneHash")
);

-- CreateTable
CREATE TABLE "ManagerProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "headline" VARCHAR(100) NOT NULL,
    "yearsExperience" INTEGER NOT NULL,
    "licenseVerified" BOOLEAN NOT NULL DEFAULT false,
    "licenseVerifiedAt" TIMESTAMPTZ(3),
    "languages" "Language"[],
    "availableAreas" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "bio" VARCHAR(1000) NOT NULL,
    "bankAccountMasked" VARCHAR(30),
    "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "completedCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ManagerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePackage" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(50) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "basePriceKrw" INTEGER NOT NULL,
    "extra30MinPriceKrw" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ServicePackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupOption" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(50) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "extraFeeKrw" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PickupOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationCounter" (
    "visitDate" DATE NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "ReservationCounter_pkey" PRIMARY KEY ("visitDate")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "reservationCode" VARCHAR(32) NOT NULL,
    "creationKey" UUID NOT NULL,
    "customerId" TEXT NOT NULL,
    "managerId" TEXT,
    "servicePackageId" TEXT NOT NULL,
    "pickupOptionId" TEXT NOT NULL,
    "visitDate" DATE NOT NULL,
    "meetTime" VARCHAR(5) NOT NULL,
    "expectedEndTime" VARCHAR(5) NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "assignmentAcceptedAt" TIMESTAMPTZ(3),
    "actualEndedAt" TIMESTAMPTZ(3),
    "patientName" VARCHAR(50) NOT NULL,
    "patientAgeGroup" VARCHAR(20),
    "guardianName" VARCHAR(50) NOT NULL,
    "guardianPhone" VARCHAR(15) NOT NULL,
    "languagePreference" "Language" NOT NULL DEFAULT 'ko',
    "memo" TEXT,
    "wheelchairNeeded" BOOLEAN NOT NULL DEFAULT false,
    "fastingCheckNeeded" BOOLEAN NOT NULL DEFAULT false,
    "nonMedicalConsent" BOOLEAN NOT NULL,
    "sensitiveMemoConsent" BOOLEAN NOT NULL DEFAULT false,
    "sensitiveExpiresAt" TIMESTAMPTZ(3),
    "sensitivePurgedAt" TIMESTAMPTZ(3),
    "durationMinutes" INTEGER NOT NULL,
    "basePriceKrw" INTEGER NOT NULL,
    "extra30MinPriceKrw" INTEGER NOT NULL,
    "pickupFeeKrw" INTEGER NOT NULL,
    "surchargeKrw" INTEGER NOT NULL DEFAULT 0,
    "discountKrw" INTEGER NOT NULL DEFAULT 0,
    "totalPriceKrw" INTEGER NOT NULL,
    "extraTimeFeeKrw" INTEGER NOT NULL DEFAULT 0,
    "changeFeeKrw" INTEGER NOT NULL DEFAULT 0,
    "status" "ReservationStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "cancelReason" VARCHAR(200),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelFeeKrw" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimelineEvent" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "stepKey" "StepKey" NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "message" VARCHAR(300) NOT NULL,
    "note" TEXT,
    "isVisibleToGuardian" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimelineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionReport" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "summaryText" TEXT,
    "nextAppointmentNote" TEXT,
    "pharmacyNote" TEXT,
    "safetyCheckNote" TEXT,
    "guardrailWarnings" JSONB NOT NULL DEFAULT '[]',
    "sentToGuardianAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CompanionReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuardianShare" (
    "reservationId" TEXT NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GuardianShare_pkey" PRIMARY KEY ("reservationId")
);

-- CreateTable
CREATE TABLE "ReservationAttachment" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "contentType" VARCHAR(30) NOT NULL,
    "payload" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReservationAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "amountKrw" INTEGER NOT NULL,
    "idempotencyKey" VARCHAR(150) NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "providerRef" VARCHAR(150) NOT NULL,
    "originalChargeId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "deduplicationKey" VARCHAR(150) NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "status" "NotificationStatus" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMPTZ(3),

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "content" VARCHAR(700) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "targetId" VARCHAR(100) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "OtpChallenge_expiresAt_idx" ON "OtpChallenge"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ManagerProfile_userId_key" ON "ManagerProfile"("userId");

-- CreateIndex
CREATE INDEX "ManagerProfile_licenseVerified_isActive_idx" ON "ManagerProfile"("licenseVerified", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ServicePackage_slug_key" ON "ServicePackage"("slug");

-- CreateIndex
CREATE INDEX "ServicePackage_isActive_sortOrder_idx" ON "ServicePackage"("isActive", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PickupOption_slug_key" ON "PickupOption"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_reservationCode_key" ON "Reservation"("reservationCode");

-- CreateIndex
CREATE INDEX "Reservation_customerId_startsAt_idx" ON "Reservation"("customerId", "startsAt");

-- CreateIndex
CREATE INDEX "Reservation_managerId_startsAt_idx" ON "Reservation"("managerId", "startsAt");

-- CreateIndex
CREATE INDEX "Reservation_status_startsAt_idx" ON "Reservation"("status", "startsAt");

-- CreateIndex
CREATE INDEX "Reservation_sensitiveExpiresAt_idx" ON "Reservation"("sensitiveExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_customerId_creationKey_key" ON "Reservation"("customerId", "creationKey");

-- CreateIndex
CREATE INDEX "TimelineEvent_reservationId_createdAt_idx" ON "TimelineEvent"("reservationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TimelineEvent_reservationId_stepKey_key" ON "TimelineEvent"("reservationId", "stepKey");

-- CreateIndex
CREATE UNIQUE INDEX "CompanionReport_reservationId_key" ON "CompanionReport"("reservationId");

-- CreateIndex
CREATE INDEX "CompanionReport_managerId_createdAt_idx" ON "CompanionReport"("managerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianShare_tokenHash_key" ON "GuardianShare"("tokenHash");

-- CreateIndex
CREATE INDEX "GuardianShare_expiresAt_idx" ON "GuardianShare"("expiresAt");

-- CreateIndex
CREATE INDEX "ReservationAttachment_reservationId_expiresAt_idx" ON "ReservationAttachment"("reservationId", "expiresAt");

-- CreateIndex
CREATE INDEX "ReservationAttachment_expiresAt_idx" ON "ReservationAttachment"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerRef_key" ON "Payment"("providerRef");

-- CreateIndex
CREATE INDEX "Payment_reservationId_createdAt_idx" ON "Payment"("reservationId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_originalChargeId_idx" ON "Payment"("originalChargeId");

-- CreateIndex
CREATE INDEX "Payment_createdAt_kind_idx" ON "Payment"("createdAt", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationLog_deduplicationKey_key" ON "NotificationLog"("deduplicationKey");

-- CreateIndex
CREATE INDEX "NotificationLog_reservationId_createdAt_idx" ON "NotificationLog"("reservationId", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationLog_status_createdAt_idx" ON "NotificationLog"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Review_reservationId_key" ON "Review"("reservationId");

-- CreateIndex
CREATE INDEX "Review_customerId_createdAt_idx" ON "Review"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_targetId_createdAt_idx" ON "AuditLog"("targetId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManagerProfile" ADD CONSTRAINT "ManagerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "ManagerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_servicePackageId_fkey" FOREIGN KEY ("servicePackageId") REFERENCES "ServicePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_pickupOptionId_fkey" FOREIGN KEY ("pickupOptionId") REFERENCES "PickupOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimelineEvent" ADD CONSTRAINT "TimelineEvent_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimelineEvent" ADD CONSTRAINT "TimelineEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionReport" ADD CONSTRAINT "CompanionReport_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionReport" ADD CONSTRAINT "CompanionReport_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "ManagerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianShare" ADD CONSTRAINT "GuardianShare_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationAttachment" ADD CONSTRAINT "ReservationAttachment_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_originalChargeId_fkey" FOREIGN KEY ("originalChargeId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Reservation" ADD CONSTRAINT "reservation_consent" CHECK ("nonMedicalConsent");
ALTER TABLE "Reservation" ADD CONSTRAINT "reservation_sensitive_consent" CHECK ("sensitiveMemoConsent" OR ("memo" IS NULL AND NOT "wheelchairNeeded" AND NOT "fastingCheckNeeded"));
ALTER TABLE "Reservation" ADD CONSTRAINT "reservation_times_and_amounts" CHECK (
  "endsAt" > "startsAt" AND "durationMinutes" > 0 AND "totalPriceKrw" = "basePriceKrw" + "pickupFeeKrw" + "surchargeKrw" - "discountKrw"
  AND LEAST("basePriceKrw", "pickupFeeKrw", "surchargeKrw", "discountKrw", "totalPriceKrw", "extraTimeFeeKrw", "cancelFeeKrw", "changeFeeKrw", "extra30MinPriceKrw") >= 0
);
ALTER TABLE "ManagerProfile" ADD CONSTRAINT "manager_activation" CHECK (NOT "isActive" OR "licenseVerified");
ALTER TABLE "Payment" ADD CONSTRAINT "payment_amount_and_refund" CHECK (
  "amountKrw" > 0 AND (("kind" = 'REFUND') = ("originalChargeId" IS NOT NULL))
);
ALTER TABLE "Review" ADD CONSTRAINT "review_rating" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "ServicePackage" ADD CONSTRAINT "positive_package_values" CHECK ("durationMinutes" > 0 AND "basePriceKrw" > 0 AND "extra30MinPriceKrw" >= 0);
ALTER TABLE "PickupOption" ADD CONSTRAINT "nonnegative_pickup_fee" CHECK ("extraFeeKrw" >= 0);
