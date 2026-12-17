/**
 * One widget filling its window: a web pop-out, an always-on-top window, or
 * (later) a desktop widget window. On the web it never opens the database; it
 * renders snapshots sent by the LifeOS tab (lib/widget-bridge.ts).
 */
import { applyWidgetAction, widgetSnapshot } from "@lifeos/data";
import type { WidgetAction } from "@lifeos/domain";
import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { useDerived, useStore } from "../../lib/store";
import { useWidgetFeed, widgetContext } from "../../lib/widget-bridge";
import { T } from "../../ui/kit";
import { space, useTheme } from "../../ui/theme";
import { WidgetView } from "../../ui/widget-view";

export default function WidgetWindow() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return Platform.OS === "web" ? <WebWidget id={String(id)} /> : <NativeWidget id={String(id)} />;
}

function Message({ text }: { text: string }) {
  const t = useTheme();
  return (
    <View
      style={{ flex: 1, backgroundColor: t.card, alignItems: "center", justifyContent: "center", padding: space.lg }}
    >
      <T variant="small" style={{ textAlign: "center" }}>
        {text}
      </T>
    </View>
  );
}

function WebWidget({ id }: { id: string }) {
  const { snapshot, live, gone, error, send } = useWidgetFeed(id);
  useEffect(() => {
    if (snapshot) document.title = snapshot.title;
  }, [snapshot]);
  if (gone) return <Message text="This widget was deleted." />;
  if (!snapshot) return <Message text="Open LifeOS in a browser tab to show this widget." />;
  return (
    <WidgetView
      snapshot={snapshot}
      fill
      onAction={live ? send : undefined}
      footer={error ?? (live ? null : "Not updating. Open LifeOS in a tab.")}
    />
  );
}

function NativeWidget({ id }: { id: string }) {
  const store = useStore();
  const snapshot = useDerived(
    [
      "widget",
      "habit",
      "habit_log",
      "metric",
      "metric_entry",
      "task",
      "day_plan",
      "goal_node",
      "quote",
      "routine",
      "area",
      "setting",
    ],
    (s) => widgetSnapshot(s, id, widgetContext()),
    [id],
  );
  if (!snapshot) return <Message text="This widget was deleted." />;
  return (
    <WidgetView
      snapshot={snapshot}
      fill
      onAction={(action: WidgetAction) => void applyWidgetAction(store, action).catch(() => {})}
    />
  );
}
