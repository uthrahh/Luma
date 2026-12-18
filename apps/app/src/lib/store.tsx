import { type Kind, type KindData, RecordStore, type StoredRecord, buildSeed } from "@lifeos/data";
import { getRandomBytes } from "expo-crypto";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type DbLock, onTakeoverRequest, takeOverDbLock, tryAcquireDbLock } from "./db-lock";
import { type ClosableDriver, openDeviceDatabase } from "./sqlite-driver";
import { STARTER_FILES } from "./starter";

const StoreContext = createContext<RecordStore | null>(null);

export type OpenState =
  | { status: "loading" }
  | { status: "ready"; store: RecordStore }
  | { status: "error"; error: Error }
  /** Web: another tab has the database. */
  | { status: "busy"; takeOver: () => void }
  /** Web: this tab handed the database to another tab. */
  | { status: "moved"; takeOver: () => void };

/** Opens the device database and loads the starter kit (idempotent). */
export async function openStore(driver: ClosableDriver): Promise<RecordStore> {
  const store = await RecordStore.open(driver, { randomBytes: (n) => getRandomBytes(n) });
  const starter = buildSeed(STARTER_FILES);
  if (starter.errors.length > 0) console.warn("Starter kit problems:", starter.errors);
  await store.applySeed(starter.records, "starter");
  return store;
}

const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

type Session = { store: RecordStore; driver: ClosableDriver; lock: DbLock };

/** One open database per page, shared by every mount (effects can run twice in development). */
let session: Promise<Session | "busy"> | null = null;

/** The previous tab's database worker can take a moment to let go of the files after a handover. */
const FILE_BUSY = /Access Handle|createSyncAccessHandle|NoModificationAllowed/i;

async function openDriverWithRetry(): Promise<ClosableDriver> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await openDeviceDatabase(null);
    } catch (error) {
      if (attempt >= 20 || !FILE_BUSY.test(asError(error).message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function openSession(lock: DbLock | null): Promise<Session | "busy"> {
  if (!lock) return "busy";
  try {
    const driver = await openDriverWithRetry();
    return { store: await openStore(driver), driver, lock };
  } catch (error) {
    lock.release();
    throw error;
  }
}

/**
 * The open store for code outside React: the home-screen widget task and its
 * chooser screen. They share the app's store when the app is running, so
 * every write lands in the same in-memory store and outbox.
 */
export async function sharedStore(): Promise<RecordStore> {
  session ??= tryAcquireDbLock().then(openSession);
  const result = await session;
  if (result === "busy") throw new Error("LifeOS is open in another tab");
  return result.store;
}

/** Opens the store (taking the single-tab lock on web) and provides it to the app. */
export function StoreProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: (state: OpenState) => ReactNode;
}) {
  const [state, setState] = useState<OpenState>({ status: "loading" });

  const follow = useCallback((pending: Promise<Session | "busy">, alive: () => boolean, takeOver: () => void) => {
    pending.then(
      (result) =>
        alive() &&
        setState(result === "busy" ? { status: "busy", takeOver } : { status: "ready", store: result.store }),
      (error: unknown) => alive() && setState({ status: "error", error: asError(error) }),
    );
  }, []);

  useEffect(() => {
    let alive = true;
    const isAlive = () => alive;
    const takeOver = () => {
      setState({ status: "loading" });
      session = takeOverDbLock().then(openSession);
      follow(session, isAlive, takeOver);
    };
    session ??= tryAcquireDbLock().then(openSession);
    follow(session, isAlive, takeOver);

    const stop = onTakeoverRequest(async () => {
      const current = await session?.catch(() => null);
      if (!current || current === "busy") return;
      session = null;
      if (alive) setState({ status: "moved", takeOver });
      // Let any write in progress finish, then reload. Closing the connection doesn't free the
      // database files on the web (the SQLite worker keeps them open), but unloading the page does,
      // and it releases the lock at the same moment. The reloaded tab then shows "open in another tab".
      await current.driver.close().catch(() => {});
      window.location.reload();
    });
    return () => {
      alive = false;
      stop();
    };
  }, [follow]);

  if (state.status !== "ready") return <>{fallback(state)}</>;
  return <StoreContext.Provider value={state.store}>{children}</StoreContext.Provider>;
}

export function useStore(): RecordStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}

/** A per-kind version counter that changes whenever a record of that kind changes. */
function useKindVersion(kinds: readonly string[]): number {
  const store = useStore();
  const version = useRef(0);
  const key = kinds.join("|");
  const subscribe = useMemo(
    () => (onChange: () => void) =>
      store.subscribe((changes) => {
        if (changes.some((c) => kinds.includes(c.kind))) {
          version.current += 1;
          onChange();
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, key],
  );
  return useSyncExternalStore(subscribe, () => version.current);
}

/** Live list of a kind; re-renders only when that kind changes. */
export function useRecords<K extends Kind>(kind: K): StoredRecord<KindData<K>>[] {
  const store = useStore();
  const version = useKindVersion([kind]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => store.list(kind), [store, kind, version]);
}

/** Recompute a value whenever any of the given kinds change, or any of `deps` change. */
export function useDerived<T>(
  kinds: readonly Kind[],
  compute: (store: RecordStore) => T,
  deps: readonly unknown[] = [],
): T {
  const store = useStore();
  const version = useKindVersion(kinds);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => compute(store), [store, version, ...deps]);
}

/** Number of local changes waiting to sync. */
export function usePendingCount(): number {
  const store = useStore();
  const version = useRef(0);
  const subscribe = useMemo(
    () => (onChange: () => void) => store.subscribe(() => ((version.current += 1), onChange())),
    [store],
  );
  useSyncExternalStore(subscribe, () => version.current);
  return store.pendingCount;
}
