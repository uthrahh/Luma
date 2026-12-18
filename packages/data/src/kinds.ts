import { z } from "zod";

/**
 * Record kinds and their data shapes. Objects are "loose": fields this
 * version doesn't know about are kept, so data written by a newer app on
 * another device is never stripped.
 */

const id = z.string().min(1);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a YYYY-MM-DD day");
const optionalId = id.nullable().optional();

const base = { key: z.string().optional() };

const schedule = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({ type: z.literal("weekdays"), days: z.array(z.number().int().min(1).max(7)).min(1) }),
  z.object({ type: z.literal("times_per_week"), times: z.number().int().min(1).max(7) }),
]);

export const nodeStatus = z.enum(["active", "done", "resolved", "paused", "dropped"]);

export const schemas = {
  area: z.looseObject({ ...base, name: z.string().min(1), private: z.boolean().default(false) }),
  section: z.looseObject({ ...base, name: z.string().min(1), areaId: optionalId, order: z.number().optional() }),
  goal_node: z.looseObject({
    ...base,
    title: z.string().min(1),
    type: z.string().default("task"),
    parentId: id.nullable(),
    areaId: optionalId,
    status: nodeStatus.default("active"),
    weight: z.number().min(0).optional(),
    override: z.number().min(0).max(1).nullable().optional(),
    metricId: optionalId,
    metricTarget: z.number().nullable().optional(),
    due: day.nullable().optional(),
    order: z.number().optional(),
  }),
  problem_node: z.looseObject({
    ...base,
    title: z.string().min(1),
    parentId: id.nullable(),
    areaId: optionalId,
    status: nodeStatus.default("active"),
    order: z.number().default(0),
  }),
  habit: z.looseObject({
    ...base,
    name: z.string().min(1),
    kind: z.enum(["check", "count", "duration", "quantity"]).default("check"),
    schedule: schedule.default({ type: "daily" }),
    anchor: z.enum(["morning", "work", "evening", "night", "any"]).default("any"),
    target: z.number().nullable().optional(),
    unit: z.string().optional(),
    nodeId: optionalId,
    areaId: optionalId,
    sectionId: optionalId,
    active: z.boolean().default(true),
    startDay: day.optional(),
  }),
  habit_log: z.looseObject({
    habitId: id,
    day,
    status: z.enum(["done", "minimum", "skipped", "missed"]),
    value: z.number().nullable().optional(),
  }),
  metric: z.looseObject({
    ...base,
    name: z.string().min(1),
    unit: z.string().default(""),
    dailyTarget: z.number().nullable().optional(),
    direction: z.enum(["higher_better", "lower_better"]).default("higher_better"),
    areaId: optionalId,
  }),
  metric_entry: z.looseObject({ metricId: id, day, value: z.number(), at: z.number() }),
  task: z.looseObject({
    title: z.string().min(1),
    status: z.enum(["inbox", "open", "done", "dropped"]).default("inbox"),
    day: day.nullable().optional(),
    nodeId: optionalId,
  }),
  day_plan: z.looseObject({ day, top3: z.array(id).max(3).default([]), frogId: optionalId }),
  journal_entry: z.looseObject({
    day,
    templateId: optionalId,
    fields: z.record(z.string(), z.unknown()).default({}),
  }),
  setting: z.looseObject({ key: z.string().min(1), value: z.unknown() }),
  /** A user-made widget (DECISIONS.md D-042). `type` stays a free string so types added by a newer app survive. */
  widget: z.looseObject({
    name: z.string().min(1),
    type: z.string().min(1),
    size: z.enum(["small", "medium", "large"]).default("medium"),
    config: z.record(z.string(), z.unknown()).default({}),
    theme: z.string().default("auto"),
    order: z.number().optional(),
  }),
  conflict_copy: z.looseObject({
    kind: z.string(),
    recordId: id,
    data: z.unknown(),
    updatedAt: z.number(),
    deviceId: z.string(),
  }),
} as const;

/** Kinds with no dedicated schema yet: validated as "an object", tightened in their phase. */
export const LOOSE_KINDS = [
  "routine",
  "program",
  "reminder",
  "quote_collection",
  "quote",
  "playbook_card",
  "timer",
  "journal_template",
  "library_collection",
  "library_item",
  "decision_tree",
  "budget_bucket",
  "widget_page",
  "planning_board",
] as const;

export type TypedKind = keyof typeof schemas;
export type Kind = TypedKind | (typeof LOOSE_KINDS)[number];
export const KINDS: readonly Kind[] = [...(Object.keys(schemas) as TypedKind[]), ...LOOSE_KINDS];

export type KindData<K extends Kind> = K extends TypedKind ? z.infer<(typeof schemas)[K]> : Record<string, unknown>;

/**
 * Kinds whose losing version is kept as a conflict copy when two devices edit
 * the same record offline: anything holding text you'd hate to lose.
 */
export const CONFLICT_COPY_KINDS: ReadonlySet<string> = new Set([
  "journal_entry",
  "goal_node",
  "problem_node",
  "library_item",
  "planning_board",
  "task",
]);

const looseObject = z.looseObject({});

export function isKnownKind(kind: string): kind is Kind {
  return (KINDS as readonly string[]).includes(kind);
}

export type ValidationResult = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

/**
 * Validate (and apply defaults to) a record's data. Unknown kinds, e.g. from
 * a newer app version, are accepted as plain objects so they survive sync and
 * export untouched.
 */
export function validateData(kind: string, data: unknown): ValidationResult {
  const schema = kind in schemas ? schemas[kind as TypedKind] : looseObject;
  const parsed = schema.safeParse(data);
  if (parsed.success) return { ok: true, data: parsed.data as Record<string, unknown> };
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? issue.path.join(".") : "data";
  return { ok: false, error: `${kind}: ${where}: ${issue?.message ?? "invalid"}` };
}
