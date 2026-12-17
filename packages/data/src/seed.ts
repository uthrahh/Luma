import { clone } from "./clone";
import { seedId, settingId } from "@lifeos/domain";

/**
 * Turns seed files (the public starter kit, and the owner's private personal
 * setup) into records. Keys become deterministic ids (`seed:<kind>:<key>`), so
 * loading the same seed twice, or on two devices, yields the same rows.
 *
 * Reference fields written as keys (`"area": "health"`) become ids
 * (`"areaId": "<uuid>"`). Soft links such as `"library:skills"` stay as text
 * and are resolved by key at runtime. Every reference is checked here.
 */

export type SeedFiles = Record<string, unknown>;

export interface SeedRecord {
  id: string;
  kind: string;
  data: Record<string, unknown>;
}

export interface SeedResult {
  records: SeedRecord[];
  errors: string[];
}

type Json = Record<string, unknown>;

/** `field: kind` — a key reference to convert. Dotted paths reach into nested objects; array values convert each key. */
interface Spec {
  file: string;
  path: string;
  kind: string;
  refs?: Record<string, string>;
  /** Extra fields set on every record from this list. */
  extra?: Json;
}

const SPECS: readonly Spec[] = [
  // Starter kit
  { file: "areas", path: "areas", kind: "area" },
  { file: "areas", path: "sections", kind: "section", refs: { area: "area" } },
  { file: "quotes", path: "collections", kind: "quote_collection" },
  { file: "quotes", path: "quotes", kind: "quote", refs: { collection: "quote_collection" } },
  { file: "playbook", path: "cards", kind: "playbook_card" },
  { file: "timers", path: "sequences", kind: "timer" },
  { file: "journal_templates", path: "templates", kind: "journal_template" },
  { file: "decision_trees", path: "trees", kind: "decision_tree", refs: { area: "area" } },
  { file: "library", path: "collections", kind: "library_collection" },
  { file: "library", path: "items", kind: "library_item", refs: { collection: "library_collection", area: "area" } },
  { file: "finance", path: "buckets", kind: "budget_bucket", refs: { rerouteTo: "budget_bucket" } },
  { file: "widget_pages", path: "pages", kind: "widget_page", refs: { "config.habits": "habit" } },
  // Personal setup
  {
    file: "habits",
    path: "metrics",
    kind: "metric",
    refs: { area: "area", "source.habit": "habit", "source.bucket": "budget_bucket" },
  },
  {
    file: "habits",
    path: "habits",
    kind: "habit",
    refs: { area: "area", section: "section", node: "goal_node", program: "program", "autoFrom.metric": "metric" },
  },
  { file: "habits", path: "routines", kind: "routine", refs: { habits: "habit" } },
  { file: "habits", path: "programs", kind: "program", refs: { habit: "habit", habits: "habit" } },
  { file: "habits", path: "reminders", kind: "reminder", refs: { "target.habit": "habit", "target.metric": "metric" } },
  { file: "goals", path: "nodes", kind: "goal_node", refs: { parent: "goal_node", area: "area", metric: "metric" } },
  { file: "planning", path: "mandala", kind: "planning_board", extra: { type: "mandala" } },
  { file: "planning", path: "ikigai", kind: "planning_board", extra: { type: "ikigai" } },
  { file: "planning", path: "visionBoard", kind: "planning_board", extra: { type: "vision_board" } },
];

/** Single values stored as settings: `[file, field, settingKey]`. */
const SETTINGS: readonly [string, string, string][] = [
  ["finance", "currency", "finance.currency"],
  ["finance", "monthlyClose", "finance.monthlyClose"],
  ["finance", "incomeSources", "finance.incomeSources"],
  ["finance", "investmentTypes", "finance.investmentTypes"],
  ["timers", "breakSuggestions", "timers.breakSuggestions"],
  ["library", "settings", "library"],
  ["widget_pages", "spread", "widget.spread"],
  ["habits", "reminderPolicy", "reminders.policy"],
];

