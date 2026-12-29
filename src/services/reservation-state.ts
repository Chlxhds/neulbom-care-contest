import type { ReservationStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";

const transitions: Record<ReservationStatus, readonly ReservationStatus[]> = {
  PENDING_PAYMENT: ["REQUESTED", "CANCELLED"],
  REQUESTED: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "REQUESTED", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export const canTransition = (from: ReservationStatus, to: ReservationStatus) => transitions[from].includes(to);
export function requireTransition(from: ReservationStatus, to: ReservationStatus) {
  if (!canTransition(from, to)) {
    throw new AppError(409, "INVALID_TRANSITION", "현재 예약 상태에서는 이 작업을 진행할 수 없습니다.");
  }
}
