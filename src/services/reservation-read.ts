import type { Prisma, ReservationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { forbidden, notFound } from "@/lib/errors";
import { maskPhone } from "@/lib/display";
import { unseal } from "@/lib/security";
import type { Actor } from "./auth";

export const changeable: ReservationStatus[] = ["PENDING_PAYMENT", "REQUESTED", "ASSIGNED"];

export function assertOwn(actor: Actor, reservation: { customerId: string; managerId: string | null }) {
  if (actor.role === "ADMIN") return;
  if (actor.role === "CUSTOMER" && reservation.customerId === actor.id) return;
  if (actor.role === "MANAGER" && actor.managerId && reservation.managerId === actor.managerId) return;
  throw forbidden();
}

export async function ownedReservation(tx: Prisma.TransactionClient, actor: Actor, id: string) {
  const reservation = await tx.reservation.findUnique({ where: { id } });
  if (!reservation) throw notFound();
  assertOwn(actor, reservation);
  return reservation;
}

const listInclude = {
  servicePackage: { select: { name: true } },
  pickupOption: { select: { name: true } },
  manager: { select: { user: { select: { name: true } } } },
} satisfies Prisma.ReservationInclude;

export async function reservationList(actor: Actor) {
  if (actor.role === "MANAGER" && !actor.managerId) return [];
  const where = actor.role === "CUSTOMER" ? { customerId: actor.id } :
    actor.role === "MANAGER" ? { managerId: actor.managerId } : {};
  const reservations = await db.reservation.findMany({
    where, include: listInclude, orderBy: [{ startsAt: "desc" }, { id: "desc" }],
  });
  return reservations.map(card);
}

function card(row: Prisma.ReservationGetPayload<{ include: typeof listInclude }>) {
  return {
    id: row.id, reservationCode: row.reservationCode, status: row.status, paymentStatus: row.paymentStatus,
    serviceName: row.servicePackage.name, pickupName: row.pickupOption.name, managerName: row.manager?.user.name ?? null,
    date: row.visitDate.toISOString().slice(0, 10), meetTime: row.meetTime, expectedEndTime: row.expectedEndTime,
    startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), patientName: row.patientName,
    guardianName: row.guardianName, totalPriceKrw: row.totalPriceKrw, extraTimeFeeKrw: row.extraTimeFeeKrw,
    languagePreference: row.languagePreference, accepted: row.assignmentAcceptedAt !== null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function reservationDetail(actor: Actor, id: string) {
  const now = new Date();
  const row = await db.reservation.findUnique({
    where: { id },
    include: {
      ...listInclude,
      timeline: { orderBy: { createdAt: "asc" } },
      report: true, review: true,
      tossRefund: { select: { reservationId: true } },
      tossOrders: { where: { state: "CONFIRMING" }, select: { id: true }, take: 1 },
      payments: { select: { kind: true, amountKrw: true, purpose: true }, orderBy: { createdAt: "asc" } },
      share: { select: { expiresAt: true } },
      attachments: { where: { expiresAt: { gt: now } }, select: { id: true, createdAt: true } },
    },
  });
  if (!row) throw notFound();
  assertOwn(actor, row);
  const accepted = row.assignmentAcceptedAt !== null;
  const sensitive = !row.sensitivePurgedAt && !!row.sensitiveExpiresAt && row.sensitiveExpiresAt > now;
  const managerCanSeeDetails = actor.role !== "MANAGER" || accepted;
  const showSensitive = sensitive && managerCanSeeDetails;
  const report = row.report;
  const reportText = (field: "summaryText" | "nextAppointmentNote" | "pharmacyNote" | "safetyCheckNote") =>
    showSensitive && report ? unseal(report[field], id + ":" + field) : null;
  return {
    ...card(row),
    guardianPhone: actor.role === "MANAGER" && accepted ? row.guardianPhone : maskPhone(row.guardianPhone),
    patientAgeGroup: managerCanSeeDetails ? row.patientAgeGroup : null,
    memo: showSensitive ? unseal(row.memo, id + ":memo") : null,
    wheelchairNeeded: showSensitive && row.wheelchairNeeded,
    fastingCheckNeeded: showSensitive && row.fastingCheckNeeded,
    refundPending: !!row.tossRefund,
    paymentConfirming: row.tossOrders.length > 0,
    shareActive: !!row.share && row.share.expiresAt > now,
    basePriceKrw: row.basePriceKrw, pickupFeeKrw: row.pickupFeeKrw, surchargeKrw: row.surchargeKrw,
    discountKrw: row.discountKrw, cancelFeeKrw: row.cancelFeeKrw, changeFeeKrw: row.changeFeeKrw,
    extra30MinPriceKrw: row.extra30MinPriceKrw, durationMinutes: row.durationMinutes,
    actualEndedAt: row.actualEndedAt?.toISOString() ?? null,
    cancelReason: row.cancelReason, cancelledAt: row.cancelledAt?.toISOString() ?? null,
    extraPaid: row.payments.some(payment => payment.purpose === "OVERTIME" && payment.kind === "CHARGE"),
    paidNetKrw: row.payments.reduce((net, payment) => net + payment.amountKrw * (payment.kind === "CHARGE" ? 1 : -1), 0),
    timeline: row.timeline.filter(event => actor.role !== "CUSTOMER" || event.isVisibleToGuardian).map(event => ({
      id: event.id, stepKey: event.stepKey, title: event.title, message: event.message,
      note: showSensitive ? unseal(event.note, id + ":" + event.stepKey) : null,
      createdAt: event.createdAt.toISOString(),
    })),
    report: report ? {
      expired: !showSensitive, createdAt: report.createdAt.toISOString(), sentToGuardianAt: report.sentToGuardianAt?.toISOString() ?? null,
      summaryText: reportText("summaryText"), nextAppointmentNote: reportText("nextAppointmentNote"),
      pharmacyNote: reportText("pharmacyNote"), safetyCheckNote: reportText("safetyCheckNote"),
    } : null,
    review: row.review ? { rating: row.review.rating, content: row.review.content } : null,
    attachments: managerCanSeeDetails ? row.attachments.map(file => ({ id: file.id, createdAt: file.createdAt.toISOString() })) : [],
  };
}

export type ReservationCard = Awaited<ReturnType<typeof reservationList>>[number];
export type ReservationDetail = Awaited<ReturnType<typeof reservationDetail>>;

export async function audit(tx: Prisma.TransactionClient, actor: Actor, action: string, targetId: string, metadata: Prisma.InputJsonObject = {}) {
  await tx.auditLog.create({ data: { actorId: actor.id, action, targetId, metadata } });
}


