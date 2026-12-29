import type { Prisma, Reservation } from "@prisma/client";
import { addDays } from "@/lib/time";
import type { Actor } from "./auth";
import { audit } from "./reservation-read";
import { refundPlanSchema } from "./payment-ledger";
import { applyReschedule } from "./reschedule";
import type { z } from "zod";

export function slimReservation(row: Reservation) {
  return { id: row.id, reservationCode: row.reservationCode, status: row.status, paymentStatus: row.paymentStatus,
    totalPriceKrw: row.totalPriceKrw, cancelFeeKrw: row.cancelFeeKrw };
}

export async function finalizeRefundAction(
  tx: Prisma.TransactionClient, actor: Actor, row: Reservation, action: z.output<typeof refundPlanSchema>["action"],
) {
  if (action.kind === "change") {
    const { fee, delta } = action.schedule;
    const changed = await applyReschedule(tx, row, action.schedule);
    await audit(tx, actor, "RESCHEDULE", row.id, { fee, delta });
    return slimReservation(changed);
  }
  const { fee: cancelFeeKrw, amount: refundKrw, reason } = action;
  const cancelledAt = new Date(action.cancelledAt);
  const paymentStatus = row.paymentStatus === "UNPAID" ? "UNPAID" : refundKrw > 0 ?
    (refundKrw === row.totalPriceKrw + row.changeFeeKrw ? "REFUNDED" : "PARTIAL_REFUNDED") : row.paymentStatus;
  const changed = await tx.reservation.update({ where: { id: row.id }, data: {
    status: "CANCELLED", cancelReason: reason, cancelledAt, cancelFeeKrw, paymentStatus, sensitiveExpiresAt: addDays(cancelledAt, 90),
  } });
  await tx.guardianShare.deleteMany({ where: { reservationId: row.id } });
  await audit(tx, actor, "CANCEL", row.id, { cancelFeeKrw, refundKrw });
  return { ...slimReservation(changed), refundKrw };
}
