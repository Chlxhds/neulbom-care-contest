import { AppError } from "@/lib/errors";
import { isDemo, sha256 } from "@/lib/security";

export function mockPaymentRef(kind: "charge" | "refund", key: string) {
  if (!isDemo()) throw new AppError(503, "PAYMENT_MODE", "데모 결제는 로컬 데모 환경에서 사용할 수 있습니다.");
  return "mock:" + kind + ":" + sha256(key);
}

export function usesToss() {
  if (process.env.PAYMENT_PROVIDER === "toss") return true;
  if (process.env.PAYMENT_PROVIDER === "mock" && isDemo()) return false;
  throw new AppError(503, "PAYMENT_MODE", "결제 환경을 확인해 주세요.");
}
