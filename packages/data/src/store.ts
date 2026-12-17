import { type Clock, createClock, isNewer, uuidv4 } from "@lifeos/domain";
import type { SqlDriver, SqlValue } from "./driver";
import { CONFLICT_COPY_KINDS, type Kind, type KindData, validateData } from "./kinds";
import { migrate } from "./migrations";

export interface StoredRecord<T = Record<string, unknown>> {
  id: string;
  kind: string;
  data: T;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
  /** The server version this local version was based on; null if never synced. */
  baseUpdatedAt: number | null;
}

/** A record as it travels between devices, the server and export files. */
export interface WireRecord {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deviceId: string;
}

export type ChangeListener = (changed: readonly { id: string; kind: string }[]) => void;

export interface StoreOptions {
  now?: () => number;
  randomBytes: (length: number) => Uint8Array;
}

/** Seed layers write fixed, tiny timestamps so any real edit (clock ≈ now) always wins a merge. */
export const SEED_DEVICE = "seed";
export const SEED_LAYER_TIMESTAMP = { starter: 1, personal: 2 } as const;

interface RecordRow {
  id: string;
  kind: string;
  data: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  device_id: string;
  base_updated_at: number | null;
}

function fromRow(row: RecordRow): StoredRecord {
  return {
    id: row.id,
    kind: row.kind,
    data: JSON.parse(row.data) as Record<string, unknown>,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    deviceId: row.device_id,
    baseUpdatedAt: row.base_updated_at,
  };
}

export function toWire(r: StoredRecord): WireRecord {
  return {
    id: r.id,
    kind: r.kind,
    data: r.data,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    deletedAt: r.deletedAt,
    deviceId: r.deviceId,
  };
}

function sameContent(a: WireRecord, b: WireRecord): boolean {
  return a.deletedAt === b.deletedAt && JSON.stringify(a.data) === JSON.stringify(b.data);
}

export interface ApplyReport {
  applied: number;
  kept: number;
  conflicts: number;
}

/**
 * Local source of truth. Reads come from memory (fast enough for < 100 ms
 * logging); every write goes to SQLite together with an outbox entry in one
 * transaction, so nothing is acknowledged that isn't on disk.
 */
export class RecordStore {
  private readonly records = new Map<string, StoredRecord>();
  private readonly byKind = new Map<string, Set<string>>();
  private readonly outbox = new Set<string>();
  private readonly listeners = new Set<ChangeListener>();

  private constructor(
    private readonly db: SqlDriver,
    readonly deviceId: string,
    private readonly clock: Clock,
    private readonly randomBytes: (length: number) => Uint8Array,
  ) {}

  static async open(db: SqlDriver, options: StoreOptions): Promise<RecordStore> {
    await migrate(db);
    const now = options.now ?? Date.now;
    const meta = await db.all<{ key: string; value: string }>("SELECT key, value FROM meta");
    let deviceId = meta.find((m) => m.key === "device_id")?.value;
    if (!deviceId) {
      deviceId = uuidv4(options.randomBytes);
      await db.run("INSERT INTO meta (key, value) VALUES ('device_id', ?)", [deviceId]);
    }
    const rows = await db.all<RecordRow>("SELECT * FROM records");
    const outbox = await db.all<{ id: string }>("SELECT id FROM outbox");
    const maxUpdated = rows.reduce((m, r) => Math.max(m, r.updated_at), 0);
    const store = new RecordStore(db, deviceId, createClock(now, maxUpdated), options.randomBytes);
    for (const row of rows) store.remember(fromRow(row));
    for (const o of outbox) store.outbox.add(o.id);
    return store;
  }

  // ---------- reads ----------

  get<K extends Kind>(id: string, kind?: K): StoredRecord<KindData<K>> | undefined {
    const r = this.records.get(id);
    if (!r || r.deletedAt !== null || (kind && r.kind !== kind)) return undefined;
    return r as StoredRecord<KindData<K>>;
  }

  /** Live (not deleted) records of a kind. */
  list<K extends Kind>(kind: K): StoredRecord<KindData<K>>[] {
    const ids = this.byKind.get(kind);
    if (!ids) return [];
    const out: StoredRecord<KindData<K>>[] = [];
    for (const id of ids) {
      const r = this.records.get(id);
      if (r && r.deletedAt === null) out.push(r as StoredRecord<KindData<K>>);
    }
    return out;
  }

  findByKey<K extends Kind>(kind: K, key: string): StoredRecord<KindData<K>> | undefined {
    return this.list(kind).find((r) => (r.data as { key?: string }).key === key);
  }

  /** Every record including deleted ones (export, tests). */
  all(): StoredRecord[] {
    return [...this.records.values()];
  }

  get pendingCount(): number {
    return this.outbox.size;
  }

