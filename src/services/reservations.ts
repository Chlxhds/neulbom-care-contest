import { randomUUID } from "node:crypto";
import type { Prisma, Reservation } from "@prisma/client";
import type { z } from "zod";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import { isPublicTest, seal } from "@/lib/security";
import { addDays, dateColumn, HOUR } from "@/lib/time";
import { testBookingData } from "@/lib/test-booking-data";
import type { bookingSchema, cancelSchema, changeSchema, scheduleSchema } from "@/lib/validation";
import type { Actor } from "./auth";
import { assertFuture, quoteFor } from "./catalog";
import { calculatePrice } from "./pricing";
import { cancellationQuote } from "./cancellation";
import { requireTransition } from "./reservation-state";
import { audit, changeable, ownedReservation } from "./reservation-read";
import { mockCharge, refundPlanSchema, settleTossRefund, startRefund } from "./payment-ledger";
import { usesToss } from "./adapters";
import { prepareCheckout } from "./toss-checkout";
import { assertNoConfirmation, assertPaymentIdle } from "./payment-state";
import { finalizeRefundAction, slimReservation as slim } from "./refund-actions";
import { queueNewBookingMessage } from "./notification-outbox";

type Booking = z.output<typeof bookingSchema>;
type Schedule = z.output<typeof scheduleSchema>;

export function createReservation(actor: Actor, booking: Booking) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  const test = isPublicTest();
  const input = test ? { ...booking, ...testBookingData } : booking;
  return atomic(async tx => {
    const previous = await tx.reservation.findUnique({
      where: { customerId_creationKey: { customerId: actor.id, creationKey: input.creationKey } },
    });
    if (previous) return slim(previous);
    if (test && await tx.reservation.count({ where: { createdAt: { gte: new Date(Date.now() - HOUR) } } }) >= 30) {
      throw new AppError(429, "TEST_LIMIT", "테스트 예약이 일시적으로 많습니다. 잠시 후 다시 시도해 주세요.");
    }
    if (!input.nonMedicalConsent) throw new AppError(400, "CONSENT", "비의료 동행 범위에 동의해 주세요.");
    const { quote: { surchargeReasons: _reasons, ...price }, service, pickup } = await quoteFor(input, tx);
    if (input.expectedTotalKrw !== undefined && input.expectedTotalKrw !== price.totalPriceKrw) {
      throw new AppError(409, "PRICE_CHANGED", "예상 요금이 변경되었습니다. 새 금액을 확인해 주세요.");
    }
    const visitDate = dateColumn(input.visitDate);
    const id = randomUUID();
    const counter = await tx.reservationCounter.upsert({
      where: { visitDate }, update: { count: { increment: 1 } }, create: { visitDate, count: 1 },
    });
    const row = await tx.reservation.create({ data: {
      ...price, id, creationKey: input.creationKey,
      reservationCode: ["NB", input.visitDate.replaceAll("-", ""), String(counter.count).padStart(3, "0")].join("-"),
      customerId: actor.id, servicePackageId: service.id, pickupOptionId: pickup.id,
      visitDate, meetTime: input.meetTime, patientName: input.patientName, patientAgeGroup: input.patientAgeGroup || null,
      guardianName: input.guardianName, guardianPhone: input.guardianPhone, languagePreference: input.languagePreference,
      wheelchairNeeded: input.wheelchairNeeded, fastingCheckNeeded: input.fastingCheckNeeded,
      nonMedicalConsent: true, sensitiveMemoConsent: input.sensitiveMemoConsent,
      memo: input.memo ? seal(input.memo, id + ":memo") : null, sensitiveExpiresAt: addDays(price.endsAt, 90),
      extra30MinPriceKrw: service.extra30MinPriceKrw,
    } });
    await queueNewBookingMessage(tx, row.id);
    return slim(row);
  });
}

