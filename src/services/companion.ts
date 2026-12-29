import type { z } from "zod";
import { atomic } from "@/lib/db";
import { AppError, forbidden } from "@/lib/errors";
import { seal } from "@/lib/security";
import { STEPS } from "@/lib/steps";
import { addDays } from "@/lib/time";
import type { reportSchema, timelineSchema, reviewSchema } from "@/lib/validation";
import type { Actor } from "./auth";
import { queueNotification } from "./notification-outbox";
import { assertPaymentIdle } from "./payment-state";
import { calculateOvertime } from "./pricing";
import { reportWarnings } from "./report-guardrail";
import { audit, ownedReservation } from "./reservation-read";
import { requireTransition } from "./reservation-state";

export function updateTimeline(actor: Actor, id: string, { stepKey, note }: z.output<typeof timelineSchema>) {
  if (actor.role !== "MANAGER" || !actor.managerId) throw forbidden();
  const managerId = actor.managerId;
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    await assertPaymentIdle(tx, id);
    const events = await tx.timelineEvent.findMany({ where: { reservationId: id }, select: { stepKey: true } });
    if (events.some(event => event.stepKey === stepKey)) return { status: row.status, repeated: true };
    const next = STEPS[events.length];
    if (!next || next.key !== stepKey || !row.assignmentAcceptedAt) {
      throw new AppError(409, "TIMELINE_ORDER", "배정을 수락하고 앞 단계부터 차례로 저장해 주세요.");
    }
    if (stepKey === "MEETING_DONE") requireTransition(row.status, "IN_PROGRESS");
    else if (row.status !== "IN_PROGRESS") throw new AppError(409, "INVALID_TRANSITION", "동행 진행 중에만 기록할 수 있습니다.");
    if (stepKey === "ESCORT_DONE") requireTransition(row.status, "COMPLETED");
    const now = new Date();
    const last = stepKey === "ESCORT_DONE";
    await tx.timelineEvent.create({ data: {
      reservationId: id, actorId: actor.id, stepKey,
      title: next.title, message: next.message, note: note ? seal(note, id + ":" + stepKey) : null,
    } });
    const status = last ? "COMPLETED" : "IN_PROGRESS";
    await tx.reservation.update({ where: { id }, data: {
      status, ...(last ? {
        actualEndedAt: now, sensitiveExpiresAt: addDays(now, 90),
        extraTimeFeeKrw: calculateOvertime(row.endsAt, now, row.extra30MinPriceKrw),
      } : {}),
    } });
    if (last) {
      await tx.managerProfile.update({ where: { id: managerId }, data: { completedCount: { increment: 1 } } });
      await tx.guardianShare.updateMany({ where: { reservationId: id }, data: { expiresAt: addDays(now, 7) } });
    }
    await queueNotification(tx, row, "TIMELINE", id + ":" + stepKey);
    await audit(tx, actor, "TIMELINE", id, { stepKey });
    return { status };
  });
}

export function saveReport(actor: Actor, id: string, input: z.output<typeof reportSchema>) {
  if (actor.role !== "MANAGER" || !actor.managerId) throw forbidden();
  const managerId = actor.managerId;
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    if (row.status !== "COMPLETED") {
      throw new AppError(409, "INVALID_TRANSITION", "동행을 마친 후에 요약을 작성할 수 있습니다.");
    }
    if (!row.sensitiveExpiresAt || row.sensitiveExpiresAt <= new Date() || row.sensitivePurgedAt) {
      throw new AppError(410, "RETENTION_EXPIRED", "요약 보관 기간이 종료되었습니다.");
    }
    const { confirmedWarnings, ...notes } = input;
    const warnings = reportWarnings(Object.values(notes));
    if (warnings.some(label => !confirmedWarnings?.includes(label))) {
      throw new AppError(422, "REPORT_WARNINGS", "의료 판단으로 해석될 수 있는 표현을 확인해 주세요.", { warnings });
    }
    const fields = Object.fromEntries(Object.entries(notes).map(([field, value]) => [field, value ? seal(value, id + ":" + field) : null]));
    const data = { ...fields, guardrailWarnings: warnings, sentToGuardianAt: new Date() };
    await tx.companionReport.upsert({ where: { reservationId: id }, create: { reservationId: id, managerId, ...data }, update: data });
    await queueNotification(tx, row, "REPORT", id + ":report");
    await audit(tx, actor, "REPORT", id, { warningCount: warnings.length });
    return { ok: true };
  });
}

export function saveReview(actor: Actor, id: string, input: z.output<typeof reviewSchema>) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    if (row.status !== "COMPLETED") throw new AppError(409, "INVALID_TRANSITION", "동행을 마친 후에 후기를 남길 수 있습니다.");
    const previous = await tx.review.findUnique({ where: { reservationId: id } });
    if (previous && (previous.content !== input.content || previous.rating !== input.rating)) {
      throw new AppError(409, "REVIEW_EXISTS", "이미 작성한 후기가 있습니다.");
    }
    if (!previous) await tx.review.create({ data: { ...input, reservationId: id, customerId: actor.id } });
    if (row.managerId) {
      const ratings = await tx.review.aggregate({ where: { reservation: { managerId: row.managerId } }, _avg: { rating: true } });
      await tx.managerProfile.update({ where: { id: row.managerId }, data: { ratingAvg: ratings._avg.rating ?? 0 } });
    }
    return { ok: true };
  });
}


