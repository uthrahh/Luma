import { describe, expect, it } from "vitest";
import { addDays } from "../src/dates";
import {
  type HabitLog,
  type HabitStatus,
  adherence,
  lifetimeCount,
  needsNeverMissTwiceNudge,
  streak,
} from "../src/habits";
import { opportunities } from "../src/schedule";

const daily = { type: "daily" } as const;

/** Logs from a compact pattern: d = done, m = minimum, s = skipped, x = missed, . = nothing. */
function pattern(start: string, p: string): HabitLog[] {
  const map: Record<string, HabitStatus> = { d: "done", m: "minimum", s: "skipped", x: "missed" };
  return [...p].flatMap((c, i) => (map[c] ? [{ day: addDays(start, i), status: map[c]! }] : []));
}

describe("opportunities", () => {
  it("counts weekday schedules", () => {
    // 14–20 Dec 2026 is Mon–Sun; Mon/Wed/Fri = 3.
    expect(opportunities({ type: "weekdays", days: [1, 3, 5] }, "2026-12-14", "2026-12-20")).toBe(3);
  });

  it("prorates N×/week for partial weeks", () => {
    expect(opportunities({ type: "times_per_week", times: 3 }, "2026-12-14", "2026-12-20")).toBe(3);
    expect(opportunities({ type: "times_per_week", times: 7 }, "2026-12-17", "2026-12-20")).toBeCloseTo(4);
  });
});

describe("adherence", () => {
  it("gives full credit for done, half for minimum", () => {
    const logs = pattern("2026-12-01", "dddm");
    expect(adherence({ schedule: daily, logs, startDay: "2026-12-01", today: "2026-12-04" })).toBeCloseTo(3.5 / 4);
  });

  it("excuses skipped days", () => {
    const logs = pattern("2026-12-01", "dsd");
    expect(adherence({ schedule: daily, logs, startDay: "2026-12-01", today: "2026-12-03" })).toBe(1);
  });

  it("doesn't count today as a miss while it's in progress", () => {
    const logs = pattern("2026-12-01", "dd");
    expect(adherence({ schedule: daily, logs, startDay: "2026-12-01", today: "2026-12-03" })).toBe(1);
    expect(
      adherence({ schedule: daily, logs, startDay: "2026-12-01", today: "2026-12-03", todayInProgress: false }),
    ).toBeCloseTo(2 / 3);
  });

  it("returns null for a brand-new habit", () => {
    expect(adherence({ schedule: daily, logs: [], startDay: "2026-12-18", today: "2026-12-18" })).toBeNull();
  });

  it("only looks at the window", () => {
    const logs = pattern("2026-11-01", "x".repeat(30) + "d".repeat(28));
    expect(adherence({ schedule: daily, logs, startDay: "2026-11-01", today: addDays("2026-11-01", 57) })).toBe(1);
  });

  it("caps at 100 % when a 3×/week habit is done more often", () => {
    const logs = pattern("2026-12-14", "ddddddd");
    const schedule = { type: "times_per_week", times: 3 } as const;
    expect(adherence({ schedule, logs, startDay: "2026-12-14", today: "2026-12-20", todayInProgress: false })).toBe(1);
  });
});

describe("never-miss-twice streak", () => {
  it("survives a single miss and flags it", () => {
    const logs = pattern("2026-12-01", "dddxd");
    expect(streak(daily, logs, "2026-12-01", "2026-12-05")).toMatchObject({ current: 4, longest: 4, atRisk: false });
    expect(streak(daily, pattern("2026-12-01", "dddx"), "2026-12-01", "2026-12-04")).toMatchObject({
      current: 3,
      atRisk: true,
    });
  });

  it("breaks after two misses in a row", () => {
    const logs = pattern("2026-12-01", "dddxxdd");
    expect(streak(daily, logs, "2026-12-01", "2026-12-07")).toMatchObject({ current: 2, longest: 3 });
  });

  it("treats unlogged past days as misses but not today", () => {
    const logs = pattern("2026-12-01", "dd..d");
    expect(streak(daily, logs, "2026-12-01", "2026-12-05").current).toBe(1);
    expect(streak(daily, pattern("2026-12-01", "ddd"), "2026-12-01", "2026-12-04").current).toBe(3);
  });

  it("ignores skipped days and unscheduled weekdays", () => {
    expect(streak(daily, pattern("2026-12-01", "dsssd"), "2026-12-01", "2026-12-05").current).toBe(2);
    // Mon/Wed/Fri habit, done on each, nothing on Tue/Thu.
    const mwf = { type: "weekdays", days: [1, 3, 5] } as const;
    expect(streak(mwf, pattern("2026-12-14", "d.d.d"), "2026-12-14", "2026-12-18").current).toBe(3);
  });

  it("counts weeks for N×/week habits", () => {
    const schedule = { type: "times_per_week", times: 2 } as const;
    const logs = [
      ...pattern("2026-11-30", "d.d...."),
      ...pattern("2026-12-07", "......."),
      ...pattern("2026-12-14", "dd"),
    ];
    const result = streak(schedule, logs, "2026-11-30", "2026-12-15");
    expect(result).toMatchObject({ current: 2, unit: "weeks" });
  });
});

describe("law of 100 and nudge", () => {
  it("counts lifetime completions including minimum", () => {
    expect(lifetimeCount(pattern("2026-12-01", "dmxsd"))).toBe(3);
  });

  it("nudges after one miss when today isn't logged", () => {
    expect(needsNeverMissTwiceNudge(daily, pattern("2026-12-01", "dx"), "2026-12-01", "2026-12-03")).toBe(true);
    expect(needsNeverMissTwiceNudge(daily, pattern("2026-12-01", "dd"), "2026-12-01", "2026-12-03")).toBe(false);
    expect(needsNeverMissTwiceNudge(daily, pattern("2026-12-01", "dxd"), "2026-12-01", "2026-12-03")).toBe(false);
  });
});
