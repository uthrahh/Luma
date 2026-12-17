import { type Kind, type KindData, RecordStore, type StoredRecord, buildSeed } from "@lifeos/data";
import { getRandomBytes } from "expo-crypto";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { openDeviceDatabase } from "./sqlite-driver";
import { STARTER_FILES } from "./starter";

const StoreContext = createContext<RecordStore | null>(null);

type OpenState = { status: "loading" } | { status: "ready"; store: RecordStore } | { status: "error"; error: Error };

/** Opens the device database, loads the starter kit (idempotent), and provides the store to the app. */
export async function openStore(): Promise<RecordStore> {
  const driver = await openDeviceDatabase(null);
  const store = await RecordStore.open(driver, { randomBytes: (n) => getRandomBytes(n) });
  const starter = buildSeed(STARTER_FILES);
  if (starter.errors.length > 0) console.warn("Starter kit problems:", starter.errors);
  await store.applySeed(starter.records, "starter");
  return store;
}

export function StoreProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: (state: OpenState) => ReactNode;
}) {
  const [state, setState] = useState<OpenState>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    openStore().then(
      (store) => !cancelled && setState({ status: "ready", store }),
      (error: unknown) =>
        !cancelled && setState({ status: "error", error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      cancelled = true;
    };
  }, []);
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
