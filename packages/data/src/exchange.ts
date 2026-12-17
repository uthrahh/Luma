import { z } from "zod";
import { validateData } from "./kinds";
import { LATEST_SCHEMA_VERSION } from "./migrations";
import { type RecordStore, type WireRecord, toWire } from "./store";

/**
 * Full JSON export / import. The export holds every record, deleted ones
 * included, so restoring it reproduces the data exactly. Import merges with
 * last-write-wins and never deletes anything that isn't deleted in the file.
 */

export const EXPORT_FORMAT = "lifeos-export";
export const EXPORT_VERSION = 1;

const wireRecord = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable(),
  deviceId: z.string().min(1),
});

const exportFile = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  schemaVersion: z.number().int(),
  records: z.array(wireRecord),
});

export type ExportFile = z.infer<typeof exportFile>;

export function exportAll(store: RecordStore, now: Date = new Date()): ExportFile {
  const records = store
    .all()
    .map(toWire)
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    schemaVersion: LATEST_SCHEMA_VERSION,
    records,
  };
}

export class ImportError extends Error {
  constructor(
    message: string,
    readonly problems: string[] = [],
  ) {
    super(message);
    this.name = "ImportError";
  }
}

/** Check a parsed file without writing anything. Throws ImportError listing what's wrong. */
export function parseExport(value: unknown): ExportFile {
  const parsed = exportFile.safeParse(value);
  if (!parsed.success) {
    const problems = parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".") || "file"}: ${i.message}`);
    throw new ImportError("This isn't a LifeOS export file, or it's damaged.", problems);
  }
  if (parsed.data.schemaVersion > LATEST_SCHEMA_VERSION) {
    throw new ImportError("This export comes from a newer version of LifeOS. Update the app, then import again.");
  }
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const r of parsed.data.records) {
    if (seen.has(r.id)) problems.push(`Duplicate record id ${r.id}`);
    seen.add(r.id);
    if (r.deletedAt !== null) continue;
    const valid = validateData(r.kind, r.data);
    if (!valid.ok) problems.push(`${r.id}: ${valid.error}`);
  }
  if (problems.length > 0) {
    throw new ImportError(
      `${problems.length} record(s) in this file are invalid. Nothing was imported.`,
      problems.slice(0, 20),
    );
  }
  return parsed.data;
}

export interface ImportReport {
  total: number;
  applied: number;
  kept: number;
  conflicts: number;
}

/** All-or-nothing: the file is fully validated before anything is written, then merged in one transaction. */
export async function importAll(store: RecordStore, value: unknown): Promise<ImportReport> {
  const file = parseExport(value);
  const rows: WireRecord[] = file.records;
  const result = await store.applyIncoming(rows, "import");
  return { total: rows.length, ...result };
}
