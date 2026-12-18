/**
 * Opens when a LifeOS widget is added from the launcher (or reconfigured):
 * pick which of your widgets it shows, or start one of the favourites.
 */
import { type RecordStore, placeWidget, widgetDefinitions } from "@lifeos/data";
import type { WidgetDefinition, WidgetType } from "@lifeos/domain";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { WidgetConfigurationScreenProps } from "react-native-android-widget";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { sharedStore } from "../lib/store";
import { Button, T } from "../ui/kit";
import { radius, space, useTheme } from "../ui/theme";
import { pendingPin, renderPlaced } from "./android-host";

const STARTERS: { name: string; type: WidgetType; config: Record<string, unknown>; theme: string }[] = [
  { name: "Today's habits", type: "habits", config: {}, theme: "auto" },
  { name: "Tap board", type: "tap_board", config: {}, theme: "sunrise" },
  { name: "Days left this year", type: "countdown", config: {}, theme: "ocean" },
  { name: "Journal", type: "journal_book", config: {}, theme: "paper" },
];

const TYPE_LABEL: Partial<Record<WidgetType, string>> = {
  habits: "Habits",
  habit_grid: "Habit grid",
  tracker: "Tracker",
  todo: "To-do",
  schedule: "Schedule",
  goal: "Goal",
  now: "What now?",
  quote: "Quote",
  streak: "Streak",
  countdown: "Countdown",
  tap_board: "Tap board",
  journal_book: "Journal book",
};

export function ConfigureWidget(props: WidgetConfigurationScreenProps) {
  return (
    <SafeAreaProvider>
      <Chooser {...props} />
    </SafeAreaProvider>
  );
}

function Chooser({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const t = useTheme();
  const [store, setStore] = useState<RecordStore | null>(null);
  const [widgets, setWidgets] = useState<WidgetDefinition[]>([]);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sharedStore().then(
      async (s) => {
        setStore(s);
        setWidgets(widgetDefinitions(s));
        setSuggested(await pendingPin(s));
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);

  const choose = async (widgetId: string) => {
    if (!store) return;
    try {
      await placeWidget(store, widgetInfo.widgetId, widgetId);
      renderWidget(await renderPlaced(store, widgetInfo));
      setResult("ok");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const create = async (starter: (typeof STARTERS)[number]) => {
    if (!store) return;
    const order = widgets.length;
    const record = await store.put("widget", { ...starter, size: "medium", order });
    await choose(record.id);
  };

  const sorted = suggested
    ? [...widgets].sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested))
    : widgets;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        <T variant="title">What should this show?</T>
        {error && <T style={{ color: t.accent }}>{error}</T>}
        {sorted.map((w) => (
          <Pressable
            key={w.id}
            accessibilityRole="button"
            onPress={() => choose(w.id)}
            style={[styles.option, { backgroundColor: t.card, borderColor: w.id === suggested ? t.accent : t.line }]}
          >
            <T style={{ fontWeight: "700" }}>{w.name}</T>
            <T variant="small">
              {TYPE_LABEL[w.type] ?? w.type}
              {w.id === suggested ? " · the one you just added" : ""}
            </T>
          </Pressable>
        ))}
        <T variant="heading" style={{ marginTop: space.md }}>
          {widgets.length ? "Or start a new one" : "Start with one of these"}
        </T>
        <View style={{ gap: space.sm }}>
          {STARTERS.map((s) => (
            <Pressable
              key={s.name}
              accessibilityRole="button"
              onPress={() => create(s)}
              style={[styles.option, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <T style={{ fontWeight: "700" }}>+ {s.name}</T>
            </Pressable>
          ))}
        </View>
        <T variant="small">You can change any widget later in LifeOS → Widgets.</T>
        <Button label="Cancel" kind="quiet" onPress={() => setResult("cancel")} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  option: { borderWidth: 1, borderRadius: radius.md, padding: space.lg, gap: 2 },
});
