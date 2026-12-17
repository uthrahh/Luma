import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useDerived } from "../../lib/store";
import { type TreeRow, today, treeRows } from "../../lib/today";
import { Card, ProgressBar, Screen, T } from "../../ui/kit";
import { radius, space, useTheme } from "../../ui/theme";

type Tree = "goal_node" | "problem_node";

export default function GoalsScreen() {
  const t = useTheme();
  const [tree, setTree] = useState<Tree>("goal_node");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const day = today();
  const { rows, parentOf } = useDerived(
    ["goal_node", "problem_node", "habit", "habit_log", "metric_entry"],
    (s) => treeRows(s, tree, day),
    [tree, day],
  );

  // Top two levels start expanded; the rest open on tap.
  const visible = useMemo(() => {
    const isOpen = (id: string, depth: number) => (depth < 1 ? !open.has(id) : open.has(id));
    const depthOf = new Map(rows.map((r) => [r.id, r.depth]));
    return rows.filter((r) => {
      for (let p = parentOf.get(r.id) ?? null; p; p = parentOf.get(p) ?? null) {
        if (!isOpen(p, depthOf.get(p) ?? 0)) return false;
      }
      return true;
    });
  }, [rows, parentOf, open]);

  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
  };

  const root = rows.filter((r) => r.depth === 0);
  const overall =
    tree === "goal_node"
      ? (root[0]?.progress ?? null)
      : rows.length
        ? rows.filter((r) => r.childCount === 0 && (r.status === "resolved" || r.status === "done")).length /
          Math.max(1, rows.filter((r) => r.childCount === 0).length)
        : null;

  return (
    <Screen>
      <T variant="title">{tree === "goal_node" ? "Goals" : "Problems"}</T>
      <View style={[styles.segment, { borderColor: t.line }]}>
        {(["goal_node", "problem_node"] as const).map((k) => (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: tree === k }}
            onPress={() => {
              setTree(k);
              setOpen(new Set());
            }}
            style={[styles.segmentItem, tree === k && { backgroundColor: t.card }]}
          >
            <T variant="small" style={{ fontWeight: "600", color: tree === k ? t.text : t.muted }}>
              {k === "goal_node" ? "Goal tree" : "Problem tree"}
            </T>
          </Pressable>
        ))}
      </View>

      {rows.length === 0 ? (
        <Card style={{ marginTop: space.lg }}>
          <T>Nothing here yet.</T>
          <T variant="muted" style={{ marginTop: space.xs }}>
            Import your personal setup in Settings to load your {tree === "goal_node" ? "goal tree" : "problem list"}.
            Editing comes in the next phase.
          </T>
        </Card>
      ) : (
        <>
          <Card style={{ marginTop: space.lg, gap: space.sm }}>
            <T variant="small">{tree === "goal_node" ? "Overall progress" : "Problems resolved"}</T>
            <T variant="title">{overall === null ? "—" : `${Math.round(overall * 100)}%`}</T>
            <ProgressBar value={overall} height={8} />
          </Card>
          <View style={{ marginTop: space.lg, gap: 2 }}>
            {visible.map((row) => (
              <NodeRow
                key={row.id}
                row={row}
                expanded={row.depth < 1 ? !open.has(row.id) : open.has(row.id)}
                onToggle={() => toggle(row.id)}
                showProgress={tree === "goal_node"}
              />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

function NodeRow({
  row,
  expanded,
  onToggle,
  showProgress,
}: {
  row: TreeRow;
  expanded: boolean;
  onToggle: () => void;
  showProgress: boolean;
}) {
  const t = useTheme();
  const finished = row.status === "done" || row.status === "resolved";
  return (
    <Pressable
      accessibilityRole={row.childCount ? "button" : "text"}
      accessibilityState={row.childCount ? { expanded } : undefined}
      onPress={row.childCount ? onToggle : undefined}
      style={[
        styles.row,
        { paddingLeft: space.md + row.depth * 16, backgroundColor: row.depth === 0 ? t.card : "transparent" },
      ]}
    >
      <T variant="small" style={{ width: 14, color: t.muted }}>
        {row.childCount ? (expanded ? "▾" : "▸") : "·"}
      </T>
      <View style={{ flex: 1, gap: 4 }}>
        <T
          style={[
            row.depth === 0 && { fontWeight: "700" },
            finished && { color: t.muted, textDecorationLine: "line-through" },
            row.status === "paused" && { color: t.muted },
          ]}
        >
          {row.title}
        </T>
        {showProgress && row.depth > 0 && row.childCount > 0 && <ProgressBar value={row.progress} height={4} />}
      </View>
      {showProgress && (
        <T variant="small" style={{ minWidth: 40, textAlign: "right" }}>
          {row.progress === null ? "paused" : `${Math.round(row.progress * 100)}%`}
        </T>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: 3,
    marginTop: space.md,
    alignSelf: "flex-start",
  },
  segmentItem: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: radius.sm - 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: 10,
    paddingRight: space.md,
    borderRadius: radius.sm,
  },
});
