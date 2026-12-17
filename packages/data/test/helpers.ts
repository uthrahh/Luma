import { randomBytes } from "node:crypto";
import initSqlJs, { type Database } from "sql.js";
import { type SqlDriver, type SqlValue, createMutex } from "../src/driver";
import { RecordStore } from "../src/store";

const SQL = await initSqlJs();

/** A SqlDriver over sql.js (SQLite compiled to WASM), the same engine family the web app uses. */
export function sqlJsDriver(db: Database = new SQL.Database()): SqlDriver & { raw: Database } {
  const lock = createMutex();
  let inTransaction = false;
  const driver = {
    raw: db,
    async exec(sql: string) {
      db.exec(sql);
    },
    async run(sql: string, params: readonly SqlValue[] = []) {
      db.run(sql, params as SqlValue[]);
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      try {
        stmt.bind(params as SqlValue[]);
        const out: T[] = [];
        while (stmt.step()) out.push(stmt.getAsObject() as T);
        return out;
      } finally {
        stmt.free();
      }
    },
    transaction<T>(fn: () => Promise<T>): Promise<T> {
      if (inTransaction) return fn();
      return lock(async () => {
        inTransaction = true;
        db.exec("BEGIN");
        try {
          const result = await fn();
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        } finally {
          inTransaction = false;
        }
      });
    },
  };
  return driver;
}

/** A manually advanced clock so tests control which edit is "later". */
export function fakeTime(start = 1_700_000_000_000) {
  let t = start;
  return {
    now: () => t,
    advance(ms = 1000) {
      t += ms;
      return t;
    },
  };
}

export async function openStore(time = fakeTime(), db = sqlJsDriver()) {
  const store = await RecordStore.open(db, { now: time.now, randomBytes: (n) => new Uint8Array(randomBytes(n)) });
  return { store, db, time };
}
