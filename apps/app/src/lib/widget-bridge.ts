/**
 * Web widget windows (ARCHITECTURE.md 9.3). A pop-out or always-on-top widget
 * window never opens the database. The tab that owns it (D-045) publishes
 * snapshots over a BroadcastChannel and applies the taps widgets send back.
 */
import { type RecordStore, allWidgetSnapshots, applyWidgetAction, widgetSnapshot } from "@lifeos/data";
import type { WidgetAction, WidgetSnapshot } from "@lifeos/domain";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { deviceTimeZone, minuteOfDay, today } from "./today";

const CHANNEL = "lifeos-widgets";
const CACHE_PREFIX = "lifeos-widget:";
/** A widget window counts as live while it has heard from the app within this long. */
const LIVE_MS = 25_000;
const HELLO_MS = 10_000;

type Message =
  | { type: "hello"; widgetId: string; page?: number }
  | { type: "action"; widgetId: string; action: WidgetAction }
  | { type: "snapshot"; snapshot: WidgetSnapshot }
  | { type: "gone"; widgetId: string }
  | { type: "error"; widgetId: string; message: string };

export const widgetWindowsSupported = Platform.OS === "web" && typeof BroadcastChannel !== "undefined";

export function widgetContext() {
  return { today: today(), minuteOfDay: minuteOfDay(), timeZone: deviceTimeZone() };
}

function cache(snapshot: WidgetSnapshot) {
  try {
    localStorage.setItem(CACHE_PREFIX + snapshot.widgetId, JSON.stringify(snapshot));
  } catch {
    // Storage full or blocked: widgets still work while the app is open.
  }
}

function cached(widgetId: string): WidgetSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + widgetId);
    return raw ? (JSON.parse(raw) as WidgetSnapshot) : null;
  } catch {
    return null;
  }
}

/** Runs in the tab that owns the database: answers widget windows and keeps them current. */
export function useWidgetHost(store: RecordStore) {
  useEffect(() => {
    if (!widgetWindowsSupported) return;
    const channel = new BroadcastChannel(CHANNEL);
    const post = (message: Message) => channel.postMessage(message);
    // Only do the work while a widget window is listening (they say hello every 10 s).
    let lastHello = 0;
    /** The journal page each open window shows. */
    const pageFor = new Map<string, number>();
    const listening = () => Date.now() - lastHello < LIVE_MS;
    const publishAll = () => {
      if (!listening()) return;
      const ctx = widgetContext();
      for (const snapshot of allWidgetSnapshots(store, ctx)) {
        const page = pageFor.get(snapshot.widgetId);
        const shown =
          page === undefined ? snapshot : (widgetSnapshot(store, snapshot.widgetId, ctx, { page }) ?? snapshot);
        cache(shown);
        post({ type: "snapshot", snapshot: shown });
      }
    };
    const publishOne = (widgetId: string) => {
      const page = pageFor.get(widgetId);
      const snapshot = widgetSnapshot(store, widgetId, widgetContext(), page === undefined ? {} : { page });
      if (!snapshot) return post({ type: "gone", widgetId });
      cache(snapshot);
      post({ type: "snapshot", snapshot });
    };

    channel.onmessage = (event: MessageEvent<Message>) => {
      const message = event.data;
      if (message.type === "hello") {
        lastHello = Date.now();
        if (message.page !== undefined) pageFor.set(message.widgetId, message.page);
        publishOne(message.widgetId);
      }
      if (message.type === "action") {
        applyWidgetAction(store, message.action).then(
          () => publishOne(message.widgetId),
          (error: unknown) =>
            post({
              type: "error",
              widgetId: message.widgetId,
              message: error instanceof Error ? error.message : String(error),
            }),
        );
      }
    };

    // Any change can affect a widget; coalesce bursts (an import, a sync) into one publish.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = store.subscribe(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        publishAll();
      }, 50);
    });

    // Day rollover and "now" in the schedule move with the clock.
    const tick = setInterval(publishAll, 60_000);

    return () => {
      unsubscribe();
      clearInterval(tick);
      if (timer) clearTimeout(timer);
      channel.close();
    };
  }, [store]);
}

export interface WidgetFeed {
  snapshot: WidgetSnapshot | null;
  /** False when no LifeOS tab has answered recently: the snapshot may be stale. */
  live: boolean;
  gone: boolean;
  error: string | null;
  send: (action: WidgetAction) => void;
}

/** Runs in a widget window: shows the latest snapshot and sends taps to the app. */
export function useWidgetFeed(widgetId: string): WidgetFeed {
  const [snapshot, setSnapshot] = useState<WidgetSnapshot | null>(() =>
    widgetWindowsSupported ? cached(widgetId) : null,
  );
  const [lastHeard, setLastHeard] = useState(0);
  const [mountedAt] = useState(() => Date.now());
  const [now, setNow] = useState(mountedAt);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const page = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!widgetWindowsSupported) return;
    const ch = new BroadcastChannel(CHANNEL);
    channel.current = ch;
    ch.onmessage = (event: MessageEvent<Message>) => {
      const m = event.data;
      if (m.type === "snapshot" && m.snapshot.widgetId === widgetId) {
        setSnapshot(m.snapshot);
        setGone(false);
        setError(null);
        setLastHeard(Date.now());
      } else if (m.type === "gone" && m.widgetId === widgetId) {
        setGone(true);
        setLastHeard(Date.now());
      } else if (m.type === "error" && m.widgetId === widgetId) {
        setError(m.message);
      }
    };
    const hello = () => {
      ch.postMessage({ type: "hello", widgetId, page: page.current } satisfies Message);
      setNow(Date.now());
    };
    hello();
    const timer = setInterval(hello, HELLO_MS);
    const firstCheck = setTimeout(() => setNow(Date.now()), 2_000);
    const onVisible = () => document.visibilityState === "visible" && hello();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      clearTimeout(firstCheck);
      document.removeEventListener("visibilitychange", onVisible);
      ch.close();
      channel.current = null;
    };
  }, [widgetId]);

  const send = useCallback(
    (action: WidgetAction) => {
      setError(null);
      if (action.type === "flip_page") {
        page.current = action.page;
        channel.current?.postMessage({ type: "hello", widgetId, page: action.page } satisfies Message);
        return;
      }
      channel.current?.postMessage({ type: "action", widgetId, action } satisfies Message);
    },
    [widgetId],
  );

  // Before the first answer, give the app 2 s rather than flashing "not updating".
  const live = lastHeard > 0 ? now - lastHeard < LIVE_MS : now - mountedAt < 2_000;
  return { snapshot, live, gone, error, send };
}
