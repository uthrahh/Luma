import {
  type Day,
  type WidgetAction,
  type WidgetData,
  type WidgetDefinition,
  type WidgetSnapshot,
  buildWidgetSnapshot,
  dayPlanId,
  habitLogId,
  isWidgetTheme,
  isWidgetType,
  localDay,
  settingId,
} from "@lifeos/domain";
import type { RecordStore, StoredRecord } from "./store";

/** Setting that replaces private-area text in widgets and notifications (SPEC R-08). */
export const HIDE_SENSITIVE_KEY = "privacy.hideSensitive";

export interface WidgetContext {
  today: Day;
  minuteOfDay: number;
  timeZone: string;
}

type Loose = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function hideSensitive(store: RecordStore): boolean {
  return store.get(settingId(HIDE_SENSITIVE_KEY), "setting")?.data.value === true;
}

/** The day a habit starts counting: its own startDay, else when it was created (seeded habits: today). */
export function habitStartDay(record: StoredRecord, ctx: Pick<WidgetContext, "today" | "timeZone">): Day {
  const own = str((record.data as Loose).startDay);
  if (own) return own;
  return record.createdAt > 1_000_000 ? localDay(record.createdAt, ctx.timeZone) : ctx.today;
}

/** Everything the widget engine reads, assembled from the store. */
export function widgetData(store: RecordStore, ctx: WidgetContext): WidgetData {
  const plan = store.get(dayPlanId(ctx.today), "day_plan");
  return {
    today: ctx.today,
    minuteOfDay: ctx.minuteOfDay,
    hideSensitive: hideSensitive(store),
    privateAreaIds: new Set(
      store
        .list("area")
        .filter((a) => a.data.private)
        .map((a) => a.id),
    ),
    habits: store.list("habit").map((h) => ({
      id: h.id,
      name: h.data.name,
      schedule: h.data.schedule,
      anchor: h.data.anchor,
      active: h.data.active !== false,
      startDay: habitStartDay(h, ctx),
      areaId: h.data.areaId ?? null,
      sectionId: h.data.sectionId ?? null,
      nodeId: h.data.nodeId ?? null,
    })),
    habitLogs: store
      .list("habit_log")
      .map((l) => ({ habitId: l.data.habitId, day: l.data.day, status: l.data.status })),
    metrics: store.list("metric").map((m) => {
      const d = m.data as typeof m.data & Loose;
      return {
        id: m.id,
        name: m.data.name,
        unit: m.data.unit,
        dailyTarget: m.data.dailyTarget ?? null,
        direction: m.data.direction,
        aggregation: str(d.aggregation) ?? "sum",
        quickAdd: Array.isArray(d.quickAdd) ? d.quickAdd.filter((v): v is number => typeof v === "number") : [],
        areaId: m.data.areaId ?? null,
        key: str(d.key),
      };
    }),
    metricEntries: store
      .list("metric_entry")
      .map((e) => ({ metricId: e.data.metricId, day: e.data.day, value: e.data.value, at: e.data.at })),
    tasks: store.list("task").map((t) => {
      const d = t.data as typeof t.data & Loose;
      return {
        id: t.id,
        title: t.data.title,
        status: t.data.status,
        day: t.data.day ?? null,
        start: str(d.start),
        end: str(d.end),
        areaId: str(d.areaId),
      };
    }),
    dayPlan: plan ? { top3: plan.data.top3, frogId: plan.data.frogId ?? null } : null,
    routines: store
      .list("routine")
      .map((r) => ({ id: r.id, name: str(r.data.name) ?? "", habitIds: strs(r.data.habitIds) })),
    goals: store.list("goal_node").map((g) => ({
      id: g.id,
      title: g.data.title,
      parentId: g.data.parentId,
      status: g.data.status,
      weight: g.data.weight,
      override: g.data.override,
      areaId: g.data.areaId ?? null,
    })),
    quoteCollections: store
      .list("quote_collection")
      .map((c) => ({ id: c.id, key: str(c.data.key), name: str(c.data.name) ?? "" })),
    widgetPages: store
      .list("widget_page")
      .map((p) => ({
        id: p.id,
        kind: str(p.data.kind) ?? "",
        title: str(p.data.title) ?? "Page",
        tab: str(p.data.tab) ?? "#CCCCCC",
        config: (p.data.config && typeof p.data.config === "object" ? p.data.config : {}) as Record<string, unknown>,
        order: typeof p.data.order === "number" ? p.data.order : PAGE_ORDER.indexOf(str(p.data.kind) ?? ""),
      }))
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
      .map(({ order: _order, ...page }) => page),
    quotes: store
      .list("quote")
      .flatMap((q) =>
        str(q.data.text) ? [{ id: q.id, text: q.data.text as string, collectionId: str(q.data.collectionId) }] : [],
      ),
  };
}

