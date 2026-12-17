/**
 * Today's "what now?" suggestion. Deterministic: the first rule that matches
 * wins and the result says which rule fired, so the UI can explain itself.
 */

export type TimeAnchor = "morning" | "work" | "evening" | "night" | "any";

export interface AnchorWindows {
  /** Minutes after local midnight, [start, end). A window may wrap past midnight (night: 21:00–02:00). */
  morning: [number, number];
  work: [number, number];
  evening: [number, number];
  night: [number, number];
}

export const DEFAULT_ANCHOR_WINDOWS: AnchorWindows = {
  morning: [5 * 60, 11 * 60],
  work: [9 * 60, 18 * 60],
  evening: [17 * 60, 21 * 60],
  night: [21 * 60, 2 * 60],
};

export function anchorCovers(anchor: TimeAnchor, minuteOfDay: number, windows: AnchorWindows): boolean {
  if (anchor === "any") return true;
  const [start, end] = windows[anchor];
  return start <= end ? minuteOfDay >= start && minuteOfDay < end : minuteOfDay >= start || minuteOfDay < end;
}

export interface NowTask {
  id: string;
  title: string;
  done: boolean;
}

export interface NowHabit {
  id: string;
  name: string;
  anchor: TimeAnchor;
  doneToday: boolean;
  dueToday: boolean;
}

export interface NowFocusCandidate {
  id: string;
  title: string;
  weight: number;
  progress: number;
}

export interface NowInput {
  minuteOfDay: number;
  windows?: AnchorWindows;
  frog: NowTask | null;
  /** Today's Top 3 in order (may include the frog). */
  top3: readonly NowTask[];
  habits: readonly NowHabit[];
  dueReviews: number;
  focusCandidates: readonly NowFocusCandidate[];
  /** Ids the user tapped "not now" on within the last 2 hours. */
  snoozed?: ReadonlySet<string>;
}

export type NowSuggestion =
  | { rule: "frog"; id: string; title: string }
  | { rule: "habit"; id: string; title: string }
  | { rule: "top3"; id: string; title: string }
  | { rule: "reviews"; id: "reviews"; title: string; count: number }
  | { rule: "focus"; id: string; title: string }
  | { rule: "clear"; id: "clear"; title: string };

export const REVIEW_THRESHOLD = 5;
export const SNOOZE_MS = 2 * 60 * 60 * 1000;

export function pickNow(input: NowInput): NowSuggestion {
  const snoozed = input.snoozed ?? new Set<string>();
  const windows = input.windows ?? DEFAULT_ANCHOR_WINDOWS;
  const open = (id: string) => !snoozed.has(id);

  if (input.frog && !input.frog.done && open(input.frog.id)) {
    return { rule: "frog", id: input.frog.id, title: input.frog.title };
  }

  // Habits anchored to the current window beat "any" ones; ties keep list order.
  const habits = input.habits
    .filter((h) => h.dueToday && !h.doneToday && open(h.id) && anchorCovers(h.anchor, input.minuteOfDay, windows))
    .sort((a, b) => Number(a.anchor === "any") - Number(b.anchor === "any"));
  const habit = habits[0];
  if (habit && habit.anchor !== "any") return { rule: "habit", id: habit.id, title: habit.name };

  const task = input.top3.find((t) => !t.done && open(t.id));
  if (task) return { rule: "top3", id: task.id, title: task.title };

  if (habit) return { rule: "habit", id: habit.id, title: habit.name };

  if (input.dueReviews >= REVIEW_THRESHOLD && open("reviews")) {
    return { rule: "reviews", id: "reviews", title: `Review ${input.dueReviews} cards`, count: input.dueReviews };
  }

  const focus = [...input.focusCandidates]
    .filter((c) => open(c.id) && c.progress < 1)
    .sort((a, b) => b.weight - a.weight || a.progress - b.progress || a.title.localeCompare(b.title))[0];
  if (focus) return { rule: "focus", id: focus.id, title: `Start a focus session on ${focus.title}` };

  return { rule: "clear", id: "clear", title: "You're clear. Rest counts too." };
}
