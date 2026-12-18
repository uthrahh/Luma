import { readFileSync } from "node:fs";
import { dayPlanId, habitLogId, settingId } from "@lifeos/domain";
import { describe, expect, it } from "vitest";
import { MemoryServer } from "../src/memory-server";
import { SyncEngine } from "../src/sync";
import { buildSeed } from "../src/seed";
import {
  HIDE_SENSITIVE_KEY,
  allWidgetSnapshots,
  applyWidgetAction,
  widgetData,
  widgetDefinitions,
  placeWidget,
  placedPage,
  placedWidget,
  setPlacedPage,
  unplaceWidget,
  widgetSnapshot,
} from "../src/widgets";
import { openStore } from "./helpers";

const TODAY = "2026-12-18";
const ctx = { today: TODAY, minuteOfDay: 9 * 60, timeZone: "Asia/Kolkata" };

async function seeded() {
  const { store, time } = await openStore();
  const health = await store.put("area", { name: "Health", private: true });
  const habit = await store.put("habit", { name: "Drink water first", areaId: health.id, startDay: "2026-12-01" });
  const read = await store.put("habit", { name: "Read 10 pages", startDay: "2026-12-01" });
  const water = await store.put("metric", {
    name: "Water",
    unit: "ml",
    dailyTarget: 3000,
    aggregation: "sum",
    quickAdd: [250, 500],
  });
  const task = await store.put("task", { title: "Send 2 applications", status: "open", day: TODAY, start: "11:00" });
  return { store, time, health, habit, read, water, task };
}

describe("widget records", () => {
  it("keeps widgets of unknown types (from a newer app) but doesn't draw them", async () => {
    const { store } = await seeded();
    await store.put("widget", { name: "Habits", type: "habits" });
    await store.put("widget", { name: "Future", type: "sleep_ring_v2", config: { x: 1 } });
    expect(store.list("widget")).toHaveLength(2);
    expect(widgetDefinitions(store).map((w) => w.name)).toEqual(["Habits"]);
    expect(widgetDefinitions(store)[0]).toMatchObject({ size: "medium", config: {} });
  });

  it("orders widgets by the user's order, then creation", async () => {
    const { store, time } = await seeded();
    await store.put("widget", { name: "B", type: "quote", order: 2 });
    time.advance();
    await store.put("widget", { name: "A", type: "quote", order: 1 });
    time.advance();
    await store.put("widget", { name: "C", type: "quote", order: 2 });
    expect(widgetDefinitions(store).map((w) => w.name)).toEqual(["A", "B", "C"]);
  });

  it("rejects an invalid size", async () => {
    const { store } = await seeded();
    await expect(store.put("widget", { name: "X", type: "habits", size: "huge" })).rejects.toThrow(/size/);
  });
});

describe("widget data and snapshots", () => {
  it("assembles store data and builds snapshots for every widget", async () => {
    const { store, water, task } = await seeded();
    await store.put("widget", { name: "Today", type: "habits" });
    await store.put("widget", { name: "Water", type: "tracker", config: { metricId: water.id } });
    await store.put("widget", { name: "Plan", type: "schedule" });
    await store.put("day_plan", { day: TODAY, top3: [task.id], frogId: task.id }, dayPlanId(TODAY));

    const data = widgetData(store, ctx);
    expect(data.privateAreaIds.size).toBe(1);
    expect(data.dayPlan).toEqual({ top3: [task.id], frogId: task.id });
    expect(data.metrics[0]).toMatchObject({ quickAdd: [250, 500], aggregation: "sum" });
    expect(data.tasks[0]).toMatchObject({ start: "11:00" });

    const snaps = allWidgetSnapshots(store, ctx);
    expect(snaps.map((s) => s.type)).toEqual(["habits", "tracker", "schedule"]);
    expect(snaps.every((s) => s.day === TODAY)).toBe(true);
  });

  it("hide-sensitive setting removes private text from every snapshot", async () => {
    const { store, habit } = await seeded();
    const w = await store.put("widget", { name: "Today", type: "habits" });
    expect(JSON.stringify(widgetSnapshot(store, w.id, ctx))).toContain(habit.data.name);
    await store.put("setting", { key: HIDE_SENSITIVE_KEY, value: true }, settingId(HIDE_SENSITIVE_KEY));
    const json = JSON.stringify(widgetSnapshot(store, w.id, ctx));
    expect(json).not.toContain(habit.data.name);
    expect(json).toContain("Read 10 pages");
  });

  it("returns null for a deleted widget", async () => {
    const { store } = await seeded();
    const w = await store.put("widget", { name: "Q", type: "quote" });
    await store.remove(w.id);
    expect(widgetSnapshot(store, w.id, ctx)).toBeNull();
  });
});

