import { describe, expect, it } from "vitest";
import { dailyValue, latestValue, meetsDailyTarget, metricProgress } from "../src/metrics";
import { pickNow } from "../src/now";
import { type RollupNode, rollup, subtreeProgress } from "../src/rollup";

describe("rollup", () => {
  const tree: RollupNode[] = [
    { id: "vision", parentId: null, status: "active" },
    { id: "career", parentId: "vision", status: "active", weight: 2 },
    { id: "health", parentId: "vision", status: "active", weight: 1 },
    { id: "apply", parentId: "career", status: "done" },
    { id: "prep", parentId: "career", status: "active" },
    { id: "hobby", parentId: "vision", status: "paused", weight: 5 },
  ];

  it("averages children by weight and skips paused nodes", () => {
    const { progress } = rollup(tree, [
      { nodeId: "prep", progress: 0.5 },
      { nodeId: "health", progress: 0.25 },
    ]);
    expect(progress.get("prep")).toBe(0.5);
    expect(progress.get("career")).toBe(0.75);
    expect(progress.get("hobby")).toBeNull();
    // (0.75 × 2 + 0.25 × 1) / 3
    expect(progress.get("vision")).toBeCloseTo(1.75 / 3);
  });

  it("lets a manual override win", () => {
    const nodes = tree.map((n) => (n.id === "career" ? { ...n, override: 0.1 } : n));
    expect(rollup(nodes).progress.get("career")).toBe(0.1);
  });

  it("treats an empty active leaf as 0 and ignores links without data", () => {
    const { progress } = rollup(
      [
        { id: "a", parentId: null, status: "active" },
        { id: "b", parentId: "a", status: "active" },
        { id: "c", parentId: "a", status: "active" },
      ],
      [{ nodeId: "c", progress: null }],
    );
    expect(progress.get("b")).toBe(0);
    expect(progress.get("c")).toBe(0);
    expect(progress.get("a")).toBe(0);
  });

  it("counts resolved problems as done", () => {
    const { progress } = rollup([
      { id: "p", parentId: null, status: "active" },
      { id: "p1", parentId: "p", status: "resolved" },
      { id: "p2", parentId: "p", status: "active" },
    ]);
    expect(progress.get("p")).toBe(0.5);
  });

  it("can show a paused node's own progress", () => {
    const nodes: RollupNode[] = [
      { id: "h", parentId: null, status: "paused" },
      { id: "h1", parentId: "h", status: "done" },
      { id: "h2", parentId: "h", status: "active" },
    ];
    expect(subtreeProgress("h", nodes)).toBe(0.5);
  });

  it("rejects cycles and missing parents", () => {
    expect(() =>
      rollup([
        { id: "a", parentId: "b", status: "active" },
        { id: "b", parentId: "a", status: "active" },
      ]),
    ).toThrow(/Cycle/);
    expect(() => rollup([{ id: "a", parentId: "ghost", status: "active" }])).toThrow(/missing parent/);
  });
});

describe("metrics", () => {
  const entries = [
    { day: "2026-12-18", value: 250, at: 1 },
    { day: "2026-12-18", value: 500, at: 3 },
    { day: "2026-12-18", value: 250, at: 2 },
    { day: "2026-12-17", value: 1000, at: 0 },
  ];

  it("aggregates a day's entries", () => {
    expect(dailyValue(entries, "2026-12-18", "sum")).toBe(1000);
    expect(dailyValue(entries, "2026-12-18", "last")).toBe(500);
    expect(dailyValue(entries, "2026-12-18", "max")).toBe(500);
    expect(dailyValue(entries, "2026-12-16", "sum")).toBeNull();
    expect(latestValue(entries)).toBe(500);
  });

  it("measures progress in both directions", () => {
    expect(metricProgress(25_000, { baseline: 0, target: 50_000, direction: "higher_better" })).toBe(0.5);
    expect(metricProgress(150_000, { baseline: 200_000, target: 0, direction: "lower_better" })).toBe(0.25);
    expect(metricProgress(-5, { baseline: 0, target: 10, direction: "higher_better" })).toBe(0);
    expect(metricProgress(null, { baseline: 0, target: 10, direction: "higher_better" })).toBeNull();
  });

  it("checks daily targets", () => {
    expect(meetsDailyTarget(3000, 3000, "higher_better")).toBe(true);
    expect(meetsDailyTarget(200, 180, "lower_better")).toBe(false);
  });
});

describe("pickNow", () => {
  const base = {
    minuteOfDay: 8 * 60,
    frog: null,
    top3: [],
    habits: [],
    dueReviews: 0,
    focusCandidates: [],
  };

  it("puts the frog first", () => {
    const result = pickNow({ ...base, frog: { id: "f", title: "Mock interview", done: false } });
    expect(result).toMatchObject({ rule: "frog", id: "f" });
  });

  it("prefers a habit anchored to now over Top 3, but Top 3 over anytime habits", () => {
    const habits = [
      { id: "any", name: "Water", anchor: "any" as const, doneToday: false, dueToday: true },
      { id: "sun", name: "Morning sunlight", anchor: "morning" as const, doneToday: false, dueToday: true },
    ];
    const top3 = [{ id: "t1", title: "Send 5 applications", done: false }];
    expect(pickNow({ ...base, habits, top3 })).toMatchObject({ rule: "habit", id: "sun" });
    expect(pickNow({ ...base, minuteOfDay: 14 * 60, habits, top3 })).toMatchObject({ rule: "top3", id: "t1" });
    expect(pickNow({ ...base, minuteOfDay: 14 * 60, habits })).toMatchObject({ rule: "habit", id: "any" });
  });

  it("handles a night window that wraps past midnight", () => {
    const habits = [{ id: "j", name: "Journal", anchor: "night" as const, doneToday: false, dueToday: true }];
    expect(pickNow({ ...base, minuteOfDay: 60, habits })).toMatchObject({ rule: "habit", id: "j" });
    expect(pickNow({ ...base, minuteOfDay: 12 * 60, habits }).rule).toBe("clear");
  });

  it("falls through to reviews, then focus, respecting snoozes", () => {
    const focusCandidates = [
      { id: "sql", title: "SQL", weight: 2, progress: 0.8 },
      { id: "dsa", title: "DSA", weight: 2, progress: 0.2 },
      { id: "guitar", title: "Guitar", weight: 1, progress: 0 },
    ];
    expect(pickNow({ ...base, dueReviews: 6, focusCandidates }).rule).toBe("reviews");
    expect(pickNow({ ...base, dueReviews: 4, focusCandidates })).toMatchObject({ rule: "focus", id: "dsa" });
    expect(pickNow({ ...base, focusCandidates, snoozed: new Set(["dsa"]) })).toMatchObject({ id: "sql" });
  });
});
