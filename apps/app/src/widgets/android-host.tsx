/**
 * Android home-screen widgets (ARCHITECTURE.md 9.4). Three widget sizes appear
 * in the launcher; each placed widget shows one of your LifeOS widgets, chosen
 * when it's added. Taps run here in the background, write through the same
 * store as the app, then redraw every placed widget.
 */
import {
  type RecordStore,
  applyWidgetAction,
  placeWidget,
  placedPage,
  placedWidget,
  setPlacedPage,
  unplaceWidget,
  widgetSnapshot,
} from "@lifeos/data";
import type { WidgetAction, WidgetSize } from "@lifeos/domain";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import {
  type WidgetConfigurationScreen,
  type WidgetInfo,
  type WidgetTaskHandlerProps,
  registerWidgetConfigurationScreen,
  registerWidgetTaskHandler,
  requestPinWidget,
  requestWidgetUpdate,
} from "react-native-android-widget";
import { sharedStore } from "../lib/store";
import { widgetContext } from "../lib/widget-bridge";
import { ACT, renderHomeWidget, renderMessage, sizeFor } from "./android-render";

export const PROVIDERS = ["LifeOSSmall", "LifeOSWide", "LifeOSLarge"] as const;
const PROVIDER_FOR: Record<WidgetSize, (typeof PROVIDERS)[number]> = {
  small: "LifeOSSmall",
  medium: "LifeOSWide",
  large: "LifeOSLarge",
};

export const homeScreenWidgetsSupported = Platform.OS === "android";

const PENDING_PIN = "pending_pin";
const PIN_WINDOW_MS = 5 * 60_000;

/** What one placed widget should look like right now. */
export async function renderPlaced(store: RecordStore, info: WidgetInfo) {
  const widgetId = await placedWidget(store, info.widgetId);
  if (!widgetId) {
    return renderMessage("Choose what this shows", "Hold the widget and open its settings, or tap to open LifeOS.");
  }
  const snapshot = widgetSnapshot(store, widgetId, widgetContext(), {
    size: sizeFor(info),
    page: await placedPage(store, info.widgetId),
  });
  if (!snapshot) return renderMessage("This widget was deleted", "Hold it and open its settings to pick another.");
  return renderHomeWidget(snapshot, info);
}

/** Redraw every LifeOS widget on the home screen. */
export async function refreshHomeScreenWidgets(store?: RecordStore): Promise<void> {
  if (!homeScreenWidgetsSupported) return;
  const s = store ?? (await sharedStore());
  await Promise.all(
    PROVIDERS.map((widgetName) => requestWidgetUpdate({ widgetName, renderWidget: (info) => renderPlaced(s, info) })),
  );
}

/** Ask the launcher to add this LifeOS widget to the home screen. False if the launcher can't. */
export async function pinToHomeScreen(store: RecordStore, widgetId: string, size: WidgetSize): Promise<boolean> {
  await store.setMeta(PENDING_PIN, JSON.stringify({ widgetId, at: Date.now() }));
  return requestPinWidget({ widgetName: PROVIDER_FOR[size] });
}

/** The widget the user just asked to pin, if that was recent. */
export async function pendingPin(store: RecordStore): Promise<string | null> {
  try {
    const raw = await store.getMeta(PENDING_PIN);
    const pin = raw ? (JSON.parse(raw) as { widgetId: string; at: number }) : null;
    return pin && Date.now() - pin.at < PIN_WINDOW_MS ? pin.widgetId : null;
  } catch {
    return null;
  }
}

async function handleTask({
  widgetInfo,
  widgetAction,
  clickAction,
  clickActionData,
  renderWidget,
}: WidgetTaskHandlerProps) {
  const store = await sharedStore();
  switch (widgetAction) {
    case "WIDGET_ADDED": {
      if (!(await placedWidget(store, widgetInfo.widgetId))) {
        const pinned = await pendingPin(store);
        if (pinned) {
          await placeWidget(store, widgetInfo.widgetId, pinned);
          await store.setMeta(PENDING_PIN, "");
        }
      }
      renderWidget(await renderPlaced(store, widgetInfo));
      return;
    }
    case "WIDGET_UPDATE":
    case "WIDGET_RESIZED":
      renderWidget(await renderPlaced(store, widgetInfo));
      return;
    case "WIDGET_DELETED":
      await unplaceWidget(store, widgetInfo.widgetId);
      return;
    case "WIDGET_CLICK": {
      if (clickAction !== ACT) return;
      const action = (clickActionData as { action?: WidgetAction } | undefined)?.action;
      if (!action) return;
      try {
        if (action.type === "flip_page") await setPlacedPage(store, widgetInfo.widgetId, action.page);
        else await applyWidgetAction(store, action);
      } catch {
        // The thing was deleted on another device; the redraw below shows the current state.
      }
      renderWidget(await renderPlaced(store, widgetInfo));
      // One tap can change other widgets too (a habit shows in a list, a grid and a streak).
      await refreshHomeScreenWidgets(store);
      return;
    }
  }
}

/** In the app: keep home-screen widgets in step with every change, and on returning to the app. */
export function useHomeScreenWidgets(store: RecordStore): void {
  useEffect(() => {
    if (!homeScreenWidgetsSupported) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => void refreshHomeScreenWidgets(store).catch(() => {});
    const unsubscribe = store.subscribe(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, 400);
    });
    const appState = AppState.addEventListener("change", (state) => state === "background" && refresh());
    refresh();
    return () => {
      unsubscribe();
      appState.remove();
      if (timer) clearTimeout(timer);
    };
  }, [store]);
}

let registered = false;

/** Call once from the app entry, before the app renders. */
export function registerHomeScreenWidgets(chooser: WidgetConfigurationScreen): void {
  if (!homeScreenWidgetsSupported || registered) return;
  registered = true;
  registerWidgetTaskHandler(handleTask);
  registerWidgetConfigurationScreen(chooser);
}
