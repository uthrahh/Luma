import { describe, expect, it } from "vitest";
import {
  type WidgetBlock,
  type WidgetData,
  type WidgetDefinition,
  PRIVATE_LABEL,
  WIDGET_TYPES,
  buildWidgetSnapshot,
  capacity,
  widgetDependencies,
} from "../src";

const TODAY = "2026-12-18"; // a Friday

function data(over: Partial<WidgetData> = {}): WidgetData {
  return {
    today: TODAY,
    minuteOfDay: 10 * 60,
    hideSensitive: false,
    privateAreaIds: new Set(["health"]),
    habits: [],
    habitLogs: [],
    metrics: [],
    metricEntries: [],
    tasks: [],
    dayPlan: null,
    routines: [],
    goals: [],
    quotes: [],
    ...over,
  };
}

function def(
  type: WidgetDefinition["type"],
  config: Record<string, unknown> = {},
  size: WidgetDefinition["size"] = "medium",
) {
  return { id: `w-${type}`, name: type, type, size, config } satisfies WidgetDefinition;
}

function block<K extends WidgetBlock["kind"]>(blocks: WidgetBlock[], kind: K): Extract<WidgetBlock, { kind: K }> {
  const found = blocks.find((b) => b.kind === kind);
  if (!found) throw new Error(`no ${kind} block`);
  return found as Extract<WidgetBlock, { kind: K }>;
}

const habit = (id: string, over: Partial<WidgetData["habits"][number]> = {}) => ({
  id,
  name: id,
  schedule: { type: "daily" } as const,
  anchor: "any" as const,
  active: true,
  startDay: "2026-12-01",
  ...over,
});

describe("habits widget", () => {
  it("lists today's due habits with state, streak and a toggle action", () => {
    const snap = buildWidgetSnapshot(
      def("habits"),
      data({
        habits: [habit("read"), habit("gym", { schedule: { type: "weekdays", days: [1, 3] } }), habit("water")],
        habitLogs: [
          { habitId: "read", day: TODAY, status: "done" },
          { habitId: "read", day: "2026-12-17", status: "done" },
          { habitId: "read", day: "2026-12-16", status: "done" },
        ],
      }),
    );
    const list = block(snap.blocks, "checklist");
    expect(list.items.map((i) => i.id)).toEqual(["read", "water"]); // gym isn't due on Friday
    expect(list.items[0]).toMatchObject({ state: "done", detail: "3 in a row" });
    expect(list.items[1]).toMatchObject({
      state: "open",
      action: { type: "toggle_habit", habitId: "water", day: TODAY },
    });
    expect(snap.title).toBe("habits · 1/2");
  });

  it("respects hand-picked order, routines and sections", () => {
    const d = data({
      habits: [habit("a", { sectionId: "s1" }), habit("b"), habit("c", { sectionId: "s1" })],
      routines: [{ id: "r", name: "Morning", habitIds: ["c", "a"] }],
    });
    const ids = (config: Record<string, unknown>) =>
      block(buildWidgetSnapshot(def("habits", config), d).blocks, "checklist").items.map((i) => i.id);
    expect(ids({ habitIds: ["b", "a"] })).toEqual(["b", "a"]);
    expect(ids({ routineId: "r" })).toEqual(["c", "a"]);
    expect(ids({ sectionId: "s1" })).toEqual(["a", "c"]);
  });

  it("caps items to the widget size and reports the rest", () => {
    const habits = Array.from({ length: 8 }, (_, i) => habit(`h${i}`));
    const list = block(buildWidgetSnapshot(def("habits", {}, "small"), data({ habits })).blocks, "checklist");
    expect(list.items).toHaveLength(capacity("small"));
    expect(list.more).toBe(8 - capacity("small"));
  });

  it("hides private habits when hide-sensitive is on", () => {
    const d = data({ habits: [habit("meds", { areaId: "health" }), habit("read")], hideSensitive: true });
    const list = block(buildWidgetSnapshot(def("habits"), d).blocks, "checklist");
    expect(list.items.map((i) => i.label)).toEqual([PRIVATE_LABEL, "read"]);
  });

  it("shows an empty message when nothing is due", () => {
    const snap = buildWidgetSnapshot(def("habits"), data());
    expect(snap.blocks).toEqual([]);
    expect(snap.empty).toBeTruthy();
  });
});

