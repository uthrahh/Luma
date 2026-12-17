import { type Day, addDays, daysBetweenInclusive, eachDay, isoWeekday, maxDay, minDay, weekStart } from "./dates";

export type Schedule =
  | { type: "daily" }
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  | { type: "weekdays"; days: readonly number[] }
  | { type: "times_per_week"; times: number };

/** Whether a habit is due on this day. N×/week habits can be done any day. */
export function isScheduledOn(schedule: Schedule, day: Day): boolean {
  switch (schedule.type) {
    case "daily":
      return true;
    case "weekdays":
      return schedule.days.includes(isoWeekday(day));
    case "times_per_week":
      return true;
  }
}

/**
 * How many completions the schedule expects between `from` and `to` inclusive.
 * N×/week habits expect N per ISO week, prorated for weeks the range only
 * partly covers, so a new habit isn't penalised for days before it existed.
 */
export function opportunities(schedule: Schedule, from: Day, to: Day): number {
  if (to < from) return 0;
  if (schedule.type === "daily") return daysBetweenInclusive(from, to);
  if (schedule.type === "weekdays") return eachDay(from, to).filter((d) => isScheduledOn(schedule, d)).length;

  let total = 0;
  for (let week = weekStart(from); week <= to; week = addDays(week, 7)) {
    const covered = daysBetweenInclusive(maxDay(week, from), minDay(addDays(week, 6), to));
    total += (schedule.times * covered) / 7;
  }
  return total;
}