describe("applyWidgetAction", () => {
  it("toggle_habit writes the same deterministic log as the Today screen, and toggles back", async () => {
    const { store, read } = await seeded();
    await applyWidgetAction(store, { type: "toggle_habit", habitId: read.id, day: TODAY });
    const id = habitLogId(read.id, TODAY);
    expect(store.get(id, "habit_log")?.data).toMatchObject({ status: "done" });
    expect(store.isPending(id)).toBe(true);
    await applyWidgetAction(store, { type: "toggle_habit", habitId: read.id, day: TODAY });
    expect(store.get(id, "habit_log")).toBeUndefined();
  });

  it("toggle_habit turns a skipped day into done", async () => {
    const { store, read } = await seeded();
    const id = habitLogId(read.id, TODAY);
    await store.put("habit_log", { habitId: read.id, day: TODAY, status: "skipped" }, id);
    await applyWidgetAction(store, { type: "toggle_habit", habitId: read.id, day: TODAY });
    expect(store.get(id, "habit_log")?.data.status).toBe("done");
  });

  it("log_metric appends an entry the tracker widget then shows", async () => {
    const { store, water } = await seeded();
    const w = await store.put("widget", { name: "Water", type: "tracker", config: { metricId: water.id } });
    await applyWidgetAction(store, { type: "log_metric", metricId: water.id, day: TODAY, value: 250 }, 5);
    await applyWidgetAction(store, { type: "log_metric", metricId: water.id, day: TODAY, value: 500 }, 6);
    const metric = widgetSnapshot(store, w.id, ctx)?.blocks.find((b) => b.kind === "metric");
    expect(metric).toMatchObject({ value: 750 });
  });

  it("complete_task toggles done and open", async () => {
    const { store, task } = await seeded();
    await applyWidgetAction(store, { type: "complete_task", taskId: task.id });
    expect(store.get(task.id, "task")?.data.status).toBe("done");
    await applyWidgetAction(store, { type: "complete_task", taskId: task.id });
    expect(store.get(task.id, "task")?.data.status).toBe("open");
  });

  it("explains a tap on something that was deleted", async () => {
    const { store, read } = await seeded();
    await store.remove(read.id);
    await expect(applyWidgetAction(store, { type: "toggle_habit", habitId: read.id, day: TODAY })).rejects.toThrow(
      /no longer exists/,
    );
  });

  it("a widget tick on one device reaches the other device's widget after sync", async () => {
    const server = new MemoryServer();
    const phone = await seeded();
    const laptop = await openStore();
    const phoneSync = new SyncEngine(phone.store, server.adapter());
    const laptopSync = new SyncEngine(laptop.store, server.adapter());
    const w = await phone.store.put("widget", { name: "Today", type: "habits" });
    await phoneSync.sync();
    await laptopSync.sync();

    await applyWidgetAction(phone.store, { type: "toggle_habit", habitId: phone.read.id, day: TODAY });
    await phoneSync.sync();
    await laptopSync.sync();

    const list = widgetSnapshot(laptop.store, w.id, ctx)?.blocks.find((b) => b.kind === "checklist");
    expect(list?.kind === "checklist" && list.items.find((i) => i.id === phone.read.id)?.state).toBe("done");
  });
});

describe("home-screen placements and journal pages", () => {
  it("remembers which widget each slot shows and its page, per device", async () => {
    const { store } = await seeded();
    const w = await store.put("widget", { name: "Book", type: "journal_book" });
    expect(await placedWidget(store, 41)).toBeNull();
    await placeWidget(store, 41, w.id);
    await setPlacedPage(store, 41, 2);
    expect(await placedWidget(store, 41)).toBe(w.id);
    expect(await placedPage(store, 41)).toBe(2);
    expect(store.pendingCount).toBe(store.all().length); // placements never enter the outbox
    await unplaceWidget(store, 41);
    expect(await placedWidget(store, 41)).toBeNull();
    expect(await placedPage(store, 41)).toBe(0);
  });

  it("the starter journal pages come out in the brief's order and flip with the page override", async () => {
    const { store } = await openStore();
    const files = Object.fromEntries(
      ["areas", "quotes", "widget_pages"].map((name) => [
        name,
        JSON.parse(readFileSync(new URL(`../../../seed/${name}.json`, import.meta.url), "utf8")),
      ]),
    );
    await store.applySeed(buildSeed(files).records, "starter");
    const w = await store.put("widget", { name: "Book", type: "journal_book", theme: "paper" });
    const first = widgetSnapshot(store, w.id, ctx);
    const tabs = first?.blocks.find((b) => b.kind === "pages");
    expect(tabs?.kind === "pages" && tabs.tabs.map((t) => t.label)).toEqual([
      "Habits",
      "Sleep",
      "Affirmations",
      "Gratitude",
      "To-do",
      "Today",
      "Journal",
    ]);
    expect(first?.theme).toBe("paper");
    const affirmations = widgetSnapshot(store, w.id, ctx, { page: 2, size: "large" });
    expect(affirmations?.title).toBe("Affirmations");
    expect(affirmations?.size).toBe("large");
    expect(affirmations?.blocks.filter((b) => b.kind === "text").length).toBeGreaterThan(1);
  });
});
