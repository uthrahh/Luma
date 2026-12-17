import { HIDE_SENSITIVE_KEY, applyWidgetAction, hideSensitive, widgetData } from "@lifeos/data";
import {
  type WidgetAction,
  type WidgetDefinition,
  type WidgetSize,
  type WidgetType,
  WIDGET_TYPES,
  buildWidgetSnapshot,
  isWidgetType,
  settingId,
} from "@lifeos/domain";
import { useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { useDerived, useRecords, useStore } from "../../lib/store";
import { widgetContext, widgetWindowsSupported } from "../../lib/widget-bridge";
import { Button, Card, Screen, Section, T } from "../../ui/kit";
import { radius, space, useTheme } from "../../ui/theme";
import { WIDGET_DIMENSIONS, WidgetView } from "../../ui/widget-view";

const TYPE_INFO: Record<WidgetType, { label: string; hint: string; size: WidgetSize }> = {
  habits: { label: "Habits", hint: "Today's habits to tick off", size: "medium" },
  habit_grid: { label: "Habit grid", hint: "Done / missed over the last days", size: "large" },
  tracker: { label: "Tracker", hint: "Any tracker with quick-add buttons", size: "small" },
  todo: { label: "To-do", hint: "Today, Top 3 or inbox", size: "medium" },
  schedule: { label: "Schedule", hint: "Today's timed plan with a NOW line", size: "medium" },
  goal: { label: "Goal", hint: "Progress of a goal and its parts", size: "medium" },
  now: { label: "What now?", hint: "The one thing to do next", size: "small" },
  quote: { label: "Quote", hint: "Quote of the day", size: "small" },
};

/** Every kind a widget can read: previews refresh when any of them change. */
const WIDGET_KINDS = [
  "widget",
  "habit",
  "habit_log",
  "routine",
  "section",
  "metric",
  "metric_entry",
  "task",
  "day_plan",
  "goal_node",
  "quote",
  "area",
  "setting",
] as const;

type Draft = { id: string | null; name: string; type: WidgetType; size: WidgetSize; config: Record<string, unknown> };

function useMinuteTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  return tick;
}

function popOut(id: string, size: WidgetSize) {
  const { width, height } = WIDGET_DIMENSIONS[size];
  window.open(`/widget/${id}`, `lifeos-widget-${id}`, `popup,width=${width},height=${height}`);
}