describe("habit grid widget", () => {
  it("colours past days, leaves N×/week gaps blank and makes only today tappable", () => {
    const snap = buildWidgetSnapshot(
      def("habit_grid", { days: 3 }),
      data({
        habits: [habit("daily"), habit("weekly", { schedule: { type: "times_per_week", times: 3 } })],
        habitLogs: [{ habitId: "daily", day: "2026-12-16", status: "done" }],
      }),
    );
    const grid = block(snap.blocks, "grid");
    expect(grid.columns.map((c) => c.label)).toEqual(["W", "T", "F"]);
    expect(grid.columns.at(-1)?.today).toBe(true);
    const [daily, weekly] = grid.rows;
    expect(daily?.cells.map((c) => c.state)).toEqual(["done", "missed", "empty"]);
    expect(weekly?.cells.map((c) => c.state)).toEqual(["empty", "empty", "empty"]);
    expect(daily?.cells.filter((c) => c.action)).toHaveLength(1);
  });

  it("marks days before the habit started and unscheduled weekdays as off", () => {
    const snap = buildWidgetSnapshot(
      def("habit_grid", { days: 3 }),
      data({
        habits: [habit("new", { startDay: TODAY }), habit("mwf", { schedule: { type: "weekdays", days: [1, 3, 5] } })],
      }),
    );
    const [fresh, mwf] = block(snap.blocks, "grid").rows;
    expect(fresh?.cells.map((c) => c.state)).toEqual(["off", "off", "empty"]);
    expect(mwf?.cells.map((c) => c.state)).toEqual(["missed", "off", "empty"]);
  });
});

describe("tracker widget", () => {
  const water = {
    id: "water",
    name: "Water",
    unit: "ml",
    dailyTarget: 2000,
    direction: "higher_better" as const,
    quickAdd: [250, 500],
  };

  it("shows today's total, progress, quick-add actions and history", () => {
    const snap = buildWidgetSnapshot(
      def("tracker", { metricId: "water", days: 2 }),
      data({
        metrics: [water],
        metricEntries: [
          { metricId: "water", day: TODAY, value: 500, at: 1 },
          { metricId: "water", day: TODAY, value: 250, at: 2 },
          { metricId: "water", day: "2026-12-17", value: 2000, at: 0 },
        ],
      }),
    );
    const m = block(snap.blocks, "metric");
    expect(m).toMatchObject({ value: 750, target: 2000, unit: "ml", met: false });
    expect(m.progress).toBeCloseTo(0.375);
    expect(m.quickAdd.map((q) => q.label)).toEqual(["+250", "+500"]);
    expect(m.quickAdd[0]?.action).toEqual({ type: "log_metric", metricId: "water", day: TODAY, value: 250 });
    expect(m.history).toEqual([
      { day: "2026-12-17", value: 2000 },
      { day: TODAY, value: 750 },
    ]);
  });

  it("uses the widget's own quick-add values and handles lower-is-better targets", () => {
    const screen = {
      id: "screen",
      name: "Screen time",
      unit: "min",
      dailyTarget: 60,
      direction: "lower_better" as const,
      aggregation: "last",
    };
    const snap = buildWidgetSnapshot(
      def("tracker", { metricId: "screen", quickAdd: [15, -15] }),
      data({ metrics: [screen], metricEntries: [{ metricId: "screen", day: TODAY, value: 90, at: 1 }] }),
    );
    const m = block(snap.blocks, "metric");
    expect(m.quickAdd.map((q) => q.label)).toEqual(["+15", "-15"]);
    expect(m.met).toBe(false);
    expect(m.progress).toBeCloseTo(60 / 90);
  });

  it("hides a private tracker's values", () => {
    const weight = { id: "weight", name: "Weight", unit: "kg", direction: "lower_better" as const, areaId: "health" };
    const snap = buildWidgetSnapshot(
      def("tracker", { metricId: "weight" }),
      data({
        metrics: [weight],
        metricEntries: [{ metricId: "weight", day: TODAY, value: 60, at: 1 }],
        hideSensitive: true,
      }),
    );
    const m = block(snap.blocks, "metric");
    expect(m).toMatchObject({ label: PRIVATE_LABEL, value: null, unit: "", history: [] });
    expect(JSON.stringify(snap)).not.toContain("Weight");
  });

  it("asks to choose a tracker when the configured one is missing", () => {
    expect(buildWidgetSnapshot(def("tracker", { metricId: "gone" }), data()).empty).toBe("Choose a tracker");
  });
});

