import type { Prisma, Reservation } from "@prisma/client";
import { z } from "zod";
import { addDays, dateColumn, kstInstant, MINUTE } from "@/lib/time";
import { scheduleSchema } from "@/lib/validation";
import { requireTransition } from "./reservation-state";

export const rescheduleSnapshot = scheduleSchema.extend({
  totalPriceKrw: z.number().int().nonnegative(),
  surchargeKrw: z.number().int().nonnegative(),
  expectedEndTime: z.string(),
  fee: z.number().int().nonnegative(),
  delta: z.number().int(),
});
export type RescheduleSnapshot = z.output<typeof rescheduleSnapshot>;

export async function applyReschedule(tx: Prisma.TransactionClient, row: Reservation, snapshot: RescheduleSnapshot) {
  const { visitDate, meetTime, expectedEndTime, totalPriceKrw, surchargeKrw, fee } = snapshot;
  const status = row.status === "ASSIGNED" ? "REQUESTED" : row.status;
  if (row.status === "ASSIGNED") requireTransition(row.status, status);
  const startsAt = kstInstant(visitDate, meetTime);
  const endsAt = new Date(+startsAt + row.durationMinutes * MINUTE);
  const updated = await tx.reservation.update({ where: { id: row.id }, data: {
    status, meetTime, expectedEndTime, startsAt, endsAt, visitDate: dateColumn(visitDate),
    totalPriceKrw, surchargeKrw, managerId: null, assignmentAcceptedAt: null,
    changeFeeKrw: { increment: fee }, sensitiveExpiresAt: addDays(endsAt, 90),
  } });
  await tx.guardianShare.updateMany({ where: { reservationId: row.id }, data: { expiresAt: addDays(endsAt, 7) } });
  return updated;
}
