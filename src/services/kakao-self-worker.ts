import { db } from "@/lib/db";
import { kakaoSelfProvider } from "./notification-outbox";
import { kakaoSelfAccessToken, sendKakaoBookingMemo } from "./kakao-self-provider";

export const kakaoSelfBookingFilter = { provider: kakaoSelfProvider, type: "BOOKING_CREATED" } as const;

export async function dispatchKakaoSelfBookings(connectionDb = db) {
  if (process.env.KAKAO_SELF_BOOKINGS_ENABLED !== "true") return 0;
  const now = new Date();
  const pending = { ...kakaoSelfBookingFilter, status: "PENDING" } as const;
  await db.notificationLog.updateMany({
    where: { ...pending, status: "SENDING", nextCheckAt: { lte: now } },
    data: { status: "NEEDS_REVIEW", lastErrorCode: "KAKAO_RESULT_UNCONFIRMED" },
  });
  const jobs = await db.notificationLog.findMany({
    where: { ...pending, nextCheckAt: { lte: now } }, orderBy: [{ nextCheckAt: "asc" }, { id: "asc" }], take: 10,
    include: { reservation: { select: { reservationCode: true } } },
  });
  if (!jobs.length) return 0;
  const token = await kakaoSelfAccessToken(connectionDb);
  if (!token) return 0;

  let processed = 0;
  for (const job of jobs) {
    const attemptedAt = new Date();
    const lease = new Date(attemptedAt.getTime() + 45_000);
    const claim = await db.notificationLog.updateMany({
      where: { ...pending, id: job.id, nextCheckAt: job.nextCheckAt },
      data: { status: "SENDING", attemptedAt, nextCheckAt: lease },
    });
    if (!claim.count) continue;
    const result = await sendKakaoBookingMemo(token, job.reservation.reservationCode);
    const recorded = await db.notificationLog.updateMany({
      where: { id: job.id, status: "SENDING", nextCheckAt: lease },
      data: { ...result, deliveredAt: result.status === "SENT" ? new Date() : null, nextCheckAt: new Date(Date.now() + 60_000) },
    });
    if (recorded.count && process.env.APP_MODE === "public-test") {
      console.info("Kakao booking notification", job.reservation.reservationCode, result.status);
    }
    processed++;
    if (result.status === "PENDING") break;
  }
  return processed;
}
