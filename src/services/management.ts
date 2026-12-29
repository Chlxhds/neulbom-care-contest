import type { z } from "zod";
import { dateKey, kstInstant, monthBounds, addDays } from "@/lib/time";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden, notFound } from "@/lib/errors";
import type { managerSchema, packageSchema } from "@/lib/validation";
import type { Actor } from "./auth";
import { requireTransition } from "./reservation-state";
import { audit, ownedReservation } from "./reservation-read";
import { assertPaymentIdle } from "./payment-state";

export function assignManager(actor: Actor, id: string, managerId: string | null) {
  if (actor.role !== "ADMIN") throw forbidden();
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    await assertPaymentIdle(tx, id);
    if (row.status === "ASSIGNED" && row.managerId === managerId) return { status: row.status };
    if (row.status === "ASSIGNED") requireTransition(row.status, "REQUESTED");
    else requireTransition(row.status, "ASSIGNED");
    if (!managerId && row.status === "REQUESTED") return { status: row.status };
    if (managerId) {
      const manager = await tx.managerProfile.findUnique({ where: { id: managerId } });
      if (!manager?.licenseVerified || !manager.isActive || !manager.languages.includes(row.languagePreference)) {
        throw new AppError(409, "MANAGER_INELIGIBLE", "면허 확인, 활동 상태와 요청 언어가 맞는 매니저를 선택해 주세요.");
      }
      const conflict = await tx.reservation.findFirst({ where: {
        id: { not: id }, managerId, status: { in: ["ASSIGNED", "IN_PROGRESS"] },
        startsAt: { lt: row.endsAt }, endsAt: { gt: row.startsAt },
      }, select: { id: true } });
      if (conflict) throw new AppError(409, "MANAGER_BUSY", "이 매니저에게 겹치는 일정이 있습니다.");
    }
    const status = managerId ? "ASSIGNED" : "REQUESTED";
    await tx.reservation.update({ where: { id }, data: { managerId, status, assignmentAcceptedAt: null } });
    await audit(tx, actor, managerId ? "ASSIGN" : "UNASSIGN", id, { managerId });
    return { status };
  });
}

export function managerResponse(actor: Actor, id: string, accept: boolean) {
  if (actor.role !== "MANAGER" || !actor.managerId) throw forbidden();
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    await assertPaymentIdle(tx, id);
    if (row.status !== "ASSIGNED") throw new AppError(409, "INVALID_TRANSITION", "응답할 수 있는 배정이 없습니다.");
    if (accept && row.assignmentAcceptedAt) return { status: row.status };
    if (accept) {
      await tx.reservation.update({ where: { id }, data: { assignmentAcceptedAt: new Date() } });
    } else {
      requireTransition(row.status, "REQUESTED");
      await tx.reservation.update({ where: { id }, data: { managerId: null, status: "REQUESTED", assignmentAcceptedAt: null } });
    }
    await audit(tx, actor, accept ? "ACCEPT" : "DECLINE", id);
    return { status: accept ? "ASSIGNED" : "REQUESTED" };
  });
}

export async function adminOverview(actor: Actor) {
  if (actor.role !== "ADMIN") throw forbidden();
  const now = new Date();
  const start = kstInstant(dateKey(now), "00:00");
  const month = monthBounds(now);
  const [today, waiting, active, pending, paid, refunds, managers, packages, auditLogs] = await Promise.all([
    db.reservation.count({ where: { startsAt: { gte: start, lt: addDays(start, 1) } } }),
    db.reservation.count({ where: { status: "REQUESTED" } }),
    db.reservation.count({ where: { status: "IN_PROGRESS" } }),
    db.managerProfile.count({ where: { licenseVerified: false } }),
    db.payment.aggregate({ where: { kind: "CHARGE", createdAt: { gte: month.from, lt: month.to } }, _sum: { amountKrw: true } }),
    db.payment.aggregate({ where: { kind: "REFUND", createdAt: { gte: month.from, lt: month.to } }, _sum: { amountKrw: true } }),
    db.managerProfile.findMany({ select: {
      id: true, headline: true, yearsExperience: true, licenseVerified: true, isActive: true,
      languages: true, user: { select: { name: true } },
    }, orderBy: { id: "asc" } }),
    db.servicePackage.findMany({ orderBy: { sortOrder: "asc" } }),
    db.auditLog.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
      select: { id: true, action: true, targetId: true, createdAt: true, actor: { select: { name: true, role: true } } },
    }),
  ]);
  return {
    metrics: { today, waiting, active, pending, monthlyNetKrw: (paid._sum.amountKrw ?? 0) - (refunds._sum.amountKrw ?? 0) },
    managers, packages, auditLogs: auditLogs.map(log => ({ ...log, createdAt: log.createdAt.toISOString() })),
  };
}

export function updateManager(actor: Actor, id: string, input: z.output<typeof managerSchema>) {
  if (actor.role !== "ADMIN") throw forbidden();
  return atomic(async tx => {
    const manager = await tx.managerProfile.findUnique({ where: { id } });
    if (!manager) throw notFound();
    await tx.managerProfile.update({ where: { id }, data: {
      ...input, licenseVerifiedAt: input.licenseVerified ? manager.licenseVerifiedAt ?? new Date() : null,
    } });
    await audit(tx, actor, "MANAGER_STATUS", id, input);
    return { ok: true };
  });
}

export function updatePackage(actor: Actor, id: string, input: z.output<typeof packageSchema>) {
  if (actor.role !== "ADMIN") throw forbidden();
  return atomic(async tx => {
    if (!await tx.servicePackage.findUnique({ where: { id } })) throw notFound();
    await tx.servicePackage.update({ where: { id }, data: input });
    await audit(tx, actor, "PACKAGE_UPDATE", id, {
      basePriceKrw: input.basePriceKrw, extra30MinPriceKrw: input.extra30MinPriceKrw, isActive: input.isActive,
    });
    return { ok: true };
  });
}

export async function managerSettlement(actor: Actor) {
  if (actor.role !== "MANAGER" || !actor.managerId) return [];
  const rows = await db.reservation.findMany({
    where: { managerId: actor.managerId, status: "COMPLETED" }, orderBy: { startsAt: "desc" },
    select: {
      id: true, reservationCode: true, visitDate: true, basePriceKrw: true, surchargeKrw: true,
      discountKrw: true, payments: { select: { kind: true, purpose: true, amountKrw: true } },
    },
  });
  return rows.map(row => ({
    id: row.id, reservationCode: row.reservationCode, date: row.visitDate.toISOString().slice(0, 10),
    serviceKrw: row.basePriceKrw + row.surchargeKrw - row.discountKrw,
    paidOvertimeKrw: row.payments.filter(p => p.kind === "CHARGE" && p.purpose === "OVERTIME")
      .reduce((amount, p) => amount + p.amountKrw, 0),
  }));
}

export type AdminOverview = Awaited<ReturnType<typeof adminOverview>>;
export type SettlementRows = Awaited<ReturnType<typeof managerSettlement>>;

