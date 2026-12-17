import { clone } from "./clone";
import { isNewer } from "@lifeos/domain";
import type { WireRecord } from "./store";
import type { PullPage, PushResult, PushRow, RemoteAdapter } from "./sync";

/**
 * In-memory server with exactly the rules of `supabase/migrations/*_sync.sql`.
 * It is the executable spec for the SQL function and the server used by the
 * sync tests. One instance = one user's data.
 */
export class MemoryServer {
  private readonly rows = new Map<string, WireRecord & { seq: number }>();
  private seq = 0;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => `server-${Math.random().toString(16).slice(2)}`,
  ) {}

  push(rows: readonly PushRow[]): PushResult[] {
    return rows.map((row) => {
      const current = this.rows.get(row.id);
      if (current && !isNewer(row, current)) return { id: row.id, status: "stale" as const };
      if (
        current &&
        row.keepConflicts &&
        current.deletedAt === null &&
        current.deviceId !== row.deviceId &&
        row.baseUpdatedAt !== current.updatedAt
      ) {
        // This push overwrites a version its device never saw: keep that version.
        const ts = Math.max(this.now(), row.updatedAt + 1);
        this.store({
          id: this.newId(),
          kind: "conflict_copy",
          data: {
            kind: current.kind,
            recordId: current.id,
            data: current.data,
            updatedAt: current.updatedAt,
            deviceId: current.deviceId,
          },
          createdAt: ts,
          updatedAt: ts,
          deletedAt: null,
          deviceId: "server",
        });
      }
      const { baseUpdatedAt: _b, keepConflicts: _k, ...record } = row;
      this.store(record);
      return { id: row.id, status: "applied" as const };
    });
  }

  pull(cursor: string | null, limit: number): PullPage {
    const after = cursor === null ? 0 : Number(cursor);
    const page = [...this.rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq);
    const rows = page.slice(0, limit);
    const last = rows.at(-1);
    return {
      rows: rows.map(({ seq: _s, ...r }) => clone(r)),
      cursor: last ? String(last.seq) : cursor,
      more: page.length > limit,
    };
  }

  get(id: string): WireRecord | undefined {
    const r = this.rows.get(id);
    if (!r) return undefined;
    const { seq: _s, ...rest } = r;
    return rest;
  }

  all(): WireRecord[] {
    return [...this.rows.keys()].map((id) => this.get(id)!);
  }

  /** An adapter as a device would see it (async, structured-cloned like a network hop). */
  adapter(): RemoteAdapter {
    return {
      push: async (rows) => this.push(clone(rows)),
      pull: async (cursor, limit) => this.pull(cursor, limit),
    };
  }

  private store(record: WireRecord): void {
    this.seq += 1;
    this.rows.set(record.id, { ...clone(record), seq: this.seq });
  }
}
