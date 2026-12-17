/**
 * Calendar days are local "YYYY-MM-DD" strings: the day the user lived, not a
 * timestamp. All arithmetic goes through a UTC day number so it never drifts
 * across DST or time zones.
 */
export type Day = string;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export function isDay(value: unknown): value is Day {
  return typeof value === "string" && DAY_RE.test(value);
}

export function dayToNumber(day: Day): number {
  if (!isDay(day)) throw new Error(`Invalid day: ${String(day)}`);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function numberToDay(n: number): Day {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(day: Day, n: number): Day {
  return numberToDay(dayToNumber(day) + n);
}

/** Inclusive count of days from `from` to `to` (0 when `to` is before `from`). */
export function daysBetweenInclusive(from: Day, to: Day): number {
  return Math.max(0, dayToNumber(to) - dayToNumber(from) + 1);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: Day): number {
  const js = new Date(dayToNumber(day) * MS_PER_DAY).getUTCDay();
  return js === 0 ? 7 : js;
}

/** Monday of the ISO week containing `day`. */
export function weekStart(day: Day): Day {
  return addDays(day, 1 - isoWeekday(day));
}

export function compareDays(a: Day, b: Day): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minDay(a: Day, b: Day): Day {
  return a <= b ? a : b;
}

export function maxDay(a: Day, b: Day): Day {
  return a >= b ? a : b;
}

/** The local calendar day for an instant in a given IANA time zone. */
export function localDay(instant: Date | number, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(typeof instant === "number" ? new Date(instant) : instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Every day from `from` to `to`, inclusive. */
export function eachDay(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let n = dayToNumber(from), end = dayToNumber(to); n <= end; n++) out.push(numberToDay(n));
  return out;
}
