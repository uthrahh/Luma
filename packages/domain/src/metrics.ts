import type { Day } from "./dates";

export type MetricDirection = "higher_better" | "lower_better";
/** How a day's entries combine: water adds up over the day, weight takes the latest reading. */
export type MetricAggregation = "sum" | "last" | "max" | "min" | "avg";

export interface MetricEntry {
  day: Day;
  value: number;
  /** Instant the value was recorded (ms UTC); orders entries within a day. */
  at: number;
}

export function dailyValue(entries: readonly MetricEntry[], day: Day, aggregation: MetricAggregation): number | null {
  const today = entries.filter((e) => e.day === day);
  if (today.length === 0) return null;
  const values = today.map((e) => e.value);
  switch (aggregation) {
    case "sum":
      return values.reduce((a, b) => a + b, 0);
    case "last":
      return [...today].sort((a, b) => a.at - b.at).at(-1)!.value;
    case "max":
      return Math.max(...values);
    case "min":
      return Math.min(...values);
    case "avg":
      return values.reduce((a, b) => a + b, 0) / values.length;
  }
}

/** The latest recorded value overall (for balances, weight, totals). */
export function latestValue(entries: readonly MetricEntry[]): number | null {
  if (entries.length === 0) return null;
  return entries.reduce((a, b) => (b.at > a.at ? b : a)).value;
}

export interface MetricGoal {
  baseline: number;
  target: number;
  direction: MetricDirection;
}

/**
 * Progress from baseline towards target, clamped to 0–1. Works for both
 * directions: saving up (0 → 50 000) and paying down (2 00 000 → 0).
 */
export function metricProgress(current: number | null, goal: MetricGoal): number | null {
  if (current === null) return null;
  const { baseline, target, direction } = goal;
  if (baseline === target) {
    const reached = direction === "higher_better" ? current >= target : current <= target;
    return reached ? 1 : 0;
  }
  const raw = (current - baseline) / (target - baseline);
  return Math.min(1, Math.max(0, raw));
}

/** Whether a single day's value meets a daily target (water ≥ 3000 ml, screen time ≤ 180 min). */
export function meetsDailyTarget(value: number | null, target: number, direction: MetricDirection): boolean {
  if (value === null) return false;
  return direction === "higher_better" ? value >= target : value <= target;
}
