import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { kstInstant } from "@/lib/time";
import { calculatePrice } from "./pricing";

export function catalog() {
  return Promise.all([
    db.servicePackage.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] }),
    db.pickupOption.findMany({ where: { isActive: true }, orderBy: { extraFeeKrw: "asc" } }),
    db.managerProfile.findMany({ where: { isActive: true, licenseVerified: true }, select: {
      id: true, headline: true, yearsExperience: true, languages: true, availableAreas: true, bio: true,
      ratingAvg: true, completedCount: true, user: { select: { name: true } },
    } }),
  ]).then(([packages, pickups, managers]) => ({ packages, pickups, managers }));
}

export function assertFuture(visitDate: string, meetTime: string) {
  if (kstInstant(visitDate, meetTime) <= new Date()) {
    throw new AppError(400, "PAST_VISIT", "현재보다 이후의 만남 일시를 선택해 주세요.");
  }
}

export async function quoteFor(
  { serviceSlug, pickupSlug, visitDate, meetTime }: {
    serviceSlug: string; pickupSlug: string; visitDate: string; meetTime: string;
  },
  tx: Prisma.TransactionClient = db,
) {
  assertFuture(visitDate, meetTime);
  const [service, pickup] = await Promise.all([
    tx.servicePackage.findFirst({ where: { slug: serviceSlug, isActive: true } }),
    tx.pickupOption.findFirst({ where: { slug: pickupSlug, isActive: true } }),
  ]);
  if (!service || !pickup) throw new AppError(400, "INACTIVE_CATALOG", "선택하신 코스나 만남 장소를 다시 확인해 주세요.");
  const quote = calculatePrice({
    ...service, pickupFeeKrw: pickup.extraFeeKrw, visitDate, meetTime,
  });
  return { quote, service, pickup };
}
