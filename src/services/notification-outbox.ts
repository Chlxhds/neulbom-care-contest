import type { NotificationType, Prisma } from "@prisma/client";
import { authorizedAlimtalkRecipient, readAlimtalkPolicy } from "./alimtalk-provider";

export const kakaoSelfProvider = "kakao-self";

export async function queueNewBookingMessage(tx: Prisma.TransactionClient, reservationId: string) {
  if (process.env.KAKAO_SELF_BOOKINGS_ENABLED !== "true") return;
  await tx.notificationLog.create({ data: {
    reservationId, type: "BOOKING_CREATED", provider: kakaoSelfProvider, status: "PENDING",
    deduplicationKey: reservationId + ":booking-created",
  } });
}

export async function queueNotification(
  tx: Prisma.TransactionClient,
  reservation: { id: string; guardianPhone: string },
  type: NotificationType,
  deduplicationKey: string,
) {
  const kakao = process.env.NOTIFICATION_PROVIDER === "kakao";
  const policy = readAlimtalkPolicy();
  const outboxProvider = process.env.KAKAO_ALIMTALK_RECIPIENT_MODE === "booking" ? "kakao-booking" : "kakao";
  const recipient = policy && authorizedAlimtalkRecipient(policy, reservation.guardianPhone);
  await tx.notificationLog.upsert({
    where: { deduplicationKey },
    create: {
      reservationId: reservation.id,
      type,
      deduplicationKey,
      provider: kakao ? outboxProvider : "db",
      status: kakao ? (recipient ? "PENDING" : "SKIPPED") : "RECORDED",
      ...(kakao && !recipient ? { lastErrorCode: policy ? "RECIPIENT_NOT_ALLOWED" : "RECIPIENT_POLICY_DISABLED" } : {}),
    },
    update: {},
  });
}