type PipApi = { requestWindow(options: { width: number; height: number }): Promise<Window> };
const pipApi = (): PipApi | null =>
  Platform.OS === "web" && typeof window !== "undefined"
    ? ((window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture ?? null)
    : null;

/** Chrome/Edge: a small always-on-top window that floats over other apps. */
async function keepOnTop(id: string, size: WidgetSize) {
  const api = pipApi();
  if (!api) return;
  const { width, height } = WIDGET_DIMENSIONS[size];
  const pip = await api.requestWindow({ width, height });
  pip.document.title = "LifeOS widget";
  pip.document.body.style.margin = "0";
  const frame = pip.document.createElement("iframe");
  frame.src = `${window.location.origin}/widget/${id}`;
  frame.style.cssText = "border:0;width:100vw;height:100vh;display:block";
  pip.document.body.append(frame);
}

export default function WidgetsScreen() {
  const store = useStore();
  const router = useRouter();
  const t = useTheme();
  const tick = useMinuteTick();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const widgets = useRecords("widget");
  const ordered = useMemo(
    () =>
      widgets
        .filter((w) => isWidgetType(w.data.type))
        .sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.createdAt - b.createdAt),
    [widgets],
  );
  const data = useDerived(WIDGET_KINDS, (s) => widgetData(s, widgetContext()), [tick]);
  const hidden = useDerived(["setting"], hideSensitive);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const act = useCallback(
    (action: WidgetAction) => {
      setError(null);
      if (action.type === "open") return router.push(action.route as never);
      applyWidgetAction(store, action).catch(fail);
    },
    [store, router],
  );

  const save = async (d: Draft) => {
    setError(null);
    try {
      const existing = d.id ? store.get(d.id, "widget") : undefined;
      const order = existing?.data.order ?? Math.max(0, ...ordered.map((w) => (w.data.order ?? 0) + 1));
      await store.put(
        "widget",
        { name: d.name.trim() || TYPE_INFO[d.type].label, type: d.type, size: d.size, config: d.config, order },
        d.id ?? undefined,
      );
      setDraft(null);
    } catch (e) {
      fail(e);
    }
  };

  const move = async (index: number, delta: number) => {
    const next = [...ordered];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    try {
      for (const [i, w] of next.entries()) if (w.data.order !== i) await store.update("widget", w.id, { order: i });
    } catch (e) {
      fail(e);
    }
  };

  const remove = async (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      setTimeout(() => setConfirmDelete((c) => (c === id ? null : c)), 4000);
      return;
    }
    setConfirmDelete(null);
    await store.remove(id).catch(fail);
  };

  const suggestions = useSuggestions();

  return (
    <Screen>
      <T variant="title">Widgets</T>
      <T variant="muted" style={{ marginTop: space.xs }}>
        Put anything you track where you'll see it: your phone's home screen or your computer's desktop.
      </T>

      <Card style={{ marginTop: space.lg, gap: space.sm }}>
        <T variant="small">
          {widgetWindowsSupported
            ? "On this computer: Pop out opens a widget in its own small window. Keep on top makes it float over other apps (Chrome and Edge)."
            : "Home-screen widgets for this phone arrive with the Android build (Phase 5). Until then, use them here."}
        </T>
        <T variant="small">
          Coming next: the Android home-screen widget and a desktop app that pins widgets to your desktop (Phase 5).
        </T>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <T>Hide private areas in widgets</T>
            <T variant="small">Health, finance and other private areas show as "Private".</T>
          </View>
          <Switch
            value={hidden}
            onValueChange={(value) => {
              store.put("setting", { key: HIDE_SENSITIVE_KEY, value }, settingId(HIDE_SENSITIVE_KEY)).catch(fail);
            }}
            accessibilityLabel="Hide private areas in widgets"
          />
        </View>
      </Card>

      {error && (
        <T variant="small" style={{ color: t.accent, marginTop: space.md }}>
          {error}
        </T>
      )}

      {draft ? (
        <WidgetEditor draft={draft} onChange={setDraft} onCancel={() => setDraft(null)} onSave={save} />
      ) : (
        <Button
          label="+ New widget"
          style={{ marginTop: space.lg }}
          onPress={() =>
            setDraft({ id: null, name: TYPE_INFO.habits.label, type: "habits", size: "medium", config: {} })
          }
        />
      )}

      {suggestions.length > 0 && !draft && (
        <Section title="Quick start">
          <T variant="small" style={{ marginBottom: space.sm }}>
            One tap adds a widget. You can change anything afterwards.
          </T>
          <View style={styles.wrap}>
            {suggestions.map((s) => (
              <Chip key={s.name} label={`+ ${s.name}`} onPress={() => save({ id: null, ...s }).catch(fail)} />
            ))}
          </View>
        </Section>
      )}

      {ordered.length > 0 && (
        <Section title="Your widgets">
          <View style={{ gap: space.xl }}>
            {ordered.map((w, index) => {
              const def: WidgetDefinition = {
                id: w.id,
                name: w.data.name,
                type: w.data.type as WidgetType,
                size: w.data.size,
                config: w.data.config,
              };
              const snapshot = buildWidgetSnapshot(def, data);
              return (
                <View key={w.id} style={{ gap: space.sm }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <WidgetView snapshot={snapshot} onAction={act} onOpen={(route) => act({ type: "open", route })} />
                  </ScrollView>
                  <View style={styles.wrap}>
                    {widgetWindowsSupported && <Chip label="Pop out" onPress={() => popOut(w.id, w.data.size)} />}
                    {pipApi() && <Chip label="Keep on top" onPress={() => keepOnTop(w.id, w.data.size).catch(fail)} />}
                    <Chip
                      label="Edit"
                      onPress={() =>
                        setDraft({
                          id: w.id,
                          name: w.data.name,
                          type: def.type,
                          size: def.size,
                          config: { ...def.config },
                        })
                      }
                    />
                    {index > 0 && <Chip label="↑" hint="Move up" onPress={() => move(index, -1)} />}
                    {index < ordered.length - 1 && <Chip label="↓" hint="Move down" onPress={() => move(index, 1)} />}
                    <Chip
                      label={confirmDelete === w.id ? "Tap again to delete" : "Delete"}
                      danger={confirmDelete === w.id}
                      onPress={() => remove(w.id)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </Section>
      )}
    </Screen>
  );
}

/** One-tap starter widgets built from what this user has; each disappears once added. */
function useSuggestions(): Omit<Draft, "id">[] {
  return useDerived(["habit", "metric", "goal_node", "widget"], (s) => {
    const out: Omit<Draft, "id">[] = [
      { name: "Today's habits", type: "habits", size: "medium", config: {} },
      { name: "To-do today", type: "todo", size: "medium", config: { source: "today" } },
      { name: "What now?", type: "now", size: "small", config: {} },
    ];
    if (s.list("habit").length > 0) {
      out.push({ name: "Habit grid", type: "habit_grid", size: "large", config: { days: 7 } });
    }
    const metric = s.findByKey("metric", "water") ?? s.list("metric")[0];
    if (metric) out.push({ name: metric.data.name, type: "tracker", size: "small", config: { metricId: metric.id } });
    const root = s.list("goal_node").find((g) => g.data.parentId === null && g.data.status === "active");
    if (root) out.push({ name: root.data.title, type: "goal", size: "medium", config: { nodeId: root.id } });
    out.push({ name: "Today's schedule", type: "schedule", size: "medium", config: {} });
    out.push({ name: "Quote of the day", type: "quote", size: "small", config: {} });
    const added = new Set(s.list("widget").map((w) => `${w.data.type}|${JSON.stringify(w.data.config)}`));
    return out.filter((d) => !added.has(`${d.type}|${JSON.stringify(d.config)}`));
  });
}

function WidgetEditor({
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  onCancel: () => void;
  onSave: (d: Draft) => void;
}) {
  const t = useTheme();
  const habits = useRecords("habit");
  const routines = useRecords("routine");
  const sections = useRecords("section");
  const metrics = useRecords("metric");
  const goals = useRecords("goal_node");
  const collections = useRecords("quote_collection");
  const data = useDerived(WIDGET_KINDS, (s) => widgetData(s, widgetContext()));
  const [nameTouched, setNameTouched] = useState(draft.id !== null);
  const [quickAddText, setQuickAddText] = useState(
    Array.isArray(draft.config.quickAdd) ? (draft.config.quickAdd as number[]).join(", ") : "",
  );

  const set = (patch: Partial<Draft>, autoName?: string) =>
    onChange({ ...draft, ...patch, ...(!nameTouched && autoName ? { name: autoName } : {}) });
  const setConfig = (config: Record<string, unknown>, autoName?: string) => set({ config }, autoName);
  const c = draft.config;

  const habitSource = Array.isArray(c.habitIds) ? "pick" : c.routineId ? "routine" : c.sectionId ? "section" : "due";
  const picked = new Set(Array.isArray(c.habitIds) ? (c.habitIds as string[]) : []);
  const togglePick = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setConfig({ ...c, habitIds: [...next] });
  };

  const missing =
    draft.type === "tracker" && !c.metricId
      ? "Choose a tracker"
      : draft.type === "goal" && !c.nodeId
        ? "Choose a goal"
        : null;

  const preview = buildWidgetSnapshot(
    {
      id: draft.id ?? "draft",
      name: draft.name || TYPE_INFO[draft.type].label,
      type: draft.type,
      size: draft.size,
      config: c,
    },
    data,
  );
  const goalChoices = goals
    .filter((g) => g.data.status !== "dropped")
    .filter((g) => g.data.parentId === null || goals.some((p) => p.id === g.data.parentId && p.data.parentId === null));

  return (
    <Card style={{ marginTop: space.lg, gap: space.md }}>
      <T variant="heading">{draft.id ? "Edit widget" : "New widget"}</T>

      <Field label="Shows">
        <View style={styles.wrap}>
          {WIDGET_TYPES.map((type) => (
            <Chip
              key={type}
              label={TYPE_INFO[type].label}
              selected={draft.type === type}
              onPress={() => set({ type, size: TYPE_INFO[type].size, config: {} }, TYPE_INFO[type].label)}
            />
          ))}
        </View>
        <T variant="small">{TYPE_INFO[draft.type].hint}</T>
      </Field>

      {draft.type === "habits" && (
        <Field label="Which habits">
          <View style={styles.wrap}>
            <Chip label="All due today" selected={habitSource === "due"} onPress={() => setConfig({})} />
            {routines.length > 0 && (
              <Chip
                label="A routine"
                selected={habitSource === "routine"}
                onPress={() => setConfig({ routineId: routines[0]?.id })}
              />
            )}
            {sections.length > 0 && (
              <Chip
                label="A section"
                selected={habitSource === "section"}
                onPress={() => setConfig({ sectionId: sections[0]?.id })}
              />
            )}
            <Chip label="Pick habits" selected={habitSource === "pick"} onPress={() => setConfig({ habitIds: [] })} />
          </View>
          {habitSource === "routine" && (
            <View style={styles.wrap}>
              {routines.map((r) => (
                <Chip
                  key={r.id}
                  label={String(r.data.name ?? "Routine")}
                  selected={c.routineId === r.id}
                  onPress={() => setConfig({ routineId: r.id }, String(r.data.name ?? ""))}
                />
              ))}
            </View>
          )}
          {habitSource === "section" && (
            <View style={styles.wrap}>
              {sections.map((s) => (
                <Chip
                  key={s.id}
                  label={s.data.name}
                  selected={c.sectionId === s.id}
                  onPress={() => setConfig({ sectionId: s.id }, s.data.name)}
                />
              ))}
            </View>
          )}
        </Field>
      )}

      {(draft.type === "habit_grid" || (draft.type === "habits" && habitSource === "pick")) && (
        <Field
          label={draft.type === "habit_grid" ? "Habits in the grid (none picked = first active habits)" : "Pick habits"}
        >
          <View style={styles.wrap}>
            {habits
              .filter((h) => h.data.active !== false)
              .map((h) => (
                <Chip key={h.id} label={h.data.name} selected={picked.has(h.id)} onPress={() => togglePick(h.id)} />
              ))}
            {habits.length === 0 && <T variant="small">No habits yet.</T>}
          </View>
        </Field>
      )}

      {draft.type === "habit_grid" && (
        <Field label="Days">
          <View style={styles.wrap}>
            {[5, 7, 14].map((d) => (
              <Chip
                key={d}
                label={`${d} days`}
                selected={(c.days ?? 7) === d}
                onPress={() => setConfig({ ...c, days: d })}
              />
            ))}
          </View>
        </Field>
      )}

      {draft.type === "tracker" && (
        <>
          <Field label="Tracker">
            <View style={styles.wrap}>
              {metrics.map((m) => (
                <Chip
                  key={m.id}
                  label={m.data.name}
                  selected={c.metricId === m.id}
                  onPress={() => setConfig({ ...c, metricId: m.id }, m.data.name)}
                />
              ))}
              {metrics.length === 0 && <T variant="small">No trackers yet. Import your setup in Settings.</T>}
            </View>
          </Field>
          <Field label="Quick-add buttons (optional, e.g. 250, 500)">
            <TextInput
              value={quickAddText}
              onChangeText={(text) => {
                setQuickAddText(text);
                const values = text
                  .split(/[,\s]+/)
                  .map(Number)
                  .filter((v) => Number.isFinite(v) && v !== 0);
                const { quickAdd: _drop, ...rest } = c;
                setConfig(values.length ? { ...rest, quickAdd: values } : rest);
              }}
              placeholder="Uses the tracker's own buttons"
              placeholderTextColor={t.muted}
              inputMode="decimal"
              style={[styles.input, { borderColor: t.line, color: t.text }]}
            />
          </Field>
        </>
      )}

      {draft.type === "todo" && (
        <Field label="List">
          <View style={styles.wrap}>
            {(
              [
                ["today", "Today"],
                ["top3", "Top 3"],
                ["inbox", "Inbox"],
                ["open", "All open"],
              ] as const
            ).map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={(c.source ?? "today") === value}
                onPress={() => setConfig({ source: value }, `To-do · ${label}`)}
              />
            ))}
          </View>
        </Field>
      )}

      {draft.type === "goal" && (
        <Field label="Goal">
          <View style={styles.wrap}>
            {goalChoices.map((g) => (
              <Chip
                key={g.id}
                label={g.data.parentId === null ? `★ ${g.data.title}` : g.data.title}
                selected={c.nodeId === g.id}
                onPress={() => setConfig({ nodeId: g.id }, g.data.title)}
              />
            ))}
            {goalChoices.length === 0 && <T variant="small">No goals yet.</T>}
          </View>
        </Field>
      )}

      {draft.type === "quote" && collections.length > 0 && (
        <Field label="Collection">
          <View style={styles.wrap}>
            <Chip label="All quotes" selected={!c.collectionId} onPress={() => setConfig({})} />
            {collections.map((q) => (
              <Chip
                key={q.id}
                label={String(q.data.name ?? "Collection")}
                selected={c.collectionId === q.id}
                onPress={() => setConfig({ collectionId: q.id })}
              />
            ))}
          </View>
        </Field>
      )}

      <Field label="Size">
        <View style={styles.wrap}>
          {(["small", "medium", "large"] as const).map((size) => (
            <Chip
              key={size}
              label={size[0]!.toUpperCase() + size.slice(1)}
              selected={draft.size === size}
              onPress={() => set({ size })}
            />
          ))}
        </View>
      </Field>

      <Field label="Name">
        <TextInput
          value={draft.name}
          onChangeText={(name) => {
            setNameTouched(true);
            set({ name });
          }}
          style={[styles.input, { borderColor: t.line, color: t.text }]}
          accessibilityLabel="Widget name"
        />
      </Field>

      <Field label="Preview">
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <WidgetView snapshot={preview} />
        </ScrollView>
      </Field>

      <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
        <Button label={draft.id ? "Save" : "Add widget"} disabled={!!missing} onPress={() => onSave(draft)} />
        <Button label="Cancel" kind="quiet" onPress={onCancel} />
        {missing && <T variant="small">{missing}</T>}
      </View>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.xs }}>
      <T variant="small" style={{ fontWeight: "600" }}>
        {label}
      </T>
      {children}
    </View>
  );
}

function Chip({
  label,
  hint,
  selected = false,
  danger = false,
  onPress,
}: {
  label: string;
  hint?: string;
  selected?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: danger ? t.accent : selected ? t.accent : t.line,
          backgroundColor: danger ? t.accent : selected ? t.accentSoft : "transparent",
        },
      ]}
    >
      <T variant="small" style={{ color: danger ? "#fff" : t.text, fontWeight: selected || danger ? "700" : "500" }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  chip: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, minHeight: 36, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, minHeight: 44, fontSize: 16 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.xs },
});
