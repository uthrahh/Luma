import type { SqlDriver } from "./driver";

/**
 * Local schema. Every record kind lives in one `records` table (see
 * DECISIONS.md D-040); typed shapes are enforced by the Zod schemas in
 * kinds.ts. Migrations only ever add: never drop or rewrite user data here.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "records, outbox, meta",
    sql: `
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS records (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted_at INTEGER,
        device_id TEXT NOT NULL,
        base_updated_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS records_kind ON records (kind);
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY NOT NULL,
        queued_at INTEGER NOT NULL
      );
    `,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export async function getSchemaVersion(db: SqlDriver): Promise<number> {
  const exists = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'",
  );
  if (exists.length === 0) return 0;
  const rows = await db.all<{ value: string }>("SELECT value FROM meta WHERE key = 'schema_version'");
  return rows[0] ? Number(rows[0].value) : 0;
}

/** Bring the database up to the latest version. Each step is atomic. Refuses to open a newer database. */
export async function migrate(db: SqlDriver, migrations: readonly Migration[] = MIGRATIONS): Promise<number> {
  const current = await getSchemaVersion(db);
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    throw new Error(
      `This database was written by a newer version of LifeOS (schema ${current}, this app knows ${latest}). Update the app.`,
    );
  }
  for (const m of migrations) {
    if (m.version <= current) continue;
    await db.transaction(async () => {
      await db.exec(m.sql);
      await db.run("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)", [String(m.version)]);
    });
  }
  return getSchemaVersion(db);
}
