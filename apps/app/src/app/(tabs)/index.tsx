import { type HabitStatus, habitLogId } from "@lifeos/domain";
import { Link } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useDerived, useStore } from "../../lib/store";
import { type HabitRow, habitsForToday, nowSuggestion, today } from "../../lib/today";
import { Card, ProgressBar, Screen, Section, T } from "../../ui/kit";
import { radius, space, useTheme } from "../../ui/theme";

const ANCHOR_LABEL: Record<string, string> = {
  morning: "Morning",
  work: "Work",
  evening: "Evening",
  night: "Night",
  any: "Any time",
};

function greeting(hour: number): string {
  if (hour < 5) return "Still up?";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The calendar day, refreshed when the clock passes midnight. */
function useToday(): string {
  const [day, setDay] = useState(today());
  useEffect(() => {
    const timer = setInterval(() => setDay(today()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return day;
}

export default function TodayScreen() {
  const store = useStore();
  const t = useTheme();
  const day = useToday();
  const [snoozed, setSnoozed] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const habits = useDerived(["habit", "habit_log"], (s) => habitsForToday(s, day), [day]);
  const now = useDerived(["goal_node", "metric_entry"], (s) => nowSuggestion(s, day, habits, snoozed), [
    day,
    habits,
    snoozed,
  ]);
  const done = habits.filter((h) => h.status === "done" || h.status === "minimum" || h.status === "skipped").length;

  const log = useCallback(
    (habit: HabitRow, status: HabitStatus | null) => {
      setError(null);
      const id = habitLogId(habit.id, day);
      const write =
        status === null || status === habit.status
          ? store.remove(id)
          : store.put("habit_log", { habitId: habit.id, day, status }, id);
      write.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    },
    [store, day],
  );

  const groups = useMemo(() => {
    const map = new Map<string, HabitRow[]>();
    for (const h of habits) map.set(h.anchor, [...(map.get(h.anchor) ?? []), h]);
    return [...map.entries()];
  }, [habits]);

  const hour = new Date().getHours();
  const dateLabel = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <Screen>
      <T variant="muted">{dateLabel}</T>
      <T variant="title">{greeting(hour)}</T>

      <Card style={{ marginTop: space.lg, backgroundColor: t.accentSoft, borderColor: t.accentSoft }}>
        <T variant="small" style={{ textTransform: "uppercase", letterSpacing: 1 }}>
          What now?
        </T>
        <T variant="heading" style={{ marginTop: space.xs }}>
          {now.title}
        </T>
        {now.rule !== "clear" && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setSnoozed(new Set([...snoozed, now.id]))}
            style={{ marginTop: space.sm, alignSelf: "flex-start" }}
          >
            <T variant="small" style={{ textDecorationLine: "underline" }}>
              Not now
            </T>
          </Pressable>
        )}
      </Card>

      {habits.length === 0 ? (
        <Section title="Habits">
          <Card>
            <T>No habits due today.</T>
            <T variant="muted" style={{ marginTop: space.xs }}>
              Import your personal setup in{" "}
              <Link href="/settings" style={{ color: t.accent, fontWeight: "600" }}>
                Settings
              </Link>{" "}
              to bring in your habits and goals.
            </T>
          </Card>
        </Section>
      ) : (
        <>
          <View style={{ marginTop: space.lg, gap: space.xs }}>
            <T variant="small">
              {done} of {habits.length} logged today
            </T>
            <ProgressBar value={habits.length ? done / habits.length : 0} />
          </View>
          {groups.map(([anchor, rows]) => (
            <Section key={anchor} title={ANCHOR_LABEL[anchor] ?? anchor}>
              <View style={{ gap: space.sm }}>
                {rows.map((h) => (
                  <HabitItem key={h.id} habit={h} onLog={log} />
                ))}
              </View>
            </Section>
          ))}
        </>
      )}
      {error && (
        <T variant="small" style={{ color: t.accent, marginTop: space.md }}>
          Couldn't save: {error}
        </T>
      )}
    </Screen>
  );
}

function HabitItem({ habit, onLog }: { habit: HabitRow; onLog: (h: HabitRow, s: HabitStatus | null) => void }) {
  const t = useTheme();
  const checked = habit.status === "done" || habit.status === "minimum";
  const label =
    habit.status === "minimum"
      ? "Minimum done · counts"
      : habit.status === "skipped"
        ? "Skipped today"
        : habit.nudge
          ? "Missed yesterday — never miss twice"
          : null;
  return (
    <View
      style={[styles.habit, { backgroundColor: t.card, borderColor: habit.nudge && !habit.status ? t.warn : t.line }]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={`${habit.name}, ${checked ? "done" : "not done"}`}
        onPress={() => onLog(habit, checked ? null : "done")}
        style={styles.habitMain}
        hitSlop={4}
      >
        <View
          style={[
            styles.check,
            { borderColor: checked ? t.good : t.line, backgroundColor: checked ? t.good : "transparent" },
          ]}
        >
          {checked && <T style={{ color: "#fff", fontWeight: "700" }}>{habit.status === "minimum" ? "½" : "✓"}</T>}
        </View>
        <View style={{ flex: 1 }}>
          <T style={habit.status === "skipped" ? { color: t.muted, textDecorationLine: "line-through" } : undefined}>
            {habit.name}
          </T>
          {label && (
            <T variant="small" style={{ color: habit.nudge && !habit.status ? t.warn : t.muted }}>
              {label}
            </T>
          )}
        </View>
        {habit.streak > 1 && (
          <T variant="small" accessibilityLabel={`${habit.streak} in a row`}>
            {habit.streak}🔥
          </T>
        )}
      </Pressable>
      <View style={styles.actions}>
        <SmallAction
          label="½"
          hint={habit.minimumText ?? "Minimum version"}
          active={habit.status === "minimum"}
          onPress={() => onLog(habit, "minimum")}
        />
        <SmallAction
          label="Skip"
          hint="Skip today (doesn't break the streak)"
          active={habit.status === "skipped"}
          onPress={() => onLog(habit, "skipped")}
        />
      </View>
    </View>
  );
}

function SmallAction({
  label,
  hint,
  active,
  onPress,
}: {
  label: string;
  hint: string;
  active: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[
        styles.small,
        { borderColor: active ? t.accent : t.line, backgroundColor: active ? t.accentSoft : "transparent" },
      ]}
    >
      <T variant="small" style={{ color: active ? t.text : t.muted, fontWeight: "600" }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  habit: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: space.sm,
  },
  habitMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, minHeight: 56 },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: space.xs },
  small: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    minHeight: 36,
    minWidth: 40,
    alignItems: "center",
    justifyContent: "center",
  },
});