describe("to-do widget", () => {
  const tasks: WidgetData["tasks"] = [
    { id: "t1", title: "Apply to 2 jobs", status: "open", day: TODAY },
    { id: "t2", title: "Old task", status: "open", day: "2026-12-15" },
    { id: "t3", title: "Done already", status: "done", day: TODAY },
    { id: "t4", title: "Someday", status: "inbox" },
    { id: "t5", title: "Dropped", status: "dropped", day: TODAY },
  ];

  it("today: due today plus carried-over open tasks, done last", () => {
    const snap = buildWidgetSnapshot(def("todo"), data({ tasks, dayPlan: { top3: [], frogId: "t1" } }));
    const list = block(snap.blocks, "checklist");
    expect(list.items.map((i) => i.id)).toEqual(["t1", "t2", "t3"]);
    expect(list.items[0]?.detail).toMatch(/Frog/);
    expect(list.items[1]?.detail).toBe("Carried over");
    expect(list.items[0]?.action).toEqual({ type: "complete_task", taskId: "t1" });
    expect(snap.title).toBe("todo · 2 left");
  });

  it("top3 and inbox sources", () => {
    const top3 = buildWidgetSnapshot(
      def("todo", { source: "top3" }),
      data({ tasks, dayPlan: { top3: ["t3", "t1", "missing"] } }),
    );
    expect(block(top3.blocks, "checklist").items.map((i) => i.id)).toEqual(["t1", "t3"]);
    const inbox = buildWidgetSnapshot(def("todo", { source: "inbox" }), data({ tasks }));
    expect(block(inbox.blocks, "checklist").items.map((i) => i.id)).toEqual(["t4"]);
  });
});

describe("schedule widget", () => {
  it("orders by time and marks past, now and next", () => {
    const snap = buildWidgetSnapshot(
      def("schedule", {}, "large"),
      data({
        minuteOfDay: 10 * 60 + 15,
        tasks: [
          { id: "lunch", title: "Lunch", status: "open", day: TODAY, start: "13:00" },
          { id: "standup", title: "Study block", status: "open", day: TODAY, start: "10:00", end: "11:00" },
          { id: "gym", title: "Gym", status: "open", day: TODAY, start: "07:00", end: "08:00" },
          { id: "call", title: "Call", status: "open", day: TODAY, start: "16:00" },
          { id: "anytime", title: "Laundry", status: "open", day: TODAY },
          { id: "tomorrow", title: "Not today", status: "open", day: "2026-12-19", start: "09:00" },
        ],
      }),
    );
    const items = block(snap.blocks, "timeline").items;
    expect(items.map((i) => [i.id, i.state])).toEqual([
      ["gym", "past"],
      ["standup", "now"],
      ["lunch", "next"],
      ["call", "later"],
      ["anytime", "later"],
    ]);
  });
});

describe("goal widget", () => {
  it("rolls up progress, including habit links, and lists children", () => {
    const snap = buildWidgetSnapshot(
      def("goal", { nodeId: "job" }),
      data({
        goals: [
          { id: "job", title: "Get a new job", parentId: null, status: "active" },
          { id: "sql", title: "SQL", parentId: "job", status: "done" },
          { id: "py", title: "Python", parentId: "job", status: "active" },
          { id: "old", title: "Dropped idea", parentId: "job", status: "dropped" },
        ],
        habits: [habit("practice", { nodeId: "py", startDay: "2026-12-16" })],
        habitLogs: [
          { habitId: "practice", day: "2026-12-16", status: "done" },
          { habitId: "practice", day: "2026-12-17", status: "missed" },
        ],
      }),
    );
    const p = block(snap.blocks, "progress");
    expect(p.label).toBe("Get a new job");
    expect(p.children.map((c) => [c.id, c.value])).toEqual([
      ["sql", 1],
      ["py", 0.5],
    ]);
    expect(p.value).toBeCloseTo(0.75);
    expect(snap.open).toBe("/goals?node=job");
  });

  it("hides a goal that inherits a private area", () => {
    const snap = buildWidgetSnapshot(
      def("goal", { nodeId: "child" }),
      data({
        hideSensitive: true,
        goals: [
          { id: "root", title: "Health", parentId: null, status: "active", areaId: "health" },
          { id: "child", title: "Sleep better", parentId: "root", status: "active" },
        ],
      }),
    );
    expect(JSON.stringify(snap)).not.toContain("Sleep better");
  });
});