/** Kinds that soft links (`"<prefix>:<key>"`) may point at. */
const SOFT_LINK_PREFIXES: Record<string, readonly string[]> = {
  library: ["library_collection", "library_item"],
};

/** Reference fields that are renamed to `<field>Id` / `<field>Ids`; the tree parent becomes `parentId`. */
function idField(field: string, isArray: boolean): string {
  return isArray ? `${field.replace(/s$/, "")}Ids` : `${field}Id`;
}

export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "item"
  );
}

function asObject(value: unknown): Json | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
}

function asArray(value: unknown): Json[] {
  return Array.isArray(value) ? (value.filter((v) => asObject(v)) as Json[]) : [];
}

interface Draft {
  kind: string;
  key: string;
  data: Json;
  refs: Record<string, string>;
  source: string;
}

/** Expand overrides (`{ finance: { buckets: [...] } }`) onto starter items by key. */
function applyOverrides(drafts: Draft[], overrides: Json | undefined, starter: Draft[], errors: string[]): void {
  if (!overrides) return;
  for (const [file, lists] of Object.entries(overrides)) {
    const listObj = asObject(lists);
    if (!listObj) continue;
    for (const [path, items] of Object.entries(listObj)) {
      const spec = SPECS.find((s) => s.file === file && s.path === path);
      if (!spec) {
        errors.push(`overrides: unknown list ${file}.${path}`);
        continue;
      }
      for (const item of asArray(items)) {
        const key = String(item.key ?? "");
        if (!key) {
          errors.push(`overrides.${file}.${path}: item without key`);
          continue;
        }
        const base = starter.find((d) => d.kind === spec.kind && d.key === key);
        drafts.push({
          kind: spec.kind,
          key,
          data: deepMerge(base ? clone(base.data) : {}, item),
          refs: spec.refs ?? {},
          source: `overrides.${file}.${path}.${key}`,
        });
      }
    }
  }
}

function deepMerge(target: Json, patch: Json): Json {
  for (const [k, v] of Object.entries(patch)) {
    const t = asObject(target[k]);
    const p = asObject(v);
    target[k] = t && p ? deepMerge({ ...t }, p) : v;
  }
  return target;
}

function draftsFromFiles(files: SeedFiles, errors: string[]): { drafts: Draft[]; settings: SeedRecord[] } {
  const drafts: Draft[] = [];
  for (const spec of SPECS) {
    const file = asObject(files[spec.file]);
    if (!file) continue;
    asArray(file[spec.path]).forEach((item, index) => {
      const key = typeof item.key === "string" && item.key ? item.key : null;
      if (!key) {
        errors.push(`${spec.file}.${spec.path}[${index}]: missing key`);
        return;
      }
      drafts.push({
        kind: spec.kind,
        key,
        data: { ...spec.extra, ...item },
        refs: spec.refs ?? {},
        source: `${spec.file}.${spec.path}.${key}`,
      });
    });
  }

  // Problem tree: nested titles → flat nodes keyed by their title path.
  const problems = asObject(files.problem_tree);
  if (problems) {
    const walk = (nodes: Json[], parentKey: string | null, inheritedArea: unknown) => {
      const seen = new Map<string, number>();
      nodes.forEach((node, order) => {
        const title = String(node.title ?? "").trim();
        if (!title) return;
        let key = parentKey ? `${parentKey}/${slug(title)}` : slug(title);
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        if (n > 1) key = `${key}-${n}`;
        const area = node.area ?? inheritedArea ?? null;
        const { children, ...rest } = node;
        drafts.push({
          kind: "problem_node",
          key,
          data: { ...rest, key, title, order, parent: parentKey, area },
          refs: { parent: "problem_node", area: "area" },
          source: `problem_tree.${key}`,
        });
        walk(asArray(children), key, area);
      });
    };
    walk(asArray(problems.tree), null, null);
  }

  // Books (Notion import): one library item per title, tagged with its genre.
  const books = asObject(files.books);
  if (books) {
    const collection = typeof books.collection === "string" ? books.collection : "books";
    const seen = new Set<string>();
    for (const genre of asArray(books.genres)) {
      const tag = String(genre.genre ?? "");
      for (const title of Array.isArray(genre.titles) ? genre.titles : []) {
        let key = `book-${slug(String(title))}`;
        while (seen.has(key)) key += "-2";
        seen.add(key);
        drafts.push({
          kind: "library_item",
          key,
          data: { key, type: "book", status: "backlog", title: String(title), collection, tags: tag ? [tag] : [] },
          refs: { collection: "library_collection" },
          source: `books.${key}`,
        });
      }
    }
  }

  const settings: SeedRecord[] = [];
  for (const [fileName, field, key] of SETTINGS) {
    const file = asObject(files[fileName]);
    if (file && field in file)
      settings.push({ id: settingId(key), kind: "setting", data: { key, value: file[field] } });
  }
  return { drafts, settings };
}

