/**
 * Draws a widget snapshot. Used for the in-app preview and the web/desktop
 * widget windows. The Android and iOS home-screen renderers draw the same
 * blocks natively (ARCHITECTURE.md 9).
 */
import type { CellState, CheckState, WidgetAction, WidgetBlock, WidgetSize, WidgetSnapshot } from "@lifeos/domain";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { SvgXml } from "react-native-svg";
import { backgroundSvg, ringSvg } from "../widgets/svg";
import { widgetPalette } from "../widgets/themes";
import { type Theme, radius, space } from "./theme";

/** The app theme's colour names, filled from the widget's own theme. */
type P = Theme & { onFill: string };

export const WIDGET_DIMENSIONS: Record<WidgetSize, { width: number; height: number }> = {
  small: { width: 180, height: 190 },
  medium: { width: 360, height: 224 },
  large: { width: 360, height: 420 },
};

type OnAction = (action: WidgetAction) => void;

export function WidgetView({
  snapshot,
  onAction,
  onOpen,
  fill = false,
  footer,
}: {
  snapshot: WidgetSnapshot;
  onAction?: OnAction;
  onOpen?: (route: string) => void;
  /** Fill the parent (a widget window) instead of the fixed preview size. */
  fill?: boolean;
  footer?: string | null;
}) {
  const dark = useColorScheme() === "dark";
  const p = widgetPalette(snapshot.theme ?? "auto", dark);
  const t: P = {
    bg: p.surface,
    card: p.bg,
    text: p.text,
    muted: p.muted,
    line: p.line,
    accent: p.accent,
    accentSoft: p.accentSoft,
    good: p.good,
    goodSoft: p.goodSoft,
    warn: p.warn,
    warnSoft: p.accentSoft,
    track: p.track,
    onFill: p.onFill,
  };
  const fixed = WIDGET_DIMENSIONS[snapshot.size];
  const [box, setBox] = useState<{ width: number; height: number } | null>(fill ? null : fixed);
  const decorated = p.bg !== p.bg2 || p.ruled;
  const pages = snapshot.blocks.find((b) => b.kind === "pages");
  const body = snapshot.blocks.filter((b) => b.kind !== "pages");
  return (
    <View
      accessibilityLabel={`${snapshot.title} widget`}
      onLayout={
        fill ? (e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height }) : undefined
      }
      style={[
        styles.frame,
        { backgroundColor: p.bg, borderColor: p.line },
        fill ? { flex: 1, borderRadius: 0, borderWidth: 0 } : { width: fixed.width, height: fixed.height },
      ]}
    >
      {decorated && box ? (
        <SvgXml
          xml={backgroundSvg(
            Math.round(box.width),
            Math.round(box.height),
            p.bg,
            p.bg2,
            p.ruled ? { line: p.line, margin: p.accent } : null,
          )}
          width={box.width}
          height={box.height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      <View style={[styles.header, { flexDirection: "row", alignItems: "center", gap: space.sm }]}>
        <Pressable
          disabled={!onOpen}
          onPress={() => onOpen?.(snapshot.open)}
          accessibilityRole={onOpen ? "link" : undefined}
          style={{ flex: 1 }}
        >
          <Text numberOfLines={1} style={[styles.title, { color: t.text }]}>
            {snapshot.title}
          </Text>
        </Pressable>
        {pages?.kind === "pages" ? <PageArrows block={pages} t={t} onAction={onAction} /> : null}
      </View>
      <View style={{ flex: 1, gap: space.sm, overflow: "hidden" }}>
        {body.length === 0 && snapshot.empty ? (
          <Text style={[styles.small, { color: t.muted }]}>{snapshot.empty}</Text>
        ) : (
          body.map((block, i) => (
            <Block key={i} block={block} size={snapshot.size} title={snapshot.title} t={t} onAction={onAction} />
          ))
        )}
      </View>
      {pages?.kind === "pages" && snapshot.size !== "small" ? <Tabs block={pages} onAction={onAction} /> : null}
      {footer ? <Text style={[styles.tiny, { color: t.warn }]}>{footer}</Text> : null}
    </View>
  );
}

type PagesBlock = Extract<WidgetBlock, { kind: "pages" }>;

function PageArrows({ block, t, onAction }: { block: PagesBlock; t: P; onAction?: OnAction }) {
  const n = block.tabs.length;
  const arrow = (label: string, page: number, hint: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      disabled={!onAction}
      onPress={() => onAction?.({ type: "flip_page", page })}
      style={[styles.arrow, { backgroundColor: t.bg }]}
    >
      <Text style={{ color: t.text, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {arrow("‹", (block.current - 1 + n) % n, "Previous page")}
      {arrow("›", (block.current + 1) % n, "Next page")}
    </View>
  );
}

/** Sticky-note bookmark tabs along the bottom edge. */
function Tabs({ block, onAction }: { block: PagesBlock; onAction?: OnAction }) {
  return (
    <View style={{ flexDirection: "row", gap: 3, alignItems: "flex-end" }}>
      {block.tabs.map((tab, i) => (
        <Pressable
          key={i}
          accessibilityRole="tab"
          accessibilityState={{ selected: i === block.current }}
          accessibilityLabel={tab.label}
          disabled={!onAction}
          onPress={() => onAction?.(tab.action)}
          style={{
            backgroundColor: tab.color,
            paddingHorizontal: 6,
            paddingVertical: i === block.current ? 5 : 3,
            borderTopLeftRadius: 6,
            borderTopRightRadius: 6,
          }}
        >
          <Text style={{ fontSize: 9, color: "#2B2622", fontWeight: i === block.current ? "700" : "400" }}>
            {tab.label.slice(0, 4)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Block({
  block,
  size,
  title,
  t,
  onAction,
}: {
  block: WidgetBlock;
  size: WidgetSize;
  title: string;
  t: P;
  onAction?: OnAction;
}) {
  switch (block.kind) {
    case "checklist":
      return (
        <View style={{ gap: 2 }}>
          {block.items.map((item) => (
            <Pressable
              key={item.id}
              disabled={!onAction || !item.action}
              onPress={() => item.action && onAction?.(item.action)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.state === "done" || item.state === "minimum" }}
              accessibilityLabel={item.label}
              style={styles.row}
            >
              <Check state={item.state} t={t} />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.body,
                    { color: item.state === "open" ? t.text : t.muted },
                    item.state === "done" || item.state === "skipped" ? styles.struck : null,
                  ]}
                >
                  {item.label}
                </Text>
                {item.detail && size !== "small" ? (
                  <Text numberOfLines={1} style={[styles.tiny, { color: t.muted }]}>
                    {item.detail}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
          {block.more > 0 ? <Text style={[styles.tiny, { color: t.muted }]}>+{block.more} more</Text> : null}
        </View>
      );

    case "metric": {
      const peak = Math.max(1, ...block.history.map((h) => h.value ?? 0), block.target ?? 0);
      return (
        <View style={{ gap: space.sm, flex: 1 }}>
          <Text style={[styles.big, { color: block.met ? t.good : t.text }]}>
            {block.value === null ? "–" : format(block.value)}
            <Text style={[styles.small, { color: t.muted }]}>
              {block.target !== null ? ` / ${format(block.target)}` : ""} {block.unit}
            </Text>
          </Text>
          {block.progress !== null ? <Bar value={block.progress} t={t} good={block.met} /> : null}
          {size !== "small" && block.history.length > 1 ? (
            <View style={styles.spark} accessibilityLabel="Last days">
              {block.history.map((h) => (
                <View
                  key={h.day}
                  style={{
                    flex: 1,
                    height: `${Math.max(4, ((h.value ?? 0) / peak) * 100)}%`,
                    backgroundColor: h.value === null ? t.track : t.accentSoft,
                    borderRadius: 3,
                  }}
                />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: space.xs, marginTop: "auto" }}>
            {block.quickAdd.map((q) => (
              <Pressable
                key={q.label}
                disabled={!onAction}
                onPress={() => onAction?.(q.action)}
                accessibilityRole="button"
                accessibilityLabel={`Add ${q.label} ${block.unit}`}
                style={[styles.pill, { borderColor: t.accent, backgroundColor: t.accentSoft }]}
              >
                <Text style={[styles.small, { color: t.text, fontWeight: "700" }]}>{q.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      );
    }

    case "progress":
      return (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: space.sm }}>
            <Text numberOfLines={2} style={[styles.body, { color: t.text, flex: 1, fontWeight: "600" }]}>
              {block.label}
            </Text>
            <Text style={[styles.big, { color: t.text }]}>{pct(block.value)}</Text>
          </View>
          <Bar value={block.value} t={t} />
          {block.children.map((c) => (
            <View key={c.id} style={{ gap: 2 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.sm }}>
                <Text numberOfLines={1} style={[styles.small, { color: t.text, flex: 1 }]}>
                  {c.label}
                </Text>
                <Text style={[styles.small, { color: t.muted }]}>{pct(c.value)}</Text>
              </View>
              <Bar value={c.value} t={t} height={4} />
            </View>
          ))}
        </View>
      );

    case "grid": {
      const labelWidth = size === "small" ? 0 : 96;
      return (
        <View style={{ gap: 3 }}>
          <View style={{ flexDirection: "row", gap: 3, paddingLeft: labelWidth }}>
            {block.columns.map((c) => (
              <Text
                key={c.day}
                style={[
                  styles.tiny,
                  styles.cellText,
                  { color: c.today ? t.accent : t.muted, fontWeight: c.today ? "700" : "400" },
                ]}
              >
                {c.label}
              </Text>
            ))}
          </View>
          {block.rows.map((row) => (
            <View key={row.id} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              {labelWidth ? (
                <Text numberOfLines={1} style={[styles.tiny, { color: t.text, width: labelWidth - 3 }]}>
                  {row.label}
                </Text>
              ) : null}
              {row.cells.map((cell) => (
                <Pressable
                  key={cell.day}
                  disabled={!onAction || !cell.action}
                  onPress={() => cell.action && onAction?.(cell.action)}
                  accessibilityLabel={`${row.label} ${cell.day}: ${cell.state}`}
                  style={[styles.cell, cellStyle(cell.state, t)]}
                />
              ))}
            </View>
          ))}
        </View>
      );
    }

    case "timeline":
      return (
        <View style={{ gap: 2 }}>
          {block.items.map((item) => (
            <Pressable
              key={item.id}
              disabled={!onAction || !item.action}
              onPress={() => item.action && onAction?.(item.action)}
              accessibilityLabel={`${item.time ?? "Any time"} ${item.label}, ${item.state}`}
              style={[
                styles.row,
                { paddingHorizontal: space.xs, borderRadius: radius.sm },
                item.state === "now" ? { backgroundColor: t.accentSoft } : null,
              ]}
            >
              <Text style={[styles.tiny, { color: item.state === "now" ? t.accent : t.muted, width: 40 }]}>
                {item.state === "now" ? "NOW" : (item.time ?? "—")}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.body,
                  { flex: 1, color: item.state === "past" || item.state === "done" ? t.muted : t.text },
                  item.state === "done" ? styles.struck : null,
                  item.state === "next" ? { fontWeight: "700" } : null,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      );

    case "text":
      return (
        <View style={{ gap: space.xs, flex: block.style === "quote" ? 1 : undefined, justifyContent: "center" }}>
          {block.caption && block.caption.toLowerCase() !== title.toLowerCase() ? (
            <Text style={[styles.tiny, { color: t.muted, textTransform: "uppercase", letterSpacing: 1 }]}>
              {block.caption}
            </Text>
          ) : null}
          <Text
            numberOfLines={size === "small" ? 6 : 8}
            style={
              block.style === "quote"
                ? [styles.quote, { color: t.text }]
                : block.style === "heading"
                  ? [styles.heading, { color: t.text }]
                  : [styles.body, { color: t.text }]
            }
          >
            {block.style === "quote" ? `“${block.text}”` : block.text}
          </Text>
        </View>
      );

    case "hero": {
      const ring = size === "small" ? 76 : 92;
      const tone = block.tone === "good" ? t.good : block.tone === "warn" ? t.warn : t.accent;
      const number = (
        <Pressable
          disabled={!onAction || !block.action}
          onPress={() => block.action && onAction?.(block.action)}
          accessibilityRole={block.action ? "button" : undefined}
          accessibilityLabel={`${block.value} ${block.label}`}
          style={{ width: ring, height: ring, alignItems: "center", justifyContent: "center" }}
        >
          <SvgXml
            xml={ringSvg(block.progress ?? 0, ring, 8, tone, block.progress === null ? tone : t.track)}
            width={ring}
            height={ring}
            style={StyleSheet.absoluteFill}
          />
          <Text style={{ fontSize: block.value.length > 3 ? 18 : 28, fontWeight: "700", color: t.text }}>
            {block.value}
          </Text>
        </Pressable>
      );
      return size === "small" ? (
        <View style={{ alignItems: "center", gap: 4 }}>
          {number}
          <Text numberOfLines={2} style={[styles.small, { color: t.text, fontWeight: "700", textAlign: "center" }]}>
            {block.label}
          </Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          {number}
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={2} style={[styles.body, { color: t.text, fontWeight: "700" }]}>
              {block.label}
            </Text>
            {block.caption ? (
              <Text numberOfLines={3} style={[styles.small, { color: block.tone === "warn" ? t.warn : t.muted }]}>
                {block.caption}
              </Text>
            ) : null}
          </View>
        </View>
      );
    }

    case "tiles": {
      const perRow = size === "medium" ? 4 : 2;
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {block.items.map((tile) => {
            const done = tile.state === "done";
            return (
              <Pressable
                key={tile.id}
                disabled={!onAction || !tile.action}
                onPress={() => tile.action && onAction?.(tile.action)}
                accessibilityRole="button"
                accessibilityLabel={`${tile.label}${tile.sub ? `, ${tile.sub}` : ""}`}
                style={{
                  width: `${100 / perRow - 3}%`,
                  minHeight: size === "small" ? 52 : 60,
                  borderRadius: 14,
                  padding: 8,
                  justifyContent: "center",
                  backgroundColor: done ? t.good : t.bg,
                }}
              >
                <Text numberOfLines={1} style={[styles.small, { fontWeight: "700", color: done ? t.onFill : t.text }]}>
                  {tile.label}
                </Text>
                {tile.sub ? (
                  <Text numberOfLines={1} style={[styles.tiny, { color: done ? t.onFill : t.muted }]}>
                    {tile.sub}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      );
    }

    case "pages":
      return null;
  }
}

function Check({ state, t }: { state: CheckState; t: P }) {
  const filled = state === "done" || state === "minimum";
  return (
    <View
      style={[
        styles.check,
        {
          borderColor: filled ? t.good : state === "skipped" ? t.muted : t.line,
          backgroundColor: filled ? t.good : "transparent",
        },
      ]}
    >
      <Text style={{ color: filled ? t.onFill : t.muted, fontSize: 11, fontWeight: "800" }}>
        {state === "done" ? "✓" : state === "minimum" ? "½" : state === "skipped" ? "–" : ""}
      </Text>
    </View>
  );
}

function Bar({ value, t, good, height = 6 }: { value: number | null; t: Theme; good?: boolean; height?: number }) {
  const width = `${Math.round(Math.min(1, Math.max(0, value ?? 0)) * 100)}%` as const;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.track, overflow: "hidden" }}>
      <View
        style={{ width, height, borderRadius: height, backgroundColor: good || (value ?? 0) >= 1 ? t.good : t.accent }}
      />
    </View>
  );
}

function cellStyle(state: CellState, t: Theme) {
  switch (state) {
    case "done":
      return { backgroundColor: t.good, borderColor: t.good };
    case "minimum":
      return { backgroundColor: t.goodSoft, borderColor: t.good };
    case "skipped":
      return { backgroundColor: t.track, borderColor: t.track };
    case "missed":
      return { backgroundColor: t.accentSoft, borderColor: t.accent };
    case "empty":
      return { backgroundColor: "transparent", borderColor: t.line };
    case "off":
      return { backgroundColor: "transparent", borderColor: "transparent" };
  }
}

const format = (n: number) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(1));
const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
    overflow: "hidden",
  },
  header: { minHeight: 20 },
  title: { fontSize: 13, fontWeight: "700", letterSpacing: 0.2 },
  body: { fontSize: 14, lineHeight: 19 },
  small: { fontSize: 13, lineHeight: 17 },
  tiny: { fontSize: 11, lineHeight: 14 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  quote: { fontSize: 16, lineHeight: 23, fontStyle: "italic" },
  big: { fontSize: 26, fontWeight: "700", letterSpacing: -0.5 },
  struck: { textDecorationLine: "line-through" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 28 },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  pill: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 10, minHeight: 32, justifyContent: "center" },
  spark: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 32 },
  cell: { width: 16, height: 16, borderRadius: 4, borderWidth: 1 },
  cellText: { width: 16, textAlign: "center" },
  arrow: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 10 },
});