describe("now and quote widgets", () => {
  it("now: suggests the frog with a done action", () => {
    const snap = buildWidgetSnapshot(
      def("now"),
      data({
        tasks: [{ id: "frog", title: "Write the report", status: "open", day: TODAY }],
        dayPlan: { top3: ["frog"], frogId: "frog" },
      }),
    );
    expect(block(snap.blocks, "text").text).toBe("Write the report");
    expect(block(snap.blocks, "checklist").items[0]?.action).toEqual({ type: "complete_task", taskId: "frog" });
  });

  it("quote: same quote all day, rotates by day, filters by collection", () => {
    const quotes = [
      { id: "q1", text: "One", collectionId: "c" },
      { id: "q2", text: "Two", collectionId: "c" },
      { id: "q3", text: "Other", collectionId: "x" },
    ];
    const text = (today: string) =>
      block(buildWidgetSnapshot(def("quote", { collectionId: "c" }), data({ quotes, today })).blocks, "text").text;
    expect(text(TODAY)).toBe(text(TODAY));
    expect(new Set([text(TODAY), text("2026-12-19")])).toEqual(new Set(["One", "Two"]));
  });
});

describe("engine contract", () => {
  it("every type builds without data and declares its dependencies", () => {
    for (const type of WIDGET_TYPES) {
      const snap = buildWidgetSnapshot(def(type), data());
      expect(snap.widgetId).toBe(`w-${type}`);
      expect(snap.day).toBe(TODAY);
      expect(snap.blocks.length > 0 || !!snap.empty).toBe(true);
      // A countdown only depends on the date.
      if (type !== "countdown") expect(widgetDependencies(type).length).toBeGreaterThan(0);
    }
  });

  it("snapshots are plain JSON (they cross process and platform boundaries)", () => {
    const snap = buildWidgetSnapshot(def("habits"), data({ habits: [habit("a")] }));
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });
});

describe("streak widget", () => {
  it("shows the streak, warns when one miss puts it at risk, and ticks today", () => {
    const d = data({
      habits: [habit("walk", { startDay: "2026-12-10" })],
      habitLogs: [
        { habitId: "walk", day: "2026-12-14", status: "done" },
        { habitId: "walk", day: "2026-12-15", status: "done" },
        { habitId: "walk", day: "2026-12-16", status: "done" },
      ],
    });
    const snap = buildWidgetSnapshot(def("streak", { habitId: "walk" }), d);
    const hero = block(snap.blocks, "hero");
    expect(hero).toMatchObject({ value: "3", label: "days in a row", tone: "warn" });
    expect(hero.caption).toMatch(/Never miss twice/);
    expect(hero.action).toEqual({ type: "toggle_habit", habitId: "walk", day: TODAY });
    const row = block(snap.blocks, "grid").rows[0]!;
    expect(row.cells.map((c) => c.state)).toEqual(["missed", "missed", "done", "done", "done", "missed", "empty"]);
    expect(row.cells.at(-2)?.state).toBe("missed");
    expect(row.cells.at(-1)?.action).toBeDefined();
  });

  it("is good-toned once done today and has no grid when small", () => {
    const d = data({ habits: [habit("walk")], habitLogs: [{ habitId: "walk", day: TODAY, status: "minimum" }] });
    const snap = buildWidgetSnapshot(def("streak", { habitId: "walk" }, "small"), d);
    expect(block(snap.blocks, "hero").tone).toBe("good");
    expect(snap.blocks.some((b) => b.kind === "grid")).toBe(false);
  });
});

