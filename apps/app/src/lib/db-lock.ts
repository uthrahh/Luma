/**
 * Web only: one tab owns the local database (DECISIONS.md D-045). OPFS allows
 * a single open handle per file, so a second tab can't open SQLite while the
 * first has it. The owner holds the Web Lock "lifeos-db"; another tab can ask
 * it to hand over through a BroadcastChannel.
 */
import { Platform } from "react-native";

const LOCK = "lifeos-db";
const CHANNEL = "lifeos-db";
/** BroadcastChannel also delivers to other channel objects in the same page, so requests carry the sender. */
const PAGE_ID = Math.random().toString(36).slice(2);

export interface DbLock {
  /** Releases the lock (call after closing the database). */
  release(): void;
}

type Locks = {
  request(
    name: string,
    options: { ifAvailable?: boolean },
    cb: (lock: unknown) => Promise<void> | void,
  ): Promise<unknown>;
};

function locks(): Locks | null {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return null;
  return ((navigator as unknown as { locks?: Locks }).locks ?? null) as Locks | null;
}

/** Whether this platform needs the single-owner lock at all. */
export function needsDbLock(): boolean {
  return locks() !== null;
}

function hold(wait: boolean): Promise<DbLock | null> {
  const api = locks();
  if (!api) return Promise.resolve({ release() {} });
  return new Promise((resolve, reject) => {
    api
      .request(LOCK, wait ? {} : { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return;
        }
        return new Promise<void>((release) => resolve({ release: () => release() }));
      })
      .catch(reject);
  });
}

/** Take the lock if no other tab has it; null if one does. */
export function tryAcquireDbLock(): Promise<DbLock | null> {
  return hold(false);
}

/** Ask the owning tab to hand over, then wait for the lock. */
export async function takeOverDbLock(): Promise<DbLock> {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ type: "takeover", from: PAGE_ID });
  channel.close();
  const lock = await hold(true);
  if (!lock) throw new Error("Couldn't take over the database");
  return lock;
}

/** The owner listens for takeover requests. Returns an unsubscribe function. */
export function onTakeoverRequest(handler: () => void): () => void {
  if (!locks()) return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<{ type?: string; from?: string }>) => {
    if (event.data?.type === "takeover" && event.data.from !== PAGE_ID) handler();
  };
  return () => channel.close();
}
