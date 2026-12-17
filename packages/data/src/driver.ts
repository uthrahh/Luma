/**
 * The smallest SQLite surface the data layer needs. The app wraps expo-sqlite
 * (native and web/WASM); tests wrap sql.js. Keeping it this small keeps every
 * repository testable in Node.
 */
export type SqlValue = string | number | null;

export interface SqlDriver {
  /** Run one or more statements with no parameters (migrations). */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
  all<T = Record<string, SqlValue>>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  /**
   * Run `fn` atomically. Calls are serialized by the driver: a transaction never
   * interleaves with another one.
   */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** Serializes async work so transactions on a single connection never interleave. */
export function createMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return function lock<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn, fn);
    tail = result.catch(() => undefined);
    return result;
  };
}