/** Journal-book page order when pages don't carry their own `order` (the brief's order). */
const PAGE_ORDER = [
  "habit_grid",
  "sleep_tracker",
  "quote_list",
  "journal_latest",
  "todo",
  "today_plan",
  "journal_entry",
];

/** Widget records this version can draw, in the user's order. */
export function widgetDefinitions(store: RecordStore): WidgetDefinition[] {
  return store
    .list("widget")
    .filter((w) => isWidgetType(w.data.type))
    .sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.createdAt - b.createdAt)
    .map((w) => ({
      id: w.id,
      name: w.data.name,
      type: w.data.type as WidgetDefinition["type"],
      size: w.data.size,
      config: w.data.config,
      theme: isWidgetTheme(w.data.theme) ? w.data.theme : "auto",
    }));
}

/**
 * One widget's snapshot. `overrides` adapt it to where it's shown: the size a
 * home-screen widget was actually given, or the journal page currently open.
 */
export function widgetSnapshot(
  store: RecordStore,
  widgetId: string,
  ctx: WidgetContext,
  overrides: { size?: WidgetDefinition["size"]; page?: number } = {},
): WidgetSnapshot | null {
  const def = widgetDefinitions(store).find((w) => w.id === widgetId);
  if (!def) return null;
  const adjusted: WidgetDefinition = {
    ...def,
    size: overrides.size ?? def.size,
    config: overrides.page === undefined ? def.config : { ...def.config, page: overrides.page },
  };
  return buildWidgetSnapshot(adjusted, widgetData(store, ctx));
}

// ---------- home-screen placements (device-local, never synced) ----------

const PLACED = "placed_widget:";
const PAGE = "placed_widget_page:";

/** Which LifeOS widget a home-screen slot shows (Android appWidgetId → widget record id). */
export async function placedWidget(store: RecordStore, slotId: number | string): Promise<string | null> {
  return (await store.getMeta(PLACED + slotId)) || null;
}

export async function placeWidget(store: RecordStore, slotId: number | string, widgetId: string): Promise<void> {
  await store.setMeta(PLACED + slotId, widgetId);
}

export async function unplaceWidget(store: RecordStore, slotId: number | string): Promise<void> {
  await store.setMeta(PLACED + slotId, "");
  await store.setMeta(PAGE + slotId, "");
}

/** The journal page a placed widget has open. */
export async function placedPage(store: RecordStore, slotId: number | string): Promise<number> {
  const value = Number(await store.getMeta(PAGE + slotId));
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

export async function setPlacedPage(store: RecordStore, slotId: number | string, page: number): Promise<void> {
  await store.setMeta(PAGE + slotId, String(page));
}

export function allWidgetSnapshots(store: RecordStore, ctx: WidgetContext): WidgetSnapshot[] {
  const defs = widgetDefinitions(store);
  if (defs.length === 0) return [];
  const data = widgetData(store, ctx);
  return defs.map((d) => buildWidgetSnapshot(d, data));
}

/**
 * Apply a widget tap. It makes the same write the app makes for the same tap
 * (deterministic habit-log ids, the outbox, sync), wherever the widget lives.
 * `open` actions are handled by the renderer and do nothing here.
 */
export async function applyWidgetAction(store: RecordStore, action: WidgetAction, now = Date.now()): Promise<void> {
  switch (action.type) {
    case "toggle_habit": {
      if (!store.get(action.habitId, "habit")) throw new Error("That habit no longer exists");
      const id = habitLogId(action.habitId, action.day);
      const existing = store.get(id, "habit_log");
      if (existing && existing.data.status !== "missed" && existing.data.status !== "skipped") await store.remove(id);
      else await store.put("habit_log", { habitId: action.habitId, day: action.day, status: "done" }, id);
      return;
    }
    case "log_metric": {
      if (!store.get(action.metricId, "metric")) throw new Error("That tracker no longer exists");
      await store.put("metric_entry", { metricId: action.metricId, day: action.day, value: action.value, at: now });
      return;
    }
    case "complete_task": {
      const task = store.get(action.taskId, "task");
      if (!task) throw new Error("That task no longer exists");
      await store.update("task", task.id, { status: task.data.status === "done" ? "open" : "done" });
      return;
    }
    case "open":
    case "flip_page":
      return;
  }
}
