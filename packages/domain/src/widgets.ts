/**
 * Widget engine (DECISIONS.md D-042). A widget is a user-made definition; this
 * module turns a definition plus the user's data into a platform-neutral
 * snapshot built from a few generic blocks. Every renderer (in-app preview,
 * web pop-out, Android home screen, desktop window, iOS WidgetKit) draws those
 * blocks, so every widget type works everywhere once the blocks do.
 *
 * Pure: no IO, no clock. `today` and `minuteOfDay` are passed in.
 */
import { type Day, addDays, dayToNumber, isoWeekday } from "./dates";
import { type HabitStatus, adherence, streak } from "./habits";
import { type MetricAggregation, type MetricDirection, dailyValue, meetsDailyTarget } from "./metrics";
import { type TimeAnchor, pickNow } from "./now";
import { type NodeStatus, rollup } from "./rollup";
import { type Schedule, isScheduledOn } from "./schedule";

export const WIDGET_TYPES = [
  "habits",
  "habit_grid",
  "tracker",
  "todo",
  "schedule",
  "goal",
  "now",
  "quote",
  "streak",
  "countdown",
  "tap_board",
  "journal_book",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** Widget types this version can draw. Records with other types (from a newer app) are kept but not shown. */
export function isWidgetType(value: unknown): value is WidgetType {
  return typeof value === "string" && (WIDGET_TYPES as readonly string[]).includes(value);
}
export type WidgetSize = "small" | "medium" | "large";

/** Visual style; each renderer maps it to its own palette. "auto" follows the system light/dark mode. */
export const WIDGET_THEMES = ["auto", "paper", "ink", "sunrise", "ocean", "forest"] as const;
export type WidgetTheme = (typeof WIDGET_THEMES)[number];

export function isWidgetTheme(value: unknown): value is WidgetTheme {
  return typeof value === "string" && (WIDGET_THEMES as readonly string[]).includes(value);
}

export interface WidgetDefinition {
  id: string;
  name: string;
  type: WidgetType;
  size: WidgetSize;
  config: Record<string, unknown>;
  theme?: WidgetTheme;
}

// ---------- actions a widget tap can trigger ----------

export type WidgetAction =
  /** Done ↔ not logged for that day. */
  | { type: "toggle_habit"; habitId: string; day: Day }
  | { type: "log_metric"; metricId: string; day: Day; value: number }
  /** Done ↔ open. */
  | { type: "complete_task"; taskId: string }
  | { type: "open"; route: string }
  /** Journal book: show another page. Handled by the renderer, which remembers the page per placed widget. */
  | { type: "flip_page"; page: number };

// ---------- snapshot blocks ----------

export type CheckState = "done" | "minimum" | "skipped" | "open";
export type CellState = "done" | "minimum" | "skipped" | "missed" | "empty" | "off";

export type WidgetBlock =
  | {
      kind: "checklist";
      items: { id: string; label: string; state: CheckState; detail?: string; action?: WidgetAction }[];
      /** Items that didn't fit the widget size. */
      more: number;
    }
  | {
      kind: "metric";
      label: string;
      value: number | null;
      target: number | null;
      unit: string;
      progress: number | null;
      met: boolean;
      quickAdd: { label: string; action: WidgetAction }[];
      history: { day: Day; value: number | null }[];
    }
  | {
      kind: "progress";
      label: string;
      value: number | null;
      children: { id: string; label: string; value: number | null }[];
    }
  | {
      kind: "grid";
      columns: { day: Day; label: string; today: boolean }[];
      rows: { id: string; label: string; cells: { day: Day; state: CellState; action?: WidgetAction }[] }[];
    }
  | {
      kind: "timeline";
      items: {
        id: string;
        time: string | null;
        label: string;
        state: "done" | "past" | "now" | "next" | "later";
        action?: WidgetAction;
      }[];
    }
  | { kind: "text"; text: string; caption?: string; style: "quote" | "heading" | "body" }
  /** One big number with a label, optionally drawn inside a progress ring. */
  | {
      kind: "hero";
      value: string;
      label: string;
      caption?: string;
      tone: "good" | "warn" | "neutral";
      /** 0–1 for the ring; null draws no ring. */
      progress: number | null;
      action?: WidgetAction;
    }
  /** Big one-tap buttons. */
  | {
      kind: "tiles";
      items: { id: string; label: string; sub?: string; state: "done" | "open"; action?: WidgetAction }[];
    }
  /** Journal book tabs; the current page's blocks follow this block. */
  | { kind: "pages"; current: number; tabs: { label: string; color: string; action: WidgetAction }[] };

export interface WidgetSnapshot {
  widgetId: string;
  type: WidgetType;
  size: WidgetSize;
  theme: WidgetTheme;
  title: string;
  day: Day;
  /** Where tapping the widget header goes. */
  open: string;
  blocks: WidgetBlock[];
  /** Shown instead of blocks when there's nothing to show yet. */
  empty?: string;
}

// ---------- input data (plain objects, assembled by the data layer) ----------

export interface WidgetData {
  today: Day;
  minuteOfDay: number;
  hideSensitive: boolean;
  privateAreaIds: ReadonlySet<string>;
  habits: readonly {
    id: string;
    name: string;
    schedule: Schedule;
    anchor: TimeAnchor;
    active: boolean;
    startDay: Day;
    areaId?: string | null;
    sectionId?: string | null;
    nodeId?: string | null;
  }[];
  habitLogs: readonly { habitId: string; day: Day; status: HabitStatus }[];
  metrics: readonly {
    id: string;
    name: string;
    unit: string;
    dailyTarget?: number | null;
    direction: MetricDirection;
    aggregation?: MetricAggregation | string;
    quickAdd?: readonly number[];
    areaId?: string | null;
    key?: string | null;
  }[];
  metricEntries: readonly { metricId: string; day: Day; value: number; at: number }[];
  tasks: readonly {
    id: string;
    title: string;
    status: "inbox" | "open" | "done" | "dropped";
    day?: Day | null;
    start?: string | null;
    end?: string | null;
    areaId?: string | null;
  }[];
  dayPlan?: { top3: readonly string[]; frogId?: string | null } | null;
  routines: readonly { id: string; name: string; habitIds: readonly string[] }[];
  goals: readonly {
    id: string;
    title: string;
    parentId: string | null;
    status: NodeStatus;
    weight?: number;
    override?: number | null;
    areaId?: string | null;
  }[];
  quotes: readonly { id: string; text: string; collectionId?: string | null }[];
  quoteCollections?: readonly { id: string; key?: string | null; name: string }[];
  /** Pages of the journal-book widget, in order. */
  widgetPages?: readonly { id: string; kind: string; title: string; tab: string; config: Record<string, unknown> }[];
}

export const PRIVATE_LABEL = "Private";

/** How many list items fit each size. */
export function capacity(size: WidgetSize): number {
  return size === "small" ? 3 : size === "medium" ? 5 : 10;
}

const WEEKDAY_LETTER = ["M", "T", "W", "T", "F", "S", "S"];

function str(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function strArray(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function hhmmToMinutes(t: string | null | undefined): number | null {
  if (!t || !/^\d{2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function prettyDay(day: Day): string {
  const [, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1] ?? ""}`;
}

function isDayString(value: unknown): value is Day {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function buildWidgetSnapshot(def: WidgetDefinition, data: WidgetData): WidgetSnapshot {
  const base = {
    widgetId: def.id,
    type: def.type,
    size: def.size,
    theme: def.theme ?? "auto",
    title: def.name,
    day: data.today,
  };
  const isPrivate = (areaId: string | null | undefined) =>
    data.hideSensitive && !!areaId && data.privateAreaIds.has(areaId);
  const max = capacity(def.size);

  const logsByHabit = new Map<string, { day: Day; status: HabitStatus }[]>();
  for (const l of data.habitLogs) {
    const list = logsByHabit.get(l.habitId) ?? [];
    list.push({ day: l.day, status: l.status });
    logsByHabit.set(l.habitId, list);
  }
  const statusOn = (habitId: string, day: Day) => logsByHabit.get(habitId)?.find((l) => l.day === day)?.status;

  switch (def.type) {
    case "habits": {
      const picked = strArray(def.config.habitIds);
      const routine = str(def.config.routineId) ? data.routines.find((r) => r.id === def.config.routineId) : undefined;
      const sectionId = str(def.config.sectionId);
      let habits = data.habits.filter((h) => h.active);
      if (picked?.length) habits = picked.flatMap((id) => habits.filter((h) => h.id === id));
      else if (routine) habits = routine.habitIds.flatMap((id) => habits.filter((h) => h.id === id));
      else if (sectionId) habits = habits.filter((h) => h.sectionId === sectionId);
      habits = habits.filter((h) => isScheduledOn(h.schedule, data.today));
      if (habits.length === 0) return { ...base, open: "/", blocks: [], empty: "No habits due today" };
      const items = habits.map((h) => {
        const status = statusOn(h.id, data.today);
        const s = streak(h.schedule, logsByHabit.get(h.id) ?? [], h.startDay, data.today);
        return {
          id: h.id,
          label: isPrivate(h.areaId) ? PRIVATE_LABEL : h.name,
          state: (status ?? "open") as CheckState,
          ...(s.current > 1 && !isPrivate(h.areaId) ? { detail: `${s.current} in a row` } : {}),
          action: { type: "toggle_habit", habitId: h.id, day: data.today } as WidgetAction,
        };
      });
      const done = items.filter((i) => i.state !== "open").length;
      return {
        ...base,
        title: `${def.name} · ${done}/${items.length}`,
        open: "/",
        blocks: [{ kind: "checklist", items: items.slice(0, max), more: Math.max(0, items.length - max) }],
      };
    }

    case "habit_grid": {
      const days = Math.min(num(def.config.days) ?? (def.size === "small" ? 5 : 7), def.size === "large" ? 14 : 7);
      const picked = strArray(def.config.habitIds);
      let habits = data.habits.filter((h) => h.active);
      if (picked?.length) habits = picked.flatMap((id) => habits.filter((h) => h.id === id));
      habits = habits.slice(0, max);
      if (habits.length === 0) return { ...base, open: "/", blocks: [], empty: "Pick habits for this grid" };
      const columns = Array.from({ length: days }, (_, i) => {
        const day = addDays(data.today, i - days + 1);
        return { day, label: WEEKDAY_LETTER[isoWeekday(day) - 1] ?? "", today: day === data.today };
      });
      return {
        ...base,
        open: "/",
        blocks: [
          {
            kind: "grid",
            columns,
            rows: habits.map((h) => ({
              id: h.id,
              label: isPrivate(h.areaId) ? PRIVATE_LABEL : h.name,
              cells: columns.map(({ day }) => {
                const status = statusOn(h.id, day);
                const scheduled = isScheduledOn(h.schedule, day) && day >= h.startDay;
                const state: CellState = status
                  ? status === "missed"
                    ? "missed"
                    : status
                  : !scheduled
                    ? "off"
                    : day < data.today && h.schedule.type !== "times_per_week"
                      ? "missed"
                      : "empty";
                return day === data.today
                  ? { day, state, action: { type: "toggle_habit", habitId: h.id, day } as WidgetAction }
                  : { day, state };
              }),
            })),
          },
        ],
      };
    }

    case "tracker": {
      const metric = data.metrics.find((m) => m.id === def.config.metricId);
      if (!metric) return { ...base, open: "/", blocks: [], empty: "Choose a tracker" };
      const entries = data.metricEntries.filter((e) => e.metricId === metric.id);
      const aggregation = (["sum", "last", "max", "min", "avg"] as const).includes(
        metric.aggregation as MetricAggregation,
      )
        ? (metric.aggregation as MetricAggregation)
        : "sum";
      const value = dailyValue(entries, data.today, aggregation);
      const target = metric.dailyTarget ?? null;
      const days = num(def.config.days) ?? 7;
      const configured = Array.isArray(def.config.quickAdd)
        ? def.config.quickAdd.map(Number).filter((v) => Number.isFinite(v) && v !== 0)
        : [];
      const quick = configured.length ? configured : metric.quickAdd?.length ? [...metric.quickAdd] : [1];
      const hidden = isPrivate(metric.areaId);
      return {
        ...base,
        title: hidden ? PRIVATE_LABEL : def.name,
        open: "/", // the Trackers screen arrives in Phase 3
        blocks: [
          {
            kind: "metric",
            label: hidden ? PRIVATE_LABEL : metric.name,
            value: hidden ? null : value,
            target: hidden ? null : target,
            unit: hidden ? "" : metric.unit,
            progress:
              hidden || target === null || target <= 0
                ? null
                : metric.direction === "lower_better"
                  ? value === null
                    ? null
                    : value <= target
                      ? 1
                      : target / value
                  : Math.min(1, Math.max(0, (value ?? 0) / target)),
            met: !hidden && target !== null && meetsDailyTarget(value, target, metric.direction),
            quickAdd: quick.slice(0, def.size === "small" ? 2 : 4).map((v) => ({
              label: `${v > 0 ? "+" : ""}${formatNumber(v)}`,
              action: { type: "log_metric", metricId: metric.id, day: data.today, value: v } as WidgetAction,
            })),
            history: hidden
              ? []
              : Array.from({ length: days }, (_, i) => {
                  const day = addDays(data.today, i - days + 1);
                  return { day, value: dailyValue(entries, day, aggregation) };
                }),
          },
        ],
      };
    }

    case "todo": {
      const source = str(def.config.source) ?? "today";
      const byId = new Map(data.tasks.map((t) => [t.id, t]));
      let tasks =
        source === "top3"
          ? (data.dayPlan?.top3 ?? []).flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
          : source === "inbox"
            ? data.tasks.filter((t) => t.status === "inbox")
            : source === "open"
              ? data.tasks.filter((t) => t.status === "open" || t.status === "inbox")
              : data.tasks.filter(
                  (t) =>
                    t.status !== "dropped" &&
                    (t.day === data.today || (t.status === "open" && !!t.day && t.day < data.today)),
                );
      tasks = [...tasks].sort((a, b) => Number(a.status === "done") - Number(b.status === "done"));
      if (tasks.length === 0) {
        return {
          ...base,
          open: "/",
          blocks: [],
          empty: source === "inbox" ? "Inbox is empty" : "Nothing to do. Nice.",
        };
      }
      const frog = data.dayPlan?.frogId;
      const items = tasks.map((t) => ({
        id: t.id,
        label: isPrivate(t.areaId) ? PRIVATE_LABEL : t.title,
        state: (t.status === "done" ? "done" : "open") as CheckState,
        ...(t.id === frog
          ? { detail: "Frog: do it first" }
          : t.day && t.day < data.today
            ? { detail: "Carried over" }
            : {}),
        action: { type: "complete_task", taskId: t.id } as WidgetAction,
      }));
      const open = items.filter((i) => i.state === "open").length;
      return {
        ...base,
        title: `${def.name} · ${open} left`,
        open: "/",
        blocks: [{ kind: "checklist", items: items.slice(0, max), more: Math.max(0, items.length - max) }],
      };
    }

    case "schedule": {
      const todays = data.tasks.filter((t) => t.day === data.today && t.status !== "dropped");
      if (todays.length === 0) return { ...base, open: "/", blocks: [], empty: "Nothing scheduled today" };
      const timed = todays
        .map((t) => ({ t, start: hhmmToMinutes(t.start), end: hhmmToMinutes(t.end) }))
        .sort((a, b) => (a.start ?? 24 * 60) - (b.start ?? 24 * 60));
      let nextAssigned = false;
      const items = timed.map(({ t, start, end }) => {
        const finish = end ?? (start === null ? null : start + 30);
        let state: "done" | "past" | "now" | "next" | "later";
        if (t.status === "done") state = "done";
        else if (start === null) state = "later";
        else if (finish !== null && finish <= data.minuteOfDay) state = "past";
        else if (start <= data.minuteOfDay) state = "now";
        else if (!nextAssigned) {
          state = "next";
          nextAssigned = true;
        } else state = "later";
        return {
          id: t.id,
          time: t.start ?? null,
          label: isPrivate(t.areaId) ? PRIVATE_LABEL : t.title,
          state,
          action: { type: "complete_task", taskId: t.id } as WidgetAction,
        };
      });
      // Keep "now"/"next" visible on small widgets by dropping finished items first.
      const visible =
        items.length > max ? items.filter((i) => i.state !== "done" && i.state !== "past").slice(0, max) : items;
      return { ...base, open: "/", blocks: [{ kind: "timeline", items: visible }] };
    }

    case "goal": {
      const nodeId = str(def.config.nodeId);
      const node = data.goals.find((g) => g.id === nodeId);
      if (!node) return { ...base, open: "/goals", blocks: [], empty: "Choose a goal" };
      const ids = new Set(data.goals.map((g) => g.id));
      const links = data.habits
        .filter((h) => h.active)
        .flatMap((h) => {
          const nodeOf = h.nodeId;
          return nodeOf && ids.has(nodeOf)
            ? [
                {
                  nodeId: nodeOf,
                  progress: adherence({
                    schedule: h.schedule,
                    logs: logsByHabit.get(h.id) ?? [],
                    startDay: h.startDay,
                    today: data.today,
                  }),
                },
              ]
            : [];
        });
      const { progress } = rollup(
        data.goals.map((g) => ({
          id: g.id,
          parentId: g.parentId && ids.has(g.parentId) ? g.parentId : null,
          status: g.status,
          weight: g.weight,
          override: g.override,
        })),
        links,
      );
      const byId = new Map(data.goals.map((g) => [g.id, g]));
      const effectiveArea = (id: string | null): string | null => {
        for (let cur = id ? byId.get(id) : undefined; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
          if (cur.areaId) return cur.areaId;
        }
        return null;
      };
      const childCount = num(def.config.children) ?? (def.size === "small" ? 0 : def.size === "medium" ? 3 : 8);
      const children = data.goals
        .filter((g) => g.parentId === node.id && g.status !== "dropped")
        .slice(0, childCount)
        .map((g) => ({
          id: g.id,
          label: isPrivate(effectiveArea(g.id)) ? PRIVATE_LABEL : g.title,
          value: progress.get(g.id) ?? null,
        }));
      const hidden = isPrivate(effectiveArea(node.id));
      return {
        ...base,
        title: hidden ? PRIVATE_LABEL : def.name,
        open: `/goals?node=${node.id}`,
        blocks: [
          {
            kind: "progress",
            label: hidden ? PRIVATE_LABEL : node.title,
            value: progress.get(node.id) ?? null,
            children,
          },
        ],
      };
    }

    case "now": {
      const byId = new Map(data.tasks.map((t) => [t.id, t]));
      const asTask = (id: string) => {
        const t = byId.get(id);
        return t ? { id: t.id, title: isPrivate(t.areaId) ? PRIVATE_LABEL : t.title, done: t.status === "done" } : null;
      };
      const suggestion = pickNow({
        minuteOfDay: data.minuteOfDay,
        frog: data.dayPlan?.frogId ? asTask(data.dayPlan.frogId) : null,
        top3: (data.dayPlan?.top3 ?? []).flatMap((id) => asTask(id) ?? []),
        habits: data.habits
          .filter((h) => h.active)
          .map((h) => ({
            id: h.id,
            name: isPrivate(h.areaId) ? PRIVATE_LABEL : h.name,
            anchor: h.anchor,
            doneToday: statusOn(h.id, data.today) !== undefined,
            dueToday: isScheduledOn(h.schedule, data.today),
          })),
        dueReviews: 0,
        focusCandidates: [],
      });
      const action: WidgetAction | undefined =
        suggestion.rule === "habit"
          ? { type: "toggle_habit", habitId: suggestion.id, day: data.today }
          : suggestion.rule === "frog" || suggestion.rule === "top3"
            ? { type: "complete_task", taskId: suggestion.id }
            : undefined;
      return {
        ...base,
        open: "/",
        blocks: [
          { kind: "text", text: suggestion.title, caption: "What now?", style: "heading" },
          ...(action
            ? [
                {
                  kind: "checklist" as const,
                  items: [{ id: suggestion.id, label: "Mark done", state: "open" as const, action }],
                  more: 0,
                },
              ]
            : []),
        ],
      };
    }

    case "quote": {
      const collectionId = str(def.config.collectionId);
      const pool = data.quotes
        .filter((q) => !collectionId || q.collectionId === collectionId)
        .sort((a, b) => a.id.localeCompare(b.id));
      if (pool.length === 0) return { ...base, open: "/", blocks: [], empty: "No quotes in this collection" };
      const quote = pool[dayToNumber(data.today) % pool.length]!;
      return { ...base, open: "/", blocks: [{ kind: "text", text: quote.text, style: "quote" }] };
    }

    case "streak": {
      const habit = data.habits.find((h) => h.id === def.config.habitId);
      if (!habit) return { ...base, open: "/", blocks: [], empty: "Choose a habit" };
      const hidden = isPrivate(habit.areaId);
      const logs = logsByHabit.get(habit.id) ?? [];
      const s = streak(habit.schedule, logs, habit.startDay, data.today);
      const today = statusOn(habit.id, data.today);
      const doneToday = today === "done" || today === "minimum";
      const caption = hidden
        ? PRIVATE_LABEL
        : s.atRisk && !doneToday
          ? "Missed last time. Never miss twice: do the minimum today."
          : doneToday
            ? `${habit.name}: done today`
            : `${habit.name}: not yet today`;
      const unit = s.unit === "weeks" ? "week" : "day";
      const days = Array.from({ length: 7 }, (_, i) => addDays(data.today, i - 6));
      const toggle: WidgetAction = { type: "toggle_habit", habitId: habit.id, day: data.today };
      return {
        ...base,
        title: hidden ? PRIVATE_LABEL : def.name,
        open: "/",
        blocks: [
          {
            kind: "hero",
            value: String(s.current),
            label: `${unit}${s.current === 1 ? "" : "s"} in a row`,
            caption,
            tone: doneToday ? "good" : s.atRisk ? "warn" : "neutral",
            progress: s.longest > 0 ? Math.min(1, s.current / s.longest) : null,
            action: toggle,
          },
          ...(def.size === "small"
            ? []
            : [
                {
                  kind: "grid" as const,
                  columns: days.map((day) => ({
                    day,
                    label: WEEKDAY_LETTER[isoWeekday(day) - 1] ?? "",
                    today: day === data.today,
                  })),
                  rows: [
                    {
                      id: habit.id,
                      label: "",
                      cells: days.map((day) => {
                        const st = statusOn(habit.id, day);
                        const state: CellState = st
                          ? st
                          : !isScheduledOn(habit.schedule, day) || day < habit.startDay
                            ? "off"
                            : day < data.today && habit.schedule.type !== "times_per_week"
                              ? "missed"
                              : "empty";
                        return day === data.today ? { day, state, action: toggle } : { day, state };
                      }),
                    },
                  ],
                },
              ]),
        ],
      };
    }

    case "countdown": {
      const year = data.today.slice(0, 4);
      const custom = isDayString(def.config.date) ? def.config.date : null;
      const target = custom ?? `${year}-12-31`;
      const label = str(def.config.label) ?? (custom ? `until ${prettyDay(target)}` : `left in ${year}`);
      const left = dayToNumber(target) - dayToNumber(data.today);
      const from = isDayString(def.config.from) ? def.config.from : custom ? null : `${year}-01-01`;
      const span = from ? dayToNumber(target) - dayToNumber(from) : 0;
      return {
        ...base,
        open: "/",
        blocks: [
          {
            kind: "hero",
            value: left > 0 ? String(left) : left === 0 ? "Today" : String(-left),
            label:
              left > 0
                ? `day${left === 1 ? "" : "s"} ${label}`
                : left === 0
                  ? label
                  : `days since ${prettyDay(target)}`,
            caption: custom ? prettyDay(target) : undefined,
            tone: left <= 3 && left >= 0 ? "warn" : "neutral",
            progress: from && span > 0 ? Math.min(1, Math.max(0, 1 - left / span)) : null,
          },
        ],
      };
    }

    case "tap_board": {
      const limit = def.size === "small" ? 4 : def.size === "medium" ? 4 : 8;
      type Pick = { habitId?: string; metricId?: string; value?: number };
      const configured = Array.isArray(def.config.items) ? (def.config.items as Pick[]) : [];
      const picks: Pick[] = configured.length
        ? configured
        : [
            ...data.habits
              .filter((h) => h.active && isScheduledOn(h.schedule, data.today))
              .slice(0, 2)
              .map((h) => ({ habitId: h.id })),
            ...data.metrics
              .filter((m) => (m.quickAdd?.length ?? 0) > 0)
              .slice(0, 2)
              .map((m) => ({ metricId: m.id, value: m.quickAdd![0] })),
          ];
      const items = picks.slice(0, limit).flatMap((p) => {
        if (p.habitId) {
          const h = data.habits.find((x) => x.id === p.habitId);
          if (!h) return [];
          const st = statusOn(h.id, data.today);
          const done = st === "done" || st === "minimum";
          return [
            {
              id: h.id,
              label: isPrivate(h.areaId) ? PRIVATE_LABEL : h.name,
              sub: done ? "Done ✓" : "Tap when done",
              state: (done ? "done" : "open") as "done" | "open",
              action: { type: "toggle_habit", habitId: h.id, day: data.today } as WidgetAction,
            },
          ];
        }
        const m = data.metrics.find((x) => x.id === p.metricId);
        const value = num(p.value) ?? m?.quickAdd?.[0] ?? 1;
        if (!m) return [];
        const hidden = isPrivate(m.areaId);
        const aggregation = (["sum", "last", "max", "min", "avg"] as const).includes(m.aggregation as MetricAggregation)
          ? (m.aggregation as MetricAggregation)
          : "sum";
        const total = dailyValue(
          data.metricEntries.filter((e) => e.metricId === m.id),
          data.today,
          aggregation,
        );
        const met = m.dailyTarget != null && meetsDailyTarget(total, m.dailyTarget, m.direction);
        return [
          {
            id: `${m.id}:${value}`,
            label: `${value > 0 ? "+" : ""}${formatNumber(value)} ${hidden ? "" : m.unit}`.trim(),
            sub: hidden
              ? PRIVATE_LABEL
              : `${m.name} · ${formatNumber(total ?? 0)}${m.dailyTarget != null ? `/${formatNumber(m.dailyTarget)}` : ""}`,
            state: (met ? "done" : "open") as "done" | "open",
            action: { type: "log_metric", metricId: m.id, day: data.today, value } as WidgetAction,
          },
        ];
      });
      if (items.length === 0) return { ...base, open: "/", blocks: [], empty: "Pick habits or trackers to tap" };
      return { ...base, open: "/", blocks: [{ kind: "tiles", items }] };
    }

    case "journal_book": {
      const pages = data.widgetPages ?? [];
      if (pages.length === 0) return { ...base, open: "/", blocks: [], empty: "No journal pages yet" };
      const current = Math.min(Math.max(0, Math.trunc(num(def.config.page) ?? 0)), pages.length - 1);
      const page = pages[current]!;
      const tabs = pages.map((p, i) => ({
        label: p.title,
        color: p.tab,
        action: { type: "flip_page", page: i } as WidgetAction,
      }));
      const sub = (type: WidgetType, config: Record<string, unknown>) =>
        buildWidgetSnapshot({ ...def, type, config }, data);
      const text = (t: string, style: "quote" | "body" | "heading" = "body"): WidgetBlock => ({
        kind: "text",
        text: t,
        style,
      });
      let content: WidgetSnapshot | { blocks: WidgetBlock[]; empty?: string };
      switch (page.kind) {
        case "habit_grid": {
          const ids = strArray(page.config.habitIds);
          const days = Math.min(num(page.config.days) ?? 7, def.size === "large" ? 14 : 7);
          content = sub("habit_grid", { ...(ids?.length ? { habitIds: ids } : {}), days });
          break;
        }
        case "sleep_tracker": {
          const sleep = data.metrics.find((m) => m.key === "sleep" || /sleep/i.test(m.name));
          content = sleep
            ? sub("tracker", { metricId: sleep.id, days: 7 })
            : { blocks: [text("Add a sleep tracker to see your nights here.")] };
          break;
        }
        case "quote_list": {
          const key = str(page.config.collection);
          const collection = (data.quoteCollections ?? []).find((c) => c.key === key || c.id === key);
          const pool = data.quotes
            .filter((q) => !collection || q.collectionId === collection.id)
            .sort((a, b) => a.id.localeCompare(b.id));
          const count = Math.min(pool.length, def.size === "small" ? 1 : def.size === "medium" ? 2 : 4);
          const start = pool.length ? dayToNumber(data.today) % pool.length : 0;
          content = {
            blocks: Array.from({ length: count }, (_, i) => text(pool[(start + i) % pool.length]!.text, "quote")),
            empty: "No affirmations yet",
          };
          break;
        }
        case "todo":
          content = sub("todo", { source: "open" });
          break;
        case "today_plan": {
          const plan = sub("todo", { source: "top3" });
          content = plan.blocks.length ? plan : sub("schedule", {});
          break;
        }
        case "journal_latest":
          content = { blocks: [text("Three good things about today?", "heading"), text("Tap to write them down.")] };
          break;
        default:
          content = { blocks: [text("Today's page is waiting.", "heading"), text("Tap to open your journal.")] };
      }
      return {
        ...base,
        title: page.title,
        open: "/",
        blocks: [{ kind: "pages", current, tabs }, ...content.blocks],
        ...(content.blocks.length === 0 ? { empty: content.empty ?? "Nothing here yet" } : {}),
      };
    }
  }
}

/** The record kinds a widget type reads, so the app only rebuilds snapshots that can have changed. */
export function widgetDependencies(type: WidgetType): readonly string[] {
  switch (type) {
    case "habits":
    case "habit_grid":
      return ["habit", "habit_log", "routine", "area", "setting"];
    case "tracker":
      return ["metric", "metric_entry", "area", "setting"];
    case "todo":
    case "schedule":
      return ["task", "day_plan", "area", "setting"];
    case "goal":
      return ["goal_node", "habit", "habit_log", "area", "setting"];
    case "now":
      return ["task", "day_plan", "habit", "habit_log", "area", "setting"];
    case "quote":
      return ["quote"];
    case "streak":
      return ["habit", "habit_log", "area", "setting"];
    case "countdown":
      return [];
    case "tap_board":
      return ["habit", "habit_log", "metric", "metric_entry", "area", "setting"];
    case "journal_book":
      return [
        "widget_page",
        "habit",
        "habit_log",
        "metric",
        "metric_entry",
        "task",
        "day_plan",
        "quote",
        "quote_collection",
        "area",
        "setting",
      ];
  }
}
