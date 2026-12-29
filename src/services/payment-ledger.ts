import type { PaymentPurpose, Prisma, Reservation } from "@prisma/client";
import { z } from "zod";
import { atomic, db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sha256, unseal } from "@/lib/security";
import { mockPaymentRef } from "./adapters";
import type { Actor } from "./auth";
import { ownedReservation } from "./reservation-read";
import { rescheduleSnapshot } from "./reschedule";
import { refundToss } from "./toss-api";

export async function mockCharge(tx: Prisma.TransactionClient, reservation: Reservation, amountKrw: number, purpose: PaymentPurpose, key: string) {
  if (amountKrw <= 0) return;
  await tx.payment.create({ data: {
    reservationId: reservation.id, amountKrw, kind: "CHARGE", purpose, idempotencyKey: key,
    provider: "mock", providerRef: mockPaymentRef("charge", key),
  } });
}

const refundPartSchema = z.object({
  chargeId: z.string(), provider: z.enum(["toss", "mock"]), chargeRef: z.string(), amountKrw: z.number().int().positive(),
});
type RefundPart = z.output<typeof refundPartSchema>;
type Receipt = RefundPart & { key: string; providerRef: string };
export const refundPlanSchema = z.object({
  parts: z.array(refundPartSchema),
  action: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("cancel"), fee: z.number(), amount: z.number(), reason: z.string(), cancelledAt: z.iso.datetime() }),
    z.object({ kind: z.literal("change"), schedule: rescheduleSnapshot }),
  ]),
});
type Plan = z.output<typeof refundPlanSchema>;
type Finalize<T> = (tx: Prisma.TransactionClient, actor: Actor, row: Reservation, action: Plan["action"]) => Promise<T>;

export async function refundParts(tx: Prisma.TransactionClient, reservationId: string, amountKrw: number): Promise<RefundPart[]> {
  if (!amountKrw) return [];
  const charges = await tx.payment.findMany({
    where: { reservationId, kind: "CHARGE" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { refunds: true },
  });
  const parts: RefundPart[] = [];
  let remaining = amountKrw;
  for (const original of charges) {
    const refundable = original.amountKrw - original.refunds.reduce((sum, item) => sum + item.amountKrw, 0);
    const amount = Math.min(remaining, refundable);
    if (amount <= 0) continue;
    if (original.provider !== "mock" && original.provider !== "toss") {
      throw new AppError(409, "PAYMENT_PROVIDER", "원 결제 수단을 확인해 주세요.");
    }
    parts.push({ chargeId: original.id, provider: original.provider, chargeRef: original.providerRef, amountKrw: amount });
    remaining -= amount;
    if (!remaining) return parts;
  }
  throw new AppError(409, "REFUND_BALANCE", "환불 가능한 결제 금액을 확인해 주세요.");
}

function keyFor(batchKey: string, part: RefundPart) {
  return sha256("reservation-refund:" + batchKey + ":" + part.chargeId);
}

function purposeFor(action: Plan["action"]): PaymentPurpose {
  return action.kind === "cancel" ? "CANCELLATION" : "RESCHEDULE";
}

async function recordReceipts(tx: Prisma.TransactionClient, reservationId: string, receipts: Receipt[], purpose: PaymentPurpose) {
  if (!receipts.length) return;
  await tx.payment.createMany({ data: receipts.map(receipt => ({
    reservationId, kind: "REFUND", purpose, amountKrw: receipt.amountKrw, idempotencyKey: receipt.key,
    provider: receipt.provider, providerRef: receipt.providerRef, originalChargeId: receipt.chargeId,
  })) });
}

export async function startRefund<T>(
  tx: Prisma.TransactionClient, actor: Actor, row: Reservation, amountKrw: number, action: Plan["action"], finalize: Finalize<T>,
) {
  const parts = await refundParts(tx, row.id, amountKrw);
  if (parts.some(part => part.provider === "toss")) {
    const job = await tx.tossRefund.create({ data: { reservationId: row.id, plan: { action, parts } } });
    return { job };
  }
  const receipts = parts.map(part => {
    const key = keyFor(row.id + ":" + row.updatedAt.toISOString(), part);
    return { ...part, key, providerRef: mockPaymentRef("refund", key) };
  });
  await recordReceipts(tx, row.id, receipts, purposeFor(action));
  return { value: await finalize(tx, actor, row, action) };
}

export async function settleTossRefund<T>(
  actor: Actor, job: { reservationId: string; idempotencyKey: string; plan: Prisma.JsonValue },
  finalize: Finalize<T>, currentResult: (row: Reservation) => T,
) {
  const { parts, action } = refundPlanSchema.parse(job.plan);
  const receipts: Receipt[] = [];
  for (const part of parts) {
    const key = keyFor(job.idempotencyKey, part);
    if (part.provider === "mock") {
      receipts.push({ ...part, key, providerRef: mockPaymentRef("refund", key) });
      continue;
    }
    const order = await db.tossOrder.findFirst({ where: { id: part.chargeRef, reservationId: job.reservationId, state: "DONE" } });
    if (!order?.paymentKey) throw new AppError(409, "PAYMENT_PROVIDER", "원 결제 승인을 확인해 주세요.");
    const paymentKey = unseal(order.paymentKey, order.id + ":toss") ?? "";
    const receipt = await refundToss({
      paymentKey, amountKrw: part.amountKrw, idempotencyKey: key, reason: action.kind === "cancel" ? action.reason : "일정 변경",
    });
    if (receipt.amountKrw !== part.amountKrw) throw new AppError(502, "REFUND_AMOUNT", "환불 금액을 확인할 수 없습니다.");
    receipts.push({ ...part, key, providerRef: receipt.providerRef });
  }
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, job.reservationId);
    const pending = await tx.tossRefund.findUnique({ where: { reservationId: row.id } });
    if (pending?.idempotencyKey !== job.idempotencyKey) return currentResult(row);
    await recordReceipts(tx, row.id, receipts, purposeFor(action));
    const changed = await finalize(tx, actor, row, action);
    await tx.tossRefund.delete({ where: { reservationId: row.id } });
    return changed;
  });
}
