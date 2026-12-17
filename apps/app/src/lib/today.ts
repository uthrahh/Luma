import type { RecordStore, StoredRecord } from "@lifeos/data";
import {
  type Day,
  type HabitLog,
  type HabitStatus,
  type NowSuggestion,
  type Schedule,
  type TimeAnchor,
  adherence,
  isScheduledOn,
  latestValue,
  localDay,
  metricProgress,
  needsNeverMissTwiceNudge,
  pickNow,
  rollup,
  streak,
} from "@lifeos/domain";

export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

export function today(now = Date.now()): Day {
  return localDay(now, deviceTimeZone());
}

export function minuteOfDay(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

type HabitData = {
  name: string;
  schedule: Schedule;
  anchor: TimeAnchor;
  active: boolean;
  startDay?: string;
  nodeId?: string | null;
  areaId?: string | null;
  minimum?: { text?: string };
};

export interface HabitRow {
  id: string;
  name: string;
  anchor: TimeAnchor;
  minimumText: string | null;
  status: HabitStatus | null;
  logId: string | null;
  streak: number;
  atRisk: boolean;
  nudge: boolean;
  adherence: number | null;
}

function habitStart(h: StoredRecord<HabitData>): Day {
  // Seeded habits have a placeholder timestamp; count them from when they were first loaded on a device.
  return h.data.startDay ?? (h.createdAt > 1_000_000 ? localDay(h.createdAt, deviceTimeZone()) : today());
}

export function logsByHabit(store: RecordStore): Map<string, HabitLog[]> {
  const map = new Map<string, HabitLog[]>();
  for (const log of store.list("habit_log")) {
    const list = map.get(log.data.habitId) ?? [];
    list.push({ day: log.data.day, status: log.data.status });
    map.set(log.data.habitId, list);
  }
  return map;
}

/** Today's due habits with their state, in anchor order. */
export function habitsForToday(store: RecordStore, day: Day): HabitRow[] {
  const logs = logsByHabit(store);
  const todaysLog = new Map(
    store
      .list("habit_log")
      .filter((l) => l.data.day === day)
      .map((l) => [l.data.habitId, l]),
  );
  const order: TimeAnchor[] = ["morning", "work", "evening", "night", "any"];
  return (store.list("habit") as unknown as StoredRecord<HabitData>[])
    .filter((h) => h.data.active !== false && isScheduledOn(h.data.schedule, day))
    .map((h) => {
      const habitLogs = logs.get(h.id) ?? [];
      const start = habitStart(h);
      const s = streak(h.data.schedule, habitLogs, start, day);
      const log = todaysLog.get(h.id);
      return {
        id: h.id,
        name: h.data.name,
        anchor: h.data.anchor ?? "any",
        minimumText: h.data.minimum?.text ?? null,
        status: log?.data.status ?? null,
        logId: log?.id ?? null,
        streak: s.current,
        atRisk: s.atRisk,
        nudge: needsNeverMissTwiceNudge(h.data.schedule, habitLogs, start, day),
        adherence: adherence({ schedule: h.data.schedule, logs: habitLogs, startDay: start, today: day }),
      };
    })
    .sort((a, b) => order.indexOf(a.anchor) - order.indexOf(b.anchor));
}

type GoalData = {
  title: string;
  type: string;
  parentId: string | null;
  status: "active" | "done" | "resolved" | "paused" | "dropped";
  weight?: number;
  override?: number | null;
  metricId?: string | null;
  metricTarget?: number | null;
  order?: number;
};

export interface TreeRow {
  id: string;
  title: string;
  type: string;
  depth: number;
  status: GoalData["status"];
  progress: number | null;
  childCount: number;
  weight: number;
}

/** Goal or problem tree as rows with progress, children in seed/insert order. */
export function treeRows(
  store: RecordStore,
  kind: "goal_node" | "problem_node",
  day: Day,
): { rows: TreeRow[]; parentOf: Map<string, string | null> } {
  const nodes = store.list(kind) as unknown as StoredRecord<GoalData>[];
  const ids = new Set(nodes.map((n) => n.id));
  const logs = logsByHabit(store);
  const links: { nodeId: string; progress: number | null }[] = [];
  if (kind === "goal_node") {
    for (const h of store.list("habit") as unknown as StoredRecord<HabitData>[]) {
      if (!h.data.nodeId || !ids.has(h.data.nodeId) || h.data.active === false) continue;
      links.push({
        nodeId: h.data.nodeId,
        progress: adherence({
          schedule: h.data.schedule,
          logs: logs.get(h.id) ?? [],
          startDay: habitStart(h),
          today: day,
        }),
      });
    }
    const entries = store.list("metric_entry");
    for (const n of nodes) {
      if (!n.data.metricId || !n.data.metricTarget) continue;
      const values = entries.filter((e) => e.data.metricId === n.data.metricId).map((e) => e.data);
      links.push({
        nodeId: n.id,
        progress: metricProgress(latestValue(values), {
          baseline: 0,
          target: n.data.metricTarget,
          direction: "higher_better",
        }),
      });
    }
  }
  // Orphans (parent deleted) are shown at the top level rather than hidden.
  const parentOf = new Map(
    nodes.map((n) => [n.id, n.data.parentId && ids.has(n.data.parentId) ? n.data.parentId : null]),
  );
  const { progress } = rollup(
    nodes.map((n) => ({
      id: n.id,
      parentId: parentOf.get(n.id) ?? null,
      status: n.data.status,
      weight: n.data.weight,
      override: n.data.override,
    })),
    links,
  );
  const children = new Map<string | null, StoredRecord<GoalData>[]>();
  for (const n of nodes) {
    const p = parentOf.get(n.id) ?? null;
    children.set(p, [...(children.get(p) ?? []), n]);
  }
  for (const list of children.values())
    list.sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.createdAt - b.createdAt);
  const rows: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of children.get(parent) ?? []) {
      rows.push({
        id: n.id,
        title: n.data.title,
        type: n.data.type ?? "",
        depth,
        status: n.data.status,
        progress: progress.get(n.id) ?? null,
        childCount: children.get(n.id)?.length ?? 0,
        weight: n.data.weight ?? 1,
      });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return { rows, parentOf };
}

export function nowSuggestion(
  store: RecordStore,
  day: Day,
  habits: HabitRow[],
  snoozed: ReadonlySet<string>,
): NowSuggestion {
  const input = {
    minuteOfDay: minuteOfDay(),
    frog: null,
    top3: [],
    habits: habits.map((h) => ({
      id: h.id,
      name: h.name,
      anchor: h.anchor,
      doneToday: h.status !== null,
      dueToday: true,
    })),
    dueReviews: 0,
    focusCandidates: [],
    snoozed,
  };
  const quick = pickNow(input);
  if (quick.rule !== "clear") return quick;
  // Only roll up the goal tree when nothing earlier matched: it's the costliest step, and logging must stay fast.
  const { rows } = treeRows(store, "goal_node", day);
  return pickNow({
    ...input,
    focusCandidates: rows
      .filter((r) => r.depth === 1 && r.status === "active" && r.progress !== null)
      .map((r) => ({ id: r.id, title: r.title, weight: r.weight, progress: r.progress ?? 0 })),
  });
}
