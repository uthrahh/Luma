import { type Day, addDays, maxDay, weekStart } from "./dates";
import { type Schedule, isScheduledOn, opportunities } from "./schedule";

/** How a habit was done on a day. `minimum` is the ADHD-friendly "tiny version": it counts, at half credit. */
export type HabitStatus = "done" | "minimum" | "skipped" | "missed";

export interface HabitLog {
  day: Day;
  status: HabitStatus;
}

/** Credit for the minimum version. Done = 1, minimum = 0.5, skipped is excused, missed = 0. */
export const MINIMUM_CREDIT = 0.5;

export function credit(status: HabitStatus): number {
  if (status === "done") return 1;
  if (status === "minimum") return MINIMUM_CREDIT;
  return 0;
}

function indexByDay(logs: readonly HabitLog[]): Map<Day, HabitStatus> {
  const map = new Map<Day, HabitStatus>();
  for (const log of logs) map.set(log.day, log.status);
  return map;
}

export interface AdherenceInput {
  schedule: Schedule;
  logs: readonly HabitLog[];
  /** The habit doesn't count before it was created. */
  startDay: Day;
  today: Day;
  /** Default 28 days, the window used for goal progress. */
  windowDays?: number;
  /**
   * Today is still in progress: if it has no log yet it is left out rather
   * than counted as a miss.
   */
  todayInProgress?: boolean;
}

/**
 * Share of expected completions achieved over the window, 0–1.
 * Skipped days are excused (removed from the denominator). Returns null when
 * nothing was expected yet, so a brand-new habit doesn't drag progress to 0.
 */
export function adherence(input: AdherenceInput): number | null {
  const { schedule, logs, startDay, today, windowDays = 28, todayInProgress = true } = input;
  const byDay = indexByDay(logs);
  const from = maxDay(addDays(today, -(windowDays - 1)), startDay);
  const to = todayInProgress && !byDay.has(today) ? addDays(today, -1) : today;
  if (to < from) return null;

  let earned = 0;
  let excused = 0;
  for (const [day, status] of byDay) {
    if (day < from || day > to) continue;
    if (status === "skipped") {
      if (schedule.type !== "times_per_week" && isScheduledOn(schedule, day)) excused += 1;
      continue;
    }
    earned += credit(status);
  }

  let expected = opportunities(schedule, from, to);
  if (schedule.type === "times_per_week") expected = Math.max(0, expected - excused * (schedule.times / 7));
  else expected = Math.max(0, expected - excused);
  if (expected <= 0) return null;
  return Math.min(1, earned / expected);
}

export interface StreakResult {
  /** Days (or weeks, for N×/week) in the current unbroken chain. */
  current: number;
  longest: number;
  /** The habit was missed on the last due occasion; one more miss breaks the chain. */
  atRisk: boolean;
  unit: "days" | "weeks";
}

/**
 * Never-miss-twice streak. One missed due day doesn't break the chain (it shows
 * as "at risk"); two misses in a row do. Skipped days are neutral. Today counts
 * once logged and is never a miss while it's still in progress.
 */
export function streak(schedule: Schedule, logs: readonly HabitLog[], startDay: Day, today: Day): StreakResult {
  if (schedule.type === "times_per_week") return weeklyStreak(schedule.times, logs, startDay, today);

  const byDay = indexByDay(logs);
  let current = 0;
  let longest = 0;
  let consecutiveMisses = 0;

  for (let day = startDay; day <= today; day = addDays(day, 1)) {
    if (!isScheduledOn(schedule, day)) continue;
    const status = byDay.get(day);
    if (day === today && status === undefined) break;
    if (status === "done" || status === "minimum") {
      current += 1;
      consecutiveMisses = 0;
      longest = Math.max(longest, current);
    } else if (status === "skipped") {
      continue;
    } else {
      consecutiveMisses += 1;
      if (consecutiveMisses >= 2) current = 0;
    }
  }
  return { current, longest, atRisk: consecutiveMisses === 1, unit: "days" };
}

function weeklyStreak(times: number, logs: readonly HabitLog[], startDay: Day, today: Day): StreakResult {
  const byDay = indexByDay(logs);
  let current = 0;
  let longest = 0;
  let consecutiveMisses = 0;
  const thisWeek = weekStart(today);

  for (let week = weekStart(startDay); week <= thisWeek; week = addDays(week, 7)) {
    let count = 0;
    for (let i = 0; i < 7; i++) {
      const status = byDay.get(addDays(week, i));
      if (status === "done" || status === "minimum") count += 1;
    }
    const met = count >= times;
    if (week === thisWeek && !met) break;
    if (met) {
      current += 1;
      consecutiveMisses = 0;
      longest = Math.max(longest, current);
    } else {
      consecutiveMisses += 1;
      if (consecutiveMisses >= 2) current = 0;
    }
  }
  return { current, longest, atRisk: consecutiveMisses === 1, unit: "weeks" };
}

/** Law of 100: lifetime count of done or minimum completions. */
export function lifetimeCount(logs: readonly HabitLog[]): number {
  return logs.filter((l) => l.status === "done" || l.status === "minimum").length;
}

/** Yesterday was missed and today isn't logged yet: the never-miss-twice nudge. */
export function needsNeverMissTwiceNudge(
  schedule: Schedule,
  logs: readonly HabitLog[],
  startDay: Day,
  today: Day,
): boolean {
  if (!isScheduledOn(schedule, today)) return false;
  const byDay = indexByDay(logs);
  if (byDay.has(today)) return false;
  for (let day = addDays(today, -1); day >= startDay; day = addDays(day, -1)) {
    if (!isScheduledOn(schedule, day)) continue;
    const status = byDay.get(day);
    if (status === "skipped") continue;
    return status === undefined || status === "missed";
  }
  return false;
}
