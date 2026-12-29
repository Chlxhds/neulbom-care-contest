import { db } from "@/lib/db";
import { dispatchKakaoSelfBookings, kakaoSelfBookingFilter } from "./kakao-self-worker";

const shared = globalThis as typeof globalThis & {
  neulbomKakaoRetry?: { timer: ReturnType<typeof setTimeout>; dueAt: number };
};

export function usesRequestKakaoSelfDispatch() {
  return process.env.APP_MODE === "public-test" &&
    process.env.KAKAO_SELF_BOOKINGS_ENABLED === "true" &&
    process.env.KAKAO_SELF_DISPATCH_MODE === "request";
}

function scheduleRetry(delayMs: number) {
  const dueAt = Date.now() + delayMs;
  if (shared.neulbomKakaoRetry && shared.neulbomKakaoRetry.dueAt <= dueAt) return;
  clearTimeout(shared.neulbomKakaoRetry?.timer);
  const timer = setTimeout(() => {
    shared.neulbomKakaoRetry = undefined;
    void requestKakaoSelfDispatch();
  }, delayMs);
  timer.unref();
  shared.neulbomKakaoRetry = { timer, dueAt };
}

export async function requestKakaoSelfDispatch() {
  if (!usesRequestKakaoSelfDispatch()) return;
  try {
    const processed = await dispatchKakaoSelfBookings();
    const next = await db.notificationLog.findFirst({
      where: { ...kakaoSelfBookingFilter, status: { in: ["PENDING", "SENDING"] } },
      orderBy: { nextCheckAt: "asc" },
      select: { nextCheckAt: true },
    });
    if (next) scheduleRetry(Math.max(processed ? 250 : 30_000, next.nextCheckAt.getTime() - Date.now()));
  } catch {
    console.error("카카오톡 예약 알림 대기열을 다시 확인합니다.");
    scheduleRetry(60_000);
  }
}
