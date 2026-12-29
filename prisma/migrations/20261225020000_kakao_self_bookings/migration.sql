ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_CREATED';

CREATE TABLE "KakaoSelfConnection" (
  "id" VARCHAR(30) NOT NULL,
  "credential" TEXT NOT NULL,
  "accessExpiresAt" TIMESTAMPTZ(3) NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "KakaoSelfConnection_pkey" PRIMARY KEY ("id")
);