describe("countdown widget", () => {
  it("defaults to days left in the year with the year's progress as a ring", () => {
    const hero = block(buildWidgetSnapshot(def("countdown"), data()).blocks, "hero");
    expect(hero).toMatchObject({ value: "13", label: "days left in 2026" });
    expect(hero.progress).toBeCloseTo(1 - 13 / 364);
  });

  it("counts to a chosen date, says Today on the day, and counts up afterwards", () => {
    const at = (today: string) =>
      block(
        buildWidgetSnapshot(def("countdown", { date: "2026-12-26", label: "to the year-end review" }), data({ today }))
          .blocks,
        "hero",
      );
    expect(at(TODAY)).toMatchObject({
      value: "8",
      label: "days to the year-end review",
      caption: "26 Dec",
      progress: null,
    });
    expect(at("2026-12-25")).toMatchObject({ value: "1", label: "day to the year-end review", tone: "warn" });
    expect(at("2026-12-26").value).toBe("Today");
    expect(at("2026-12-28")).toMatchObject({ value: "2", label: "days since 26 Dec" });
  });
});

describe("tap board widget", () => {
  const water = {
    id: "water",
    name: "Water",
    unit: "ml",
    dailyTarget: 1000,
    direction: "higher_better" as const,
    quickAdd: [250],
  };

  it("builds tiles for chosen habits and tracker buttons", () => {
    const snap = buildWidgetSnapshot(
      def("tap_board", { items: [{ habitId: "read" }, { metricId: "water", value: 500 }, { habitId: "gone" }] }),
      data({
        habits: [habit("read")],
        habitLogs: [{ habitId: "read", day: TODAY, status: "done" }],
        metrics: [water],
        metricEntries: [{ metricId: "water", day: TODAY, value: 500, at: 1 }],
      }),
    );
    const tiles = block(snap.blocks, "tiles").items;
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toMatchObject({ label: "read", state: "done", sub: "Done ✓" });
    expect(tiles[1]).toMatchObject({ label: "+500 ml", sub: "Water · 500/1000", state: "open" });
    expect(tiles[1]?.action).toEqual({ type: "log_metric", metricId: "water", day: TODAY, value: 500 });
  });

  it("suggests due habits and quick-add trackers when nothing is chosen", () => {
    const snap = buildWidgetSnapshot(
      def("tap_board"),
      data({ habits: [habit("a"), habit("b"), habit("c")], metrics: [water] }),
    );
    expect(block(snap.blocks, "tiles").items.map((t) => t.id)).toEqual(["a", "b", "water:250"]);
  });
});

describe("journal book widget", () => {
  const pages = [
    { id: "p1", kind: "habit_grid", title: "Habits", tab: "#9BD7A4", config: { days: 14 } },
    { id: "p2", kind: "quote_list", title: "Affirmations", tab: "#F5D58A", config: { collection: "affirmations" } },
    { id: "p3", kind: "journal_entry", title: "Journal", tab: "#B9DDE0", config: {} },
  ];

  it("shows tabs for every page and the current page's content", () => {
    const d = data({
      habits: [habit("read")],
      widgetPages: pages,
      quoteCollections: [{ id: "c1", key: "affirmations", name: "Affirmations" }],
      quotes: [
        { id: "q1", text: "I keep promises to myself.", collectionId: "c1" },
        { id: "q2", text: "Other", collectionId: "c2" },
      ],
    });
    const first = buildWidgetSnapshot(def("journal_book"), d);
    const tabs = block(first.blocks, "pages");
    expect(tabs.current).toBe(0);
    expect(tabs.tabs.map((t) => t.label)).toEqual(["Habits", "Affirmations", "Journal"]);
    expect(tabs.tabs[2]?.action).toEqual({ type: "flip_page", page: 2 });
    expect(block(first.blocks, "grid").columns).toHaveLength(7); // medium caps 14 days to 7
    const second = buildWidgetSnapshot(def("journal_book", { page: 1 }), d);
    expect(second.title).toBe("Affirmations");
    expect(block(second.blocks, "text").text).toBe("I keep promises to myself.");
    expect(buildWidgetSnapshot(def("journal_book", { page: 99 }), d).title).toBe("Journal");
  });
});
