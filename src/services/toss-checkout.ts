import type { PaymentPurpose, Prisma, Reservation } from "@prisma/client";
import { z } from "zod";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import { equal, mac, seal, unseal } from "@/lib/security";
import type { Actor } from "./auth";
import { audit, ownedReservation } from "./reservation-read";
import { assertPaymentIdle } from "./payment-state";
import { applyReschedule, rescheduleSnapshot, type RescheduleSnapshot } from "./reschedule";
import { confirmToss, TossRejected, tossConfig } from "./toss-api";

export const confirmSchema = z.object({
  orderId: z.uuid(),
  paymentKey: z.string().min(1).max(200).regex(/^[A-Za-z0-9_=-]+$/),
  amount: z.number().int().positive(),
  paymentType: z.enum(["NORMAL", "BRANDPAY", "KEYIN"]).optional(),
});
export const brandPayTokenSchema = z.object({
  customerKey: z.string().regex(/^[a-f0-9]{64}$/),
  code: z.string().min(1).max(512),
});

export const brandPayCustomerKey = (actor: Actor) => mac("toss-customer:" + actor.id);
const orderLimit = 30 * 60_000;

export async function prepareCheckout(tx: Prisma.TransactionClient, actor: Actor, row: Reservation, purpose: PaymentPurpose,
  amountKrw: number, schedule?: RescheduleSnapshot) {
  const config = tossConfig();
  const recent = await tx.tossOrder.findMany({
    where: { reservationId: row.id, purpose, state: "OPEN", baseVersion: row.updatedAt, amountKrw,
      createdAt: { gt: new Date(Date.now() - orderLimit) } },
    orderBy: { createdAt: "desc" }, take: 10,
  });
  const existing = recent.find(item => {
    if (!schedule) return item.schedule === null;
    const snapshot = rescheduleSnapshot.safeParse(item.schedule);
    return snapshot.success && snapshot.data.visitDate === schedule.visitDate && snapshot.data.meetTime === schedule.meetTime &&
      snapshot.data.totalPriceKrw === schedule.totalPriceKrw && snapshot.data.fee === schedule.fee;
  });
  const order = existing ?? await tx.tossOrder.create({ data: {
    reservationId: row.id, baseVersion: row.updatedAt, purpose, amountKrw, ...(schedule && { schedule }),
  } });
  return { id: row.id, checkout: {
    ...config, amountKrw, orderId: order.id, customerKey: brandPayCustomerKey(actor),
    orderName: purpose === "BOOKING" ? "늘봄 케어 동행 예약" : purpose === "OVERTIME" ? "늘봄 케어 동행 연장" : "늘봄 케어 동행 일정 변경",
  } };
}

export async function confirmCheckout(actor: Actor, input: z.output<typeof confirmSchema>) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  const result = await atomic(async tx => {
    const order = await tx.tossOrder.findUnique({ where: { id: input.orderId } });
    if (!order) throw new AppError(404, "PAYMENT_ORDER", "결제 주문을 찾을 수 없습니다.");
    const row = await ownedReservation(tx, actor, order.reservationId);
    if (order.amountKrw !== input.amount) throw new AppError(409, "PAYMENT_AMOUNT", "주문 금액이 일치하지 않습니다.");
    if (order.paymentKey && !equal(unseal(order.paymentKey, order.id + ":toss") ?? "", input.paymentKey)) throw forbidden();
    if (order.state === "DONE" || order.state === "CONFIRMING") return order;
    if (order.state !== "OPEN" || +row.updatedAt !== +order.baseVersion ||
      Date.now() - +order.createdAt >= orderLimit || (order.purpose === "BOOKING" && row.startsAt <= new Date())) {
      throw new AppError(409, "PAYMENT_STALE", "예약 상세에서 새 결제를 시작해 주세요.");
    }
    await assertPaymentIdle(tx, row.id);
    return tx.tossOrder.update({ where: { id: order.id }, data: {
      state: "CONFIRMING", paymentKey: seal(input.paymentKey, order.id + ":toss"),
    } });
  });
  if (result.state === "DONE") return { id: result.reservationId };
  try {
    await confirmToss({ orderId: result.id, paymentKey: input.paymentKey, amountKrw: result.amountKrw, idempotencyKey: result.id });
  } catch (error) {
    if (error instanceof TossRejected) {
      await db.tossOrder.updateMany({ where: { id: result.id, state: "CONFIRMING" }, data: { state: "FAILED", paymentKey: null } });
    }
    throw error;
  }
  return atomic(async tx => {
    const order = await tx.tossOrder.findUniqueOrThrow({ where: { id: result.id } });
    if (order.state === "DONE") return { id: order.reservationId };
    if (order.state !== "CONFIRMING") throw new AppError(409, "PAYMENT_BUSY", "결제 상태를 다시 확인해 주세요.");
    const row = await ownedReservation(tx, actor, order.reservationId);
    // A reservation with a confirming order is held until this transaction commits.
    await tx.payment.create({ data: {
      reservationId: row.id, kind: "CHARGE", purpose: order.purpose, amountKrw: order.amountKrw,
      provider: "toss", providerRef: order.id, idempotencyKey: "toss:" + order.id,
    } });
    if (order.purpose === "BOOKING") {
      await tx.reservation.update({ where: { id: row.id }, data: { status: "REQUESTED", paymentStatus: "PAID" } });
    }
    if (order.purpose === "RESCHEDULE") {
      const schedule = rescheduleSnapshot.parse(order.schedule);
      await applyReschedule(tx, row, schedule);
      await audit(tx, actor, "RESCHEDULE", row.id, { fee: schedule.fee, delta: schedule.delta });
    }
    await tx.tossOrder.update({ where: { id: order.id }, data: { state: "DONE" } });
    return { id: row.id };
  });
}

export async function recoverCheckout(actor: Actor, reservationId: string) {
  await ownedReservation(db, actor, reservationId);
  const order = await db.tossOrder.findFirst({ where: { reservationId, state: "CONFIRMING" } });
  if (!order?.paymentKey) throw new AppError(404, "PAYMENT_ORDER", "확인 중인 결제가 없습니다.");
  return confirmCheckout(actor, {
    orderId: order.id, amount: order.amountKrw, paymentKey: unseal(order.paymentKey, order.id + ":toss") ?? "",
  });
}
