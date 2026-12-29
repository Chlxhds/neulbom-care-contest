import Holidays from "date-holidays";
import { clockLabel, dateColumn, kstInstant, MINUTE } from "@/lib/time";

const calendar = new Holidays("KR");
const holidays = new Map<number, Set<string>>();

export function isKoreanHoliday(visitDate: string) {
  const extra = (process.env.EXTRA_KOREAN_HOLIDAYS ?? "").split(",").map(date => date.trim());
  if (extra.includes(visitDate)) return true;
  const year = Number(visitDate.slice(0, 4));
  if (!holidays.has(year)) {
    holidays.set(year, new Set(calendar.getHolidays(year)
      .filter(holiday => holiday.type === "public").map(holiday => holiday.date.slice(0, 10))));
  }
  return holidays.get(year)?.has(visitDate) ?? false;
}

export type PriceInput = {
  visitDate: string;
  meetTime: string;
  durationMinutes: number;
  basePriceKrw: number;
  pickupFeeKrw: number;
  discountKrw?: number;
};

export function calculatePrice(input: PriceInput) {
  const { visitDate, meetTime, durationMinutes, basePriceKrw, pickupFeeKrw } = input;
  const weekday = dateColumn(visitDate).getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  const holiday = isKoreanHoliday(visitDate);
  const afterHours = meetTime < "07:30" || meetTime > "19:00";
  const surchargeKrw = weekend || holiday || afterHours ? Math.round(basePriceKrw * 0.003) * 100 : 0;
  const subtotalKrw = basePriceKrw + pickupFeeKrw + surchargeKrw;
  const discountKrw = Math.min(subtotalKrw, Math.max(0, input.discountKrw ?? 0));
  const startsAt = kstInstant(visitDate, meetTime);
  const endsAt = new Date(startsAt.getTime() + durationMinutes * MINUTE);
  return {
    basePriceKrw, pickupFeeKrw, discountKrw, durationMinutes, surchargeKrw,
    totalPriceKrw: subtotalKrw - discountKrw, startsAt, endsAt,
    expectedEndTime: clockLabel(endsAt),
    surchargeReasons: [
      ...(weekend ? ["주말"] : []), ...(holiday ? ["공휴일"] : []), ...(afterHours ? ["이른 아침·야간"] : []),
    ],
  };
}

export function calculateOvertime(endsAt: Date, actualEnd: Date, extra30MinPriceKrw: number) {
  const minutesOver = (actualEnd.getTime() - endsAt.getTime()) / MINUTE;
  return minutesOver < 15 ? 0 : Math.ceil(minutesOver / 30) * extra30MinPriceKrw;
}
