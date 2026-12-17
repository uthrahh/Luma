import { CONFLICT_COPY_KINDS } from "./kinds";
import type { RecordStore, WireRecord } from "./store";

/** A row sent to the server: the record plus what it needs to detect concurrent edits. */
export interface PushRow extends WireRecord {
  /** The server version this edit was based on (null if the record was never synced). */
  baseUpdatedAt: number | null;
  /** Keep the server's version as a conflict copy if this push overwrites an edit it never saw. */
  keepConflicts: boolean;
}

export interface PushResult {
  id: string;
  /** applied: the server now holds this version. stale: the server already had a newer one. */
  status: "applied" | "stale";
}

export interface PullPage {
  rows: WireRecord[];
  /** Opaque cursor to resume from (the highest server_seq in this page). */
  cursor: string | null;
  more: boolean;
}

/** What the sync engine needs from a server. Implemented for Supabase in the app, and in memory for tests. */
export interface RemoteAdapter {
  push(rows: readonly PushRow[]): Promise<PushResult[]>;
  pull(cursor: string | null, limit: number): Promise<PullPage>;
}

export interface SyncReport {
  pulled: number;
  pushed: number;
  stale: number;
  conflicts: number;
}

const CURSOR_KEY = "pull_cursor";

/**
 * One sync pass: pull everything new (resolving conflicts on this device),
 * push the outbox, and pull once more if the server rejected anything as stale.
 * Calls overlap safely: a second call while one is running waits for it.
 */
export class SyncEngine {
  private running: Promise<SyncReport> | null = null;

  constructor(
    private readonly store: RecordStore,
    private readonly remote: RemoteAdapter,
    private readonly options: { pageSize?: number; batchSize?: number } = {},
  ) {}

  sync(): Promise<SyncReport> {
    if (!this.running) {
      this.running = this.run().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = { pulled: 0, pushed: 0, stale: 0, conflicts: 0 };
    await this.pullAll(report);
    const stale = await this.pushAll(report);
    if (stale > 0) {
      await this.pullAll(report);
      // Anything still queued after the second pull is a newer local edit: push it.
      await this.pushAll(report);
    }
    return report;
  }

  private async pullAll(report: SyncReport): Promise<void> {
    const limit = this.options.pageSize ?? 500;
    let cursor = await this.store.getMeta(CURSOR_KEY);
    for (;;) {
      const page = await this.remote.pull(cursor, limit);
      if (page.rows.length > 0) {
        const applied = await this.store.applyIncoming(page.rows, "pull");
        report.pulled += page.rows.length;
        report.conflicts += applied.conflicts;
      }
      if (page.cursor !== null && page.cursor !== cursor) {
        cursor = page.cursor;
        await this.store.setMeta(CURSOR_KEY, cursor);
      }
      if (!page.more) break;
    }
  }

  /** Returns how many rows the server rejected as stale. */
  private async pushAll(report: SyncReport): Promise<number> {
    const batchSize = this.options.batchSize ?? 200;
    let staleTotal = 0;
    const attempted = new Set<string>();
    for (;;) {
      const batch = this.store
        .pendingRecords(batchSize + attempted.size)
        .filter((r) => !attempted.has(r.id))
        .slice(0, batchSize);
      if (batch.length === 0) break;
      const rows: PushRow[] = batch.map((r) => ({
        id: r.id,
        kind: r.kind,
        data: r.data,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        deletedAt: r.deletedAt,
        deviceId: r.deviceId,
        baseUpdatedAt: r.baseUpdatedAt,
        keepConflicts: CONFLICT_COPY_KINDS.has(r.kind),
      }));
      const results = await this.remote.push(rows);
      const status = new Map(results.map((x) => [x.id, x.status]));
      const applied = rows
        .filter((r) => status.get(r.id) === "applied")
        .map((r) => ({ id: r.id, updatedAt: r.updatedAt }));
      await this.store.markPushed(applied);
      report.pushed += applied.length;
      const stale = rows.length - applied.length;
      report.stale += stale;
      staleTotal += stale;
      for (const r of rows) attempted.add(r.id);
    }
    return staleTotal;
  }
}