export function payReservation(actor: Actor, id: string) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    await assertPaymentIdle(tx, id);
    if (row.status === "COMPLETED" && row.extraTimeFeeKrw > 0) {
      const existing = await tx.payment.findFirst({ where: { reservationId: id, purpose: "OVERTIME", kind: "CHARGE" }, select: { id: true } });
      if (existing) return slim(row);
      if (usesToss()) return prepareCheckout(tx, actor, row, "OVERTIME", row.extraTimeFeeKrw);
      await mockCharge(tx, row, row.extraTimeFeeKrw, "OVERTIME", id + ":overtime");
      return slim(row);
    }
    if (row.paymentStatus === "PAID" && ["REQUESTED", "ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(row.status)) return slim(row);
    requireTransition(row.status, "REQUESTED");
    if (row.startsAt <= new Date()) throw new AppError(409, "PAST_VISIT", "만남 시간이 지났습니다. 새 일정을 선택해 주세요.");
    if (usesToss()) return prepareCheckout(tx, actor, row, "BOOKING", row.totalPriceKrw);
    await mockCharge(tx, row, row.totalPriceKrw, "BOOKING", id + ":booking");
    return slim(await tx.reservation.update({ where: { id }, data: { status: "REQUESTED", paymentStatus: "PAID" } }));
  });
}

function refundPreview(actor: Actor, row: Reservation) {
  const paid = row.paymentStatus === "PAID";
  const quote = cancellationQuote({ ...row, operationCancelled: actor.role === "ADMIN" });
  return paid ? { cancelFeeKrw: quote.cancelFeeKrw, refundKrw: quote.refundKrw + (actor.role === "ADMIN" ? row.changeFeeKrw : 0) } :
    { cancelFeeKrw: 0, refundKrw: 0 };
}

export async function cancellationPreview(actor: Actor, id: string) {
  if (actor.role === "MANAGER") throw forbidden();
  const row = await ownedReservation(db, actor, id);
  requireTransition(row.status, "CANCELLED");
  const job = await db.tossRefund.findUnique({ where: { reservationId: id } });
  if (job) {
    const { action } = refundPlanSchema.parse(job.plan);
    if (action.kind !== "cancel") throw new AppError(409, "REFUND_BUSY", "일정 변경 환불을 먼저 확인해 주세요.");
    return { cancelFeeKrw: action.fee, refundKrw: action.amount };
  }
  return refundPreview(actor, row);
}

export async function cancelReservation(actor: Actor, id: string, { reason, expectedFeeKrw }: z.output<typeof cancelSchema>) {
  if (actor.role === "MANAGER") throw forbidden();
  const result = await atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    if (row.status === "CANCELLED") return { value: slim(row) };
    requireTransition(row.status, "CANCELLED");
    await assertNoConfirmation(tx, id);
    const job = await tx.tossRefund.findUnique({ where: { reservationId: id } });
    if (job) {
      const { action } = refundPlanSchema.parse(job.plan);
      if (action.kind !== "cancel") throw new AppError(409, "REFUND_BUSY", "일정 변경 환불을 먼저 확인해 주세요.");
      return { job };
    }
    const { cancelFeeKrw, refundKrw } = refundPreview(actor, row);
    if (actor.role === "CUSTOMER" && ["매니저 사정", "운영자 취소"].includes(reason)) {
      throw new AppError(400, "CANCEL_REASON", "고객 취소 사유를 선택해 주세요.");
    }
    if (expectedFeeKrw !== undefined && expectedFeeKrw !== cancelFeeKrw) {
      throw new AppError(409, "PRICE_CHANGED", "취소 수수료가 달라졌습니다. 요금을 다시 확인해 주세요.");
    }
    return startRefund(tx, actor, row, refundKrw, {
      kind: "cancel", fee: cancelFeeKrw, amount: refundKrw, reason, cancelledAt: new Date().toISOString(),
    }, finalizeRefundAction);
  });
  if ("job" in result && result.job) return settleTossRefund(actor, result.job, finalizeRefundAction, slim);
  return result.value;
}

