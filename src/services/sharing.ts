import { randomBytes } from "node:crypto";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden, notFound } from "@/lib/errors";
import { equal, mac, sha256 } from "@/lib/security";
import { addDays } from "@/lib/time";
import { tokenSchema } from "@/lib/validation";
import type { Actor } from "./auth";
import { ownedReservation } from "./reservation-read";

export function createShare(actor: Actor, id: string) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    const expiresAt = addDays(row.actualEndedAt ?? row.endsAt, 7);
    if (["PENDING_PAYMENT", "CANCELLED", "REFUNDED"].includes(row.status) || expiresAt <= new Date()) {
      throw new AppError(409, "SHARE_UNAVAILABLE", "현재 이 예약의 공유 링크를 만들 수 없습니다.");
    }
    const random = randomBytes(24).toString("base64url");
    const token = random + "." + mac("share:" + random);
    const data = { tokenHash: sha256(token), expiresAt };
    await tx.guardianShare.upsert({ where: { reservationId: id }, create: { reservationId: id, ...data }, update: data });
    return { path: "/share/" + token, expiresAt: expiresAt.toISOString() };
  });
}

export function revokeShare(actor: Actor, id: string) {
  if (actor.role !== "CUSTOMER") throw forbidden();
  return atomic(async tx => {
    await ownedReservation(tx, actor, id);
    await tx.guardianShare.deleteMany({ where: { reservationId: id } });
    return { ok: true };
  });
}

export async function sharedTimeline(token: string) {
  if (!tokenSchema.safeParse(token).success) throw notFound();
  const [random, signature] = token.split(".");
  if (!equal(signature, mac("share:" + random))) throw notFound();
  const share = await db.guardianShare.findUnique({
    where: { tokenHash: sha256(token) },
    select: { expiresAt: true, reservation: { select: {
      status: true, timeline: { where: { isVisibleToGuardian: true }, orderBy: { createdAt: "asc" }, select: {
        id: true, stepKey: true, title: true, message: true, createdAt: true,
      } },
    } } },
  });
  if (!share || share.expiresAt <= new Date() || ["CANCELLED", "REFUNDED"].includes(share.reservation.status)) throw notFound();
  return {
    status: share.reservation.status, expiresAt: share.expiresAt.toISOString(),
    timeline: share.reservation.timeline.map(event => ({ ...event, note: null, createdAt: event.createdAt.toISOString() })),
  };
}

export type SharedTimeline = Awaited<ReturnType<typeof sharedTimeline>>;
