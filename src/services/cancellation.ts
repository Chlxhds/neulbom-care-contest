import { HOUR } from "@/lib/time";

export function cancellationQuote({
  startsAt, now = new Date(), basePriceKrw, totalPriceKrw, operationCancelled = false,
}: {
  startsAt: Date; now?: Date; basePriceKrw: number; totalPriceKrw: number; operationCancelled?: boolean;
}) {
  const hoursBefore = (startsAt.getTime() - now.getTime()) / HOUR;
  let fee = 0;
  if (!operationCancelled && hoursBefore < 24) {
    fee = hoursBefore >= 5 ? 15_000 : Math.max(25_000, Math.ceil(basePriceKrw * 0.3));
  }
  const cancelFeeKrw = Math.min(fee, totalPriceKrw);
  return { cancelFeeKrw, refundKrw: totalPriceKrw - cancelFeeKrw };
}
