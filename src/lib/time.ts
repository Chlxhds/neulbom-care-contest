const koreanDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
const koreanClock = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const koreanLongDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "short",
});
export const MINUTE = 60_000;
export const HOUR = MINUTE * 60;
export const DAY = HOUR * 24;

export function dateKey(date = new Date()): string {
  const parts = koreanDate.formatToParts(date);
  const part = (name: string) => parts.find(item => item.type === name)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}

export function dateLabel(date: string | Date) {
  const instant = typeof date === "string" && date.length === 10 ? kstInstant(date, "12:00") : new Date(date);
  return koreanLongDate.format(instant);
}

export function clockLabel(instant: string | Date) {
  return koreanClock.format(new Date(instant));
}

export function kstInstant(visitDate: string, time: string) {
  return new Date(visitDate + "T" + time + ":00+09:00");
}

export function dateColumn(visitDate: string) {
  return new Date(visitDate + "T00:00:00.000Z");
}

export function addDays(instant: Date, days: number) {
  return new Date(instant.getTime() + days * DAY);
}

export function monthBounds(now: Date) {
  const first = dateKey(now).slice(0, 7) + "-01";
  const next = dateColumn(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return {
    from: kstInstant(first, "00:00"),
    to: kstInstant(next.toISOString().slice(0, 10), "00:00"),
  };
}