function updatedPrice(row: Reservation, input: Schedule) {
  assertFuture(input.visitDate, input.meetTime);
  const unchanged = row.visitDate.toISOString().slice(0, 10) === input.visitDate && row.meetTime === input.meetTime;
  const price = calculatePrice({ ...row, ...input });
  const paid = row.paymentStatus === "PAID";
  const fee = paid && !unchanged ? cancellationQuote(row).cancelFeeKrw : 0;
  return { price, fee, unchanged, delta: paid && !unchanged ? price.totalPriceKrw - row.totalPriceKrw + fee : 0 };
}

function allowChange(actor: Actor, row: Reservation) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  if (!changeable.includes(row.status)) throw new AppError(409, "INVALID_TRANSITION", "현재 예약 상태에서는 일정을 변경할 수 없습니다.");
}

function refundChange(plan: Prisma.JsonValue, input: Schedule) {
  const { action } = refundPlanSchema.parse(plan);
  if (action.kind !== "change" || action.schedule.visitDate !== input.visitDate || action.schedule.meetTime !== input.meetTime) {
    throw new AppError(409, "REFUND_BUSY", "먼저 요청한 취소 또는 일정 변경의 환불을 확인해 주세요.");
  }
  return action.schedule;
}

export async function changePreview(actor: Actor, id: string, input: Schedule) {
  const row = await ownedReservation(db, actor, id);
  allowChange(actor, row);
  const job = await db.tossRefund.findUnique({ where: { reservationId: id } });
  if (job) return { ...refundChange(job.plan, input), updatedAt: row.updatedAt.toISOString() };
  const { price, fee, delta } = updatedPrice(row, input);
  return { ...price, fee, delta, updatedAt: row.updatedAt.toISOString() };
}

export async function changeReservation(actor: Actor, id: string, input: z.output<typeof changeSchema>) {
  const result = await atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    allowChange(actor, row);
    await assertNoConfirmation(tx, id);
    const job = await tx.tossRefund.findUnique({ where: { reservationId: id } });
    if (job) {
      refundChange(job.plan, input);
      return { job };
    }
    const { price, fee, unchanged, delta } = updatedPrice(row, input);
    if (unchanged) return { value: slim(row) };
    if (delta !== input.expectedDeltaKrw || row.updatedAt.toISOString() !== input.expectedUpdatedAt) {
      throw new AppError(409, "PRICE_CHANGED", "예약 내용이나 변경 금액이 달라졌습니다. 요금을 다시 확인해 주세요.");
    }
    const schedule = {
      visitDate: input.visitDate, meetTime: input.meetTime, expectedEndTime: price.expectedEndTime,
      totalPriceKrw: price.totalPriceKrw, surchargeKrw: price.surchargeKrw, fee, delta,
    };
    if (delta > 0) {
      const initial = await tx.payment.findFirst({ where: { reservationId: id, purpose: "BOOKING", kind: "CHARGE" }, select: { provider: true } });
      if (initial?.provider === "toss") return { value: await prepareCheckout(tx, actor, row, "RESCHEDULE", delta, schedule) };
      await mockCharge(tx, row, delta, "RESCHEDULE", id + ":change:" + row.updatedAt.getTime());
    }
    return startRefund(tx, actor, row, Math.max(0, -delta), { kind: "change", schedule }, finalizeRefundAction);
  });
  if ("job" in result && result.job) return settleTossRefund(actor, result.job, finalizeRefundAction, slim);
  return result.value;
}



export async function recoverRefund(actor: Actor, id: string) {
  if (actor.role === "MANAGER") throw forbidden();
  await ownedReservation(db, actor, id);
  const job = await db.tossRefund.findUnique({ where: { reservationId: id } });
  if (!job) throw new AppError(404, "REFUND_ORDER", "확인 중인 환불이 없습니다.");
  return settleTossRefund(actor, job, finalizeRefundAction, slim);
}