/**
 * Build seed records for one layer. `knownLayers` are files from layers
 * already loaded (the starter kit, when building the personal setup), used to
 * resolve references and apply overrides.
 */
export function buildSeed(files: SeedFiles, knownLayers: SeedFiles[] = []): SeedResult {
  const errors: string[] = [];
  const { drafts, settings } = draftsFromFiles(files, errors);
  const known = knownLayers.flatMap((f) => draftsFromFiles(f, []).drafts);
  applyOverrides(drafts, asObject(files.overrides), known, errors);

  // Later drafts with the same kind+key replace earlier ones (overrides, personal library collections).
  const byId = new Map<string, Draft>();
  for (const d of drafts) byId.set(seedId(d.kind, d.key), d);

  const keys = new Set([...known, ...byId.values()].map((d) => `${d.kind}:${d.key}`));
  const resolve = (kind: string, key: unknown, where: string): string | null => {
    if (key === null || key === undefined) return null;
    if (typeof key !== "string" || !keys.has(`${kind}:${key}`)) {
      errors.push(`${where}: unknown ${kind} "${String(key)}"`);
      return null;
    }
    return seedId(kind, key);
  };

  const records: SeedRecord[] = [];
  for (const [id, d] of byId) {
    const data: Json = clone(d.data);
    data.key = d.key;
    for (const [path, kind] of Object.entries(d.refs)) {
      const parts = path.split(".");
      const field = parts.pop()!;
      let holder: Json | undefined = data;
      for (const p of parts) holder = asObject(holder?.[p]);
      if (!holder || !(field in holder)) continue;
      const value = holder[field];
      if (field === "habits" && value === "auto") continue;
      delete holder[field];
      const target = path === "parent" ? "parentId" : idField(field, Array.isArray(value));
      holder[target] = Array.isArray(value)
        ? value.map((k) => resolve(kind, k, `${d.source}.${path}`)).filter((v): v is string => v !== null)
        : resolve(kind, value, `${d.source}.${path}`);
    }
    if ((d.kind === "goal_node" || d.kind === "problem_node") && !("parentId" in data)) data.parentId = null;
    for (const link of Array.isArray(data.links) ? data.links : []) {
      const [prefix, key] = String(link).split(":");
      const kinds = SOFT_LINK_PREFIXES[prefix ?? ""];
      if (!kinds || !kinds.some((k) => keys.has(`${k}:${key}`)))
        errors.push(`${d.source}.links: unknown link "${String(link)}"`);
    }
    records.push({ id, kind: d.kind, data });
  }
  return { records: [...records, ...settings], errors };
}

export const SETUP_FORMAT = "lifeos-setup";

/** The personal-setup file built locally by `npm run setup:pack` and imported in Settings. */
export interface SetupPack {
  format: typeof SETUP_FORMAT;
  version: 1;
  createdAt: string;
  files: SeedFiles;
}

export function isSetupPack(value: unknown): value is SetupPack {
  const v = asObject(value);
  return !!v && v.format === SETUP_FORMAT && v.version === 1 && !!asObject(v.files);
}