  isPending(id: string): boolean {
    return this.outbox.has(id);
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------- writes ----------

  newId(): string {
    return uuidv4(this.randomBytes);
  }

  /** Create or replace a record. Data is validated and defaults applied. */
  async put<K extends Kind>(
    kind: K,
    data: KindData<K> | Record<string, unknown>,
    id?: string,
  ): Promise<StoredRecord<KindData<K>>> {
    const valid = validateData(kind, data);
    if (!valid.ok) throw new Error(valid.error);
    const recordId = id ?? this.newId();
    const existing = this.records.get(recordId);
    if (existing && existing.kind !== kind) throw new Error(`Record ${recordId} is a ${existing.kind}, not a ${kind}`);
    const now = this.clock.next();
    const record: StoredRecord = {
      id: recordId,
      kind,
      data: valid.data,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
      deviceId: this.deviceId,
      baseUpdatedAt: existing?.baseUpdatedAt ?? null,
    };
    await this.commitLocal([record]);
    return record as StoredRecord<KindData<K>>;
  }

  /** Merge a partial change into an existing record. */
  async update<K extends Kind>(kind: K, id: string, patch: Partial<KindData<K>> | Record<string, unknown>) {
    const existing = this.get(id, kind);
    if (!existing) throw new Error(`No ${kind} with id ${id}`);
    return this.put(kind, { ...(existing.data as Record<string, unknown>), ...patch }, id);
  }

  /** Soft delete: the record stays (and syncs) with deleted_at set, so the delete reaches every device. */
  async remove(id: string): Promise<void> {
    const existing = this.records.get(id);
    if (!existing || existing.deletedAt !== null) return;
    const now = this.clock.next();
    await this.commitLocal([{ ...existing, updatedAt: now, deletedAt: now, deviceId: this.deviceId }]);
  }

  /** Writes made on this device: memory first (instant UI), then disk + outbox atomically; memory is rolled back on failure. */
  private async commitLocal(records: StoredRecord[]): Promise<void> {
    const previous = records.map((r) => this.records.get(r.id));
    for (const r of records) this.remember(r);
    this.emit(records);
    try {
      await this.db.transaction(async () => {
        for (const r of records) {
          await this.writeRow(r);
          await this.db.run("INSERT OR REPLACE INTO outbox (id, queued_at) VALUES (?, ?)", [r.id, r.updatedAt]);
        }
      });
      for (const r of records) this.outbox.add(r.id);
    } catch (error) {
      records.forEach((r, i) => {
        const prev = previous[i];
        if (prev) this.remember(prev);
        else this.forget(r.id, r.kind);
      });
      this.emit(records);
      throw error;
    }
  }

  // ---------- merging (sync pull, import, seed) ----------

  /**
   * Merge records from elsewhere with last-write-wins per record.
   * - `pull`: rows come from the server; applied rows count as synced.
   * - `import`: rows come from an export file; applied rows are queued for upload.
   * When an incoming row beats a local edit that hasn't been uploaded yet, and
   * the kind holds long text, the local version is kept as a conflict copy.
   */
  async applyIncoming(rows: readonly WireRecord[], source: "pull" | "import"): Promise<ApplyReport> {
    const report: ApplyReport = { applied: 0, kept: 0, conflicts: 0 };
    const writes: { record: StoredRecord; queue: boolean; unqueue: boolean }[] = [];
    for (const row of rows) {
      this.clock.observe(row.updatedAt);
      const local = this.records.get(row.id);
      if (local && !isNewer(row, local)) {
        report.kept += 1;
        if (source === "pull" && local.updatedAt === row.updatedAt && local.deviceId === row.deviceId) {
          // The server echoed our own version: it's synced.
          writes.push({ record: { ...local, baseUpdatedAt: row.updatedAt }, queue: false, unqueue: true });
        }
        continue;
      }
      const localEdit = local && this.outbox.has(local.id) && local.deviceId !== SEED_DEVICE;
      if (local && localEdit && CONFLICT_COPY_KINDS.has(local.kind) && !sameContent(row, toWire(local))) {
        const now = this.clock.next();
        writes.push({
          record: {
            id: this.newId(),
            kind: "conflict_copy",
            data: {
              kind: local.kind,
              recordId: local.id,
              data: local.data,
              updatedAt: local.updatedAt,
              deviceId: local.deviceId,
            },
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            deviceId: this.deviceId,
            baseUpdatedAt: null,
          },
          queue: true,
          unqueue: false,
        });
        report.conflicts += 1;
      }
      writes.push({
        record: {
          ...row,
          baseUpdatedAt: source === "pull" ? row.updatedAt : (local?.baseUpdatedAt ?? null),
        },
        queue: source === "import",
        unqueue: source === "pull",
      });
      report.applied += 1;
    }
    await this.commitMerged(writes);
    return report;
  }

  /**
   * Seed rows: inserted if missing, replaced only while still pristine (never
   * edited on any device), never overwriting something the user changed or deleted.
   */
  async applySeed(
    rows: readonly { id: string; kind: string; data: Record<string, unknown> }[],
    layer: keyof typeof SEED_LAYER_TIMESTAMP,
  ) {
    const ts = SEED_LAYER_TIMESTAMP[layer];
    const writes: { record: StoredRecord; queue: boolean; unqueue: boolean }[] = [];
    let inserted = 0;
    let skipped = 0;
    for (const row of rows) {
      const valid = validateData(row.kind, row.data);
      if (!valid.ok) throw new Error(`Seed ${row.id}: ${valid.error}`);
      const local = this.records.get(row.id);
      const pristine = local && local.deviceId === SEED_DEVICE && local.updatedAt <= ts && local.deletedAt === null;
      if (local && !pristine) {
        skipped += 1;
        continue;
      }
      if (local && local.updatedAt === ts && JSON.stringify(local.data) === JSON.stringify(valid.data)) {
        skipped += 1;
        continue;
      }
      writes.push({
        record: {
          id: row.id,
          kind: row.kind,
          data: valid.data,
          createdAt: local?.createdAt ?? ts,
          updatedAt: ts,
          deletedAt: null,
          deviceId: SEED_DEVICE,
          baseUpdatedAt: local?.baseUpdatedAt ?? null,
        },
        queue: true,
        unqueue: false,
      });
      inserted += 1;
    }
    await this.commitMerged(writes);
    return { inserted, skipped };
  }

  private async commitMerged(writes: { record: StoredRecord; queue: boolean; unqueue: boolean }[]): Promise<void> {
    if (writes.length === 0) return;
    await this.db.transaction(async () => {
      for (const w of writes) {
        await this.writeRow(w.record);
        if (w.queue)
          await this.db.run("INSERT OR REPLACE INTO outbox (id, queued_at) VALUES (?, ?)", [
            w.record.id,
            w.record.updatedAt,
          ]);
        if (w.unqueue) await this.db.run("DELETE FROM outbox WHERE id = ?", [w.record.id]);
      }
    });
    for (const w of writes) {
      this.remember(w.record);
      if (w.queue) this.outbox.add(w.record.id);
      if (w.unqueue) this.outbox.delete(w.record.id);
    }
    this.emit(writes.map((w) => w.record));
  }

  // ---------- outbox (used by the sync engine) ----------

  pendingRecords(limit = 200): StoredRecord[] {
    const out: StoredRecord[] = [];
    for (const id of this.outbox) {
      const r = this.records.get(id);
      if (r) out.push(r);
      if (out.length >= limit) break;
    }
    return out;
  }

  /** The server stored these exact versions; clear them from the outbox unless they changed meanwhile. */
  async markPushed(pushed: readonly { id: string; updatedAt: number }[]): Promise<void> {
    const done = pushed.filter((p) => this.records.get(p.id)?.updatedAt === p.updatedAt);
    if (done.length === 0) return;
    await this.db.transaction(async () => {
      for (const p of done) {
        await this.db.run("DELETE FROM outbox WHERE id = ?", [p.id]);
        await this.db.run("UPDATE records SET base_updated_at = ? WHERE id = ?", [p.updatedAt, p.id]);
      }
    });
    for (const p of done) {
      this.outbox.delete(p.id);
      const r = this.records.get(p.id);
      if (r) r.baseUpdatedAt = p.updatedAt;
    }
  }

  async getMeta(key: string): Promise<string | null> {
    const rows = await this.db.all<{ value: string }>("SELECT value FROM meta WHERE key = ?", [key]);
    return rows[0]?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", [key, value]);
  }

  // ---------- internals ----------

  private async writeRow(r: StoredRecord): Promise<void> {
    const params: SqlValue[] = [
      r.id,
      r.kind,
      JSON.stringify(r.data),
      r.createdAt,
      r.updatedAt,
      r.deletedAt,
      r.deviceId,
      r.baseUpdatedAt,
    ];
    await this.db.run(
      `INSERT INTO records (id, kind, data, created_at, updated_at, deleted_at, device_id, base_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, data = excluded.data, created_at = excluded.created_at,
         updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, device_id = excluded.device_id,
         base_updated_at = excluded.base_updated_at`,
      params,
    );
  }

  private remember(r: StoredRecord): void {
    this.records.set(r.id, r);
    let ids = this.byKind.get(r.kind);
    if (!ids) this.byKind.set(r.kind, (ids = new Set()));
    ids.add(r.id);
  }

  private forget(id: string, kind: string): void {
    this.records.delete(id);
    this.byKind.get(kind)?.delete(id);
  }

  private emit(records: readonly { id: string; kind: string }[]): void {
    const changed = records.map((r) => ({ id: r.id, kind: r.kind }));
    for (const listener of this.listeners) listener(changed);
  }
}
