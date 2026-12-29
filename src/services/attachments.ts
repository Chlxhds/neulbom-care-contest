import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { z } from "zod";
import { atomic, db } from "@/lib/db";
import { AppError, forbidden, notFound } from "@/lib/errors";
import { seal, unseal } from "@/lib/security";
import { addDays } from "@/lib/time";
import type { attachmentSchema } from "@/lib/validation";
import type { Actor } from "./auth";
import { audit, ownedReservation } from "./reservation-read";

export async function addAttachment(actor: Actor, id: string, input: z.output<typeof attachmentSchema>) {
  if (actor.role !== "MANAGER") throw forbidden();
  await ownedReservation(db, actor, id);
  const source = Buffer.from(input.base64, "base64");
  if (source.length > 700_000) throw new AppError(413, "FILE_SIZE", "700KB 이하 안내 사진을 선택해 주세요.");
  let optimized: Buffer;
  try {
    const image = sharp(source, { limitInputPixels: 16_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if ("image/" + metadata.format !== input.contentType || (metadata.pages ?? 1) > 1) throw new Error("FORMAT");
    optimized = await image.autoOrient().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
  } catch {
    throw new AppError(400, "INVALID_IMAGE", "안내 사진은 JPEG, PNG, WebP 형식으로 올려 주세요.");
  }
  return atomic(async tx => {
    const row = await ownedReservation(tx, actor, id);
    if (!row.assignmentAcceptedAt || !["ASSIGNED", "IN_PROGRESS"].includes(row.status)) {
      throw new AppError(409, "ATTACHMENT_STATUS", "배정을 수락한 뒤 동행 종료 전까지 안내 사진을 올릴 수 있습니다.");
    }
    const now = new Date();
    if (await tx.reservationAttachment.count({ where: { reservationId: id, expiresAt: { gt: now } } }) >= 3) {
      throw new AppError(409, "ATTACHMENT_LIMIT", "안내 사진은 최대 3장까지 올릴 수 있습니다.");
    }
    const fileId = randomUUID();
    await tx.reservationAttachment.create({ data: {
      id: fileId, reservationId: id, contentType: "image/webp", expiresAt: addDays(now, 7),
      payload: seal(optimized.toString("base64"), fileId + ":attachment"),
    } });
    await audit(tx, actor, "ATTACHMENT_ADD", id);
    return { id: fileId };
  });
}

export async function openAttachment(actor: Actor, id: string, fileId: string) {
  const row = await ownedReservation(db, actor, id);
  if (actor.role === "MANAGER" && !row.assignmentAcceptedAt) throw forbidden();
  const file = await db.reservationAttachment.findFirst({ where: { id: fileId, reservationId: id, expiresAt: { gt: new Date() } } });
  if (!file) throw notFound();
  return { contentType: file.contentType, buffer: Buffer.from(unseal(file.payload, fileId + ":attachment") ?? "", "base64") };
}

export function removeAttachment(actor: Actor, id: string, fileId: string) {
  if (actor.role === "CUSTOMER") throw forbidden();
  return atomic(async tx => {
    await ownedReservation(tx, actor, id);
    const deleted = await tx.reservationAttachment.deleteMany({ where: { id: fileId, reservationId: id } });
    if (deleted.count) await audit(tx, actor, "ATTACHMENT_REMOVE", id);
    return { ok: true };
  });
}
