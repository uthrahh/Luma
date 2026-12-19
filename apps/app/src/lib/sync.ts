/**
 * Keeps this device in step with the user's other devices through Supabase
 * (ARCHITECTURE.md 7). Sync runs when the app opens or comes back to the
 * front, a couple of seconds after a local change, and every minute while
 * the app is in front. The session lives in device-local meta.
 */
import {
  type AuthSession,
  NotSignedInError,
  type RecordStore,
  SupabaseClient,
  SupabaseError,
  SyncEngine,
} from "@lifeos/data";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";

/** The owner's Supabase project. Override with EXPO_PUBLIC_SUPABASE_URL / _KEY for another project. */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "https://urequortpjryilczhnbu.supabase.co";
/** The project's publishable key: public by design, row-level security protects the data. */
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "sb_publishable_WIubAC2mexTBLZlPMkPS2A_YnAkV7ry";
export const syncConfigured = SUPABASE_URL !== "" && SUPABASE_KEY !== "";

const SESSION_KEY = "auth_session";
/** The account this device's data belongs to; another account can't sign in here. */
const ACCOUNT_KEY = "sync_account";
const LAST_SYNC_KEY = "last_synced_at";
const AFTER_CHANGE_MS = 2_000;
const EVERY_MS = 60_000;

export type SyncStatus = "signed_out" | "idle" | "syncing" | "offline" | "error";

export interface SyncState {
  configured: boolean;
  status: SyncStatus;
  email: string | null;
  lastSyncedAt: number | null;
  message: string | null;
}

const SIGNED_OUT: SyncState = {
  configured: syncConfigured,
  status: "signed_out",
  email: null,
  lastSyncedAt: null,
  message: null,
};

export class SyncController {
  private state: SyncState = SIGNED_OUT;
  private readonly listeners = new Set<() => void>();
  private readonly client: SupabaseClient;
  private readonly engine: SyncEngine;

  constructor(private readonly store: RecordStore) {
    this.client = new SupabaseClient({
      url: SUPABASE_URL,
      key: SUPABASE_KEY,
      storage: {
        load: async () => {
          const raw = await store.getMeta(SESSION_KEY);
          return raw ? (JSON.parse(raw) as AuthSession) : null;
        },
        save: (session) => store.setMeta(SESSION_KEY, session ? JSON.stringify(session) : ""),
      },
    });
    this.engine = new SyncEngine(store, this.client.remote());
  }

  getState = (): SyncState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  async start(): Promise<void> {
    if (!syncConfigured) return;
    const session = await this.client.session();
    const last = await this.store.getMeta(LAST_SYNC_KEY);
    this.set({ lastSyncedAt: last ? Number(last) : null });
    if (!session) return;
    this.set({ status: "idle", email: session.user.email });
    await this.syncNow();
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.claim(await this.client.signIn(email, password));
  }

  /** Returns false when the account needs its email confirmed before signing in. */
  async signUp(email: string, password: string): Promise<boolean> {
    const session = await this.client.signUp(email, password);
    if (!session) return false;
    await this.claim(session);
    return true;
  }

  sendPasswordReset(email: string): Promise<void> {
    return this.client.sendPasswordReset(email);
  }

  async signOut(): Promise<void> {
    await this.client.signOut();
    this.set({ status: "signed_out", email: null, message: null });
  }

  /** One sync pass; does nothing when signed out. Never throws. */
  async syncNow(): Promise<void> {
    if (!syncConfigured || this.state.status === "signed_out") return;
    this.set({ status: "syncing", message: null });
    try {
      const report = await this.engine.sync();
      const at = Date.now();
      await this.store.setMeta(LAST_SYNC_KEY, String(at));
      this.set({
        status: "idle",
        lastSyncedAt: at,
        message: report.conflicts > 0 ? `${report.conflicts} conflict copies kept for you to review.` : null,
      });
    } catch (error) {
      if (error instanceof NotSignedInError) {
        this.set({ status: "signed_out", email: null, message: "Signed out. Please sign in again." });
      } else if (error instanceof SupabaseError) {
        this.set({ status: "error", message: error.message });
      } else {
        // fetch rejects with a TypeError when there's no connection.
        this.set({ status: "offline", message: null });
      }
    }
  }

  private async claim(session: AuthSession): Promise<void> {
    const owner = await this.store.getMeta(ACCOUNT_KEY);
    if (owner && owner !== session.user.id) {
      await this.client.signOut();
      throw new Error(
        "This device already syncs with a different account. Sign in with that one, or export a backup and start fresh on a new install.",
      );
    }
    if (!owner) await this.store.setMeta(ACCOUNT_KEY, session.user.id);
    this.set({ status: "idle", email: session.user.email, message: null });
    await this.syncNow();
  }
}

let current: SyncController | null = null;
const noop = () => () => {};

/** Mount once inside the store: starts sync and keeps it running. */
export function useSyncHost(store: RecordStore): void {
  useEffect(() => {
    if (!syncConfigured) return;
    const controller = new SyncController(store);
    current = controller;
    emitControllerChange();
    void controller.start();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = store.subscribe(() => {
      if (store.pendingCount === 0) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void controller.syncNow(), AFTER_CHANGE_MS);
    });
    const appState = AppState.addEventListener("change", (s) => s === "active" && void controller.syncNow());
    const interval = setInterval(() => {
      if (AppState.currentState === "active") void controller.syncNow();
    }, EVERY_MS);
    return () => {
      unsubscribe();
      appState.remove();
      clearInterval(interval);
      if (timer) clearTimeout(timer);
      if (current === controller) current = null;
      emitControllerChange();
    };
  }, [store]);
}

const controllerListeners = new Set<() => void>();
function emitControllerChange() {
  for (const l of controllerListeners) l();
}
const subscribeController = (l: () => void) => {
  controllerListeners.add(l);
  return () => controllerListeners.delete(l);
};

/** The running sync controller (null before the store opens or when sync isn't configured). */
export function useSyncController(): SyncController | null {
  return useSyncExternalStore(subscribeController, () => current);
}

export function useSyncState(): SyncState {
  const controller = useSyncController();
  return useSyncExternalStore(controller?.subscribe ?? noop, controller?.getState ?? (() => SIGNED_OUT));
}
