import { type SqlDriver, type SqlValue, createMutex } from "@lifeos/data";
import { type SQLiteDatabase, openDatabaseAsync } from "expo-sqlite";

/** The device database for an account (DECISIONS.md D-036). Before sign-in everything lives in the guest database. */
export function databaseName(userId: string | null): string {
  return userId ? `lifeos-${userId}.db` : "lifeos-guest.db";
}

/**
 * SqlDriver over expo-sqlite (native SQLite on Android/iOS, WASM + OPFS on web).
 * Transactions are serialized with a mutex because the async API lets other
 * statements interleave with an open transaction on the same connection.
 */
export type ClosableDriver = SqlDriver & { close(): Promise<void> };

export function expoSqliteDriver(db: SQLiteDatabase): ClosableDriver {
  const lock = createMutex();
  let depth = 0;
  return {
    /** Waits for any open transaction, then closes the connection (web: releases the OPFS file for another tab). */
    close() {
      return lock(() => db.closeAsync());
    },
    async exec(sql) {
      await db.execAsync(sql);
    },
    async run(sql, params: readonly SqlValue[] = []) {
      await db.runAsync(sql, params as SqlValue[]);
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      return (await db.getAllAsync(sql, params as SqlValue[])) as T[];
    },
    transaction<T>(fn: () => Promise<T>): Promise<T> {
      if (depth > 0) return fn();
      return lock(async () => {
        depth += 1;
        await db.execAsync("BEGIN");
        try {
          const result = await fn();
          await db.execAsync("COMMIT");
          return result;
        } catch (error) {
          await db.execAsync("ROLLBACK");
          throw error;
        } finally {
          depth -= 1;
        }
      });
    },
  };
}

export async function openDeviceDatabase(userId: string | null): Promise<ClosableDriver> {
  const db = await openDatabaseAsync(databaseName(userId));
  await db.execAsync("PRAGMA journal_mode = WAL;");
  return expoSqliteDriver(db);
}
