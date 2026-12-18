/**
 * Draws a widget snapshot as an Android home-screen widget (RemoteViews via
 * react-native-android-widget). Taps carry the snapshot's actions back to the
 * widget task handler (android-host.ts).
 */
import type { CellState, WidgetAction, WidgetBlock, WidgetSize, WidgetSnapshot } from "@lifeos/domain";
import { FlexWidget, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import { ruledPaperSvg, ringSvg } from "./svg";
import { type WidgetPalette, widgetPalette } from "./themes";

type Hex = `#${string}`;
type Box = { width: number; height: number };
const PAD = 14;

export const ACT = "ACT";

/** The home-screen size bucket for the space Android actually gave the widget. */
export function sizeFor(box: Box): WidgetSize {
  if (box.width < 200) return "small";
  return box.height >= 230 ? "large" : "medium";
}

function deepLink(route: string): string {
  return `lifeos://${route.replace(/^\//, "")}`;
}

function tap(action: WidgetAction | undefined) {
  if (!action) return {};
  if (action.type === "open") return { clickAction: "OPEN_URI", clickActionData: { uri: deepLink(action.route) } };
  return { clickAction: ACT, clickActionData: { action } };
}

/** Light and dark versions for "Match phone"; one fixed look for every other theme. */
export function renderHomeWidget(snapshot: WidgetSnapshot, box: Box) {
  if (snapshot.theme === "auto") {
    return {
      light: <Frame snapshot={snapshot} box={box} p={widgetPalette("auto", false)} />,
      dark: <Frame snapshot={snapshot} box={box} p={widgetPalette("auto", true)} />,
    };
  }
  return <Frame snapshot={snapshot} box={box} p={widgetPalette(snapshot.theme, false)} />;
}

/** Shown before a placed widget has been given something to show. */
export function renderMessage(title: string, body: string, route = "/widgets") {
  const draw = (p: WidgetPalette) => (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: deepLink(route) }}
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: p.bg,
        borderRadius: 22,
        padding: PAD,
        flexDirection: "column",
        justifyContent: "center",
        flexGap: 4,
      }}
    >
      <TextWidget text={title} style={{ fontSize: 14, fontWeight: "700", color: p.text }} maxLines={2} />
      <TextWidget text={body} style={{ fontSize: 12, color: p.muted }} maxLines={4} />
    </FlexWidget>
  );
  return { light: draw(widgetPalette("auto", false)), dark: draw(widgetPalette("auto", true)) };
}

function Frame({ snapshot, box, p }: { snapshot: WidgetSnapshot; box: Box; p: WidgetPalette }) {
  const inner = Math.max(60, box.width - PAD * 2);
  const background =
    p.bg === p.bg2
      ? { backgroundColor: p.bg }
      : { backgroundGradient: { from: p.bg, to: p.bg2, orientation: "TL_BR" as const } };
  const pages = snapshot.blocks.find((b) => b.kind === "pages");
  const body = snapshot.blocks.filter((b) => b.kind !== "pages");
  const content = (
    <FlexWidget
      style={{ width: "match_parent", height: "match_parent", padding: PAD, flexDirection: "column", flexGap: 6 }}
    >
      <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", flexGap: 6 }}>
        <TextWidget
          text={snapshot.title}
          {...tap({ type: "open", route: snapshot.open })}
          style={{ fontSize: 13, fontWeight: "700", color: p.text, letterSpacing: 0.02 }}
          maxLines={1}
          truncate="END"
        />
        {pages?.kind === "pages" && <PageArrows block={pages} p={p} />}
      </FlexWidget>
      {body.length === 0 && snapshot.empty ? (
        <TextWidget text={snapshot.empty} style={{ fontSize: 13, color: p.muted }} maxLines={3} />
      ) : (
        body.map((block, i) => <Block key={i} block={block} size={snapshot.size} p={p} inner={inner} />)
      )}
      {pages?.kind === "pages" && snapshot.size !== "small" && <Tabs block={pages} />}
    </FlexWidget>
  );
  return (
    <OverlapWidget style={{ width: "match_parent", height: "match_parent", borderRadius: 22, ...background }}>
      {p.ruled ? (
        <SvgWidget
          svg={ruledPaperSvg(Math.round(box.width), Math.round(box.height), p.line, p.accent)}
          style={{ width: "match_parent", height: "match_parent" }}
        />
      ) : null}
      {content}
    </OverlapWidget>
  );
}

function Block({ block, size, p, inner }: { block: WidgetBlock; size: WidgetSize; p: WidgetPalette; inner: number }) {
  switch (block.kind) {
    case "checklist":
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 2 }}>
          {block.items.map((item) => {
            const filled = item.state === "done" || item.state === "minimum";
            return (
              <FlexWidget
                key={item.id}
                {...tap(item.action)}
                style={{
                  width: "match_parent",
                  flexDirection: "row",
                  alignItems: "center",
                  flexGap: 8,
                  paddingVertical: 3,
                }}
              >
                <FlexWidget
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: filled ? p.good : p.line,
                    backgroundColor: filled ? p.good : ("#00000000" as Hex),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <TextWidget
                    text={
                      item.state === "done"
                        ? "✓"
                        : item.state === "minimum"
                          ? "½"
                          : item.state === "skipped"
                            ? "–"
                            : " "
                    }
                    style={{ fontSize: 11, fontWeight: "700", color: filled ? p.onFill : p.muted }}
                  />
                </FlexWidget>
                <TextWidget
                  text={item.label}
                  style={{ fontSize: 14, color: item.state === "open" ? p.text : p.muted }}
                  maxLines={1}
                  truncate="END"
                />
              </FlexWidget>
            );
          })}
          {block.more > 0 && <TextWidget text={`+${block.more} more`} style={{ fontSize: 11, color: p.muted }} />}
        </FlexWidget>
      );

    case "metric": {
      const peak = Math.max(1, ...block.history.map((h) => h.value ?? 0), block.target ?? 0);
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 6 }}>
          <FlexWidget style={{ flexDirection: "row", alignItems: "flex-end", flexGap: 4 }}>
            <TextWidget
              text={block.value === null ? "–" : fmt(block.value)}
              style={{ fontSize: 28, fontWeight: "700", color: block.met ? p.good : p.text }}
            />
            <TextWidget
              text={`${block.target !== null ? `/ ${fmt(block.target)} ` : ""}${block.unit}`}
              style={{ fontSize: 12, color: p.muted, marginBottom: 5 }}
            />
          </FlexWidget>
          {block.progress !== null && <Bar value={block.progress} width={inner} p={p} good={block.met} />}
          {size !== "small" && block.history.length > 1 && (
            <FlexWidget style={{ flexDirection: "row", alignItems: "flex-end", flexGap: 3, height: 30 }}>
              {block.history.map((h) => (
                <FlexWidget
                  key={h.day}
                  style={{
                    width: Math.max(6, Math.floor((inner - 3 * block.history.length) / block.history.length)),
                    height: Math.max(3, Math.round(((h.value ?? 0) / peak) * 30)),
                    borderRadius: 3,
                    backgroundColor: h.value === null ? p.track : p.accentSoft,
                  }}
                />
              ))}
            </FlexWidget>
          )}
          <FlexWidget style={{ flexDirection: "row", flexGap: 6 }}>
            {block.quickAdd.map((q) => (
              <FlexWidget
                key={q.label}
                {...tap(q.action)}
                style={{ backgroundColor: p.accent, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 }}
              >
                <TextWidget text={q.label} style={{ fontSize: 13, fontWeight: "700", color: p.onFill }} />
              </FlexWidget>
            ))}
          </FlexWidget>
        </FlexWidget>
      );
    }

    case "progress":
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 5 }}>
          <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", flexGap: 10 }}>
            <SvgWidget svg={ringSvg(block.value ?? 0, 52, 7, p.accent, p.track)} style={{ width: 52, height: 52 }} />
            <FlexWidget style={{ flexDirection: "column" }}>
              <TextWidget text={pct(block.value)} style={{ fontSize: 22, fontWeight: "700", color: p.text }} />
              <TextWidget text={block.label} style={{ fontSize: 12, color: p.muted }} maxLines={2} truncate="END" />
            </FlexWidget>
          </FlexWidget>
          {block.children.map((c) => (
            <FlexWidget key={c.id} style={{ width: "match_parent", flexDirection: "column", flexGap: 2 }}>
              <TextWidget
                text={`${c.label} · ${pct(c.value)}`}
                style={{ fontSize: 12, color: p.text }}
                maxLines={1}
                truncate="END"
              />
              <Bar value={c.value} width={inner} p={p} height={4} />
            </FlexWidget>
          ))}
        </FlexWidget>
      );

    case "grid": {
      const labelWidth = size === "small" || block.rows.every((r) => !r.label) ? 0 : 92;
      const cell = Math.max(
        10,
        Math.min(18, Math.floor((inner - labelWidth - 3 * block.columns.length) / block.columns.length)),
      );
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 3 }}>
          <FlexWidget style={{ flexDirection: "row", flexGap: 3, paddingLeft: labelWidth }}>
            {block.columns.map((c) => (
              <TextWidget
                key={c.day}
                text={c.label}
                style={{
                  width: cell,
                  textAlign: "center",
                  fontSize: 10,
                  fontWeight: c.today ? "700" : "400",
                  color: c.today ? p.accent : p.muted,
                }}
              />
            ))}
          </FlexWidget>
          {block.rows.map((row) => (
            <FlexWidget key={row.id} style={{ flexDirection: "row", alignItems: "center", flexGap: 3 }}>
              {labelWidth > 0 && (
                <TextWidget
                  text={row.label}
                  style={{ width: labelWidth - 3, fontSize: 11, color: p.text }}
                  maxLines={1}
                  truncate="END"
                />
              )}
              {row.cells.map((c) => (
                <FlexWidget
                  key={c.day}
                  {...tap(c.action)}
                  style={{ width: cell, height: cell, borderRadius: 4, borderWidth: 1, ...cellColors(c.state, p) }}
                />
              ))}
            </FlexWidget>
          ))}
        </FlexWidget>
      );
    }

    case "timeline":
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 2 }}>
          {block.items.map((item) => (
            <FlexWidget
              key={item.id}
              {...tap(item.action)}
              style={{
                width: "match_parent",
                flexDirection: "row",
                alignItems: "center",
                flexGap: 8,
                paddingVertical: 3,
                paddingHorizontal: 4,
                borderRadius: 8,
                backgroundColor: item.state === "now" ? p.accentSoft : ("#00000000" as Hex),
              }}
            >
              <TextWidget
                text={item.state === "now" ? "NOW" : (item.time ?? "—")}
                style={{ width: 38, fontSize: 11, fontWeight: "700", color: item.state === "now" ? p.accent : p.muted }}
              />
              <TextWidget
                text={item.state === "done" ? `✓ ${item.label}` : item.label}
                style={{
                  fontSize: 14,
                  fontWeight: item.state === "next" ? "700" : "400",
                  color: item.state === "past" || item.state === "done" ? p.muted : p.text,
                }}
                maxLines={1}
                truncate="END"
              />
            </FlexWidget>
          ))}
        </FlexWidget>
      );

    case "text":
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 2 }}>
          {block.caption ? (
            <TextWidget
              text={block.caption.toUpperCase()}
              style={{ fontSize: 10, color: p.muted, letterSpacing: 0.1 }}
            />
          ) : null}
          <TextWidget
            text={block.style === "quote" ? `“${block.text}”` : block.text}
            style={{
              fontSize: block.style === "heading" ? 18 : block.style === "quote" ? 15 : 13,
              fontWeight: block.style === "heading" ? "700" : "400",
              fontStyle: block.style === "quote" ? "italic" : "normal",
              color: block.style === "body" ? p.muted : p.text,
            }}
            maxLines={size === "small" ? 5 : 8}
            truncate="END"
          />
        </FlexWidget>
      );

    case "hero": {
      const ring = size === "small" ? 76 : 92;
      const tone = block.tone === "good" ? p.good : block.tone === "warn" ? p.warn : p.accent;
      const number = (
        <OverlapWidget {...tap(block.action)} style={{ width: ring, height: ring }}>
          <SvgWidget
            svg={ringSvg(block.progress ?? 0, ring, 8, tone, block.progress === null ? tone : p.track)}
            style={{ width: ring, height: ring }}
          />
          <FlexWidget style={{ width: ring, height: ring, alignItems: "center", justifyContent: "center" }}>
            <TextWidget
              text={block.value}
              style={{ fontSize: block.value.length > 3 ? 18 : 28, fontWeight: "700", color: p.text }}
            />
          </FlexWidget>
        </OverlapWidget>
      );
      const words = (
        <FlexWidget style={{ flexDirection: "column", flexGap: 2 }}>
          <TextWidget text={block.label} style={{ fontSize: 14, fontWeight: "700", color: p.text }} maxLines={2} />
          {block.caption ? (
            <TextWidget
              text={block.caption}
              style={{ fontSize: 12, color: block.tone === "warn" ? p.warn : p.muted }}
              maxLines={3}
              truncate="END"
            />
          ) : null}
        </FlexWidget>
      );
      return size === "small" ? (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", alignItems: "center", flexGap: 4 }}>
          {number}
          <TextWidget
            text={block.label}
            style={{ fontSize: 12, fontWeight: "700", color: p.text, textAlign: "center" }}
            maxLines={2}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", flexGap: 12 }}>
          {number}
          {words}
        </FlexWidget>
      );
    }

    case "tiles": {
      const perRow = size === "medium" ? 4 : 2;
      const rows: (typeof block.items)[] = [];
      for (let i = 0; i < block.items.length; i += perRow) rows.push(block.items.slice(i, i + perRow));
      const tileWidth = Math.floor((inner - 6 * (perRow - 1)) / perRow);
      return (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", flexGap: 6 }}>
          {rows.map((row, r) => (
            <FlexWidget key={r} style={{ flexDirection: "row", flexGap: 6 }}>
              {row.map((t) => (
                <FlexWidget
                  key={t.id}
                  {...tap(t.action)}
                  style={{
                    width: tileWidth,
                    height: size === "small" ? 52 : 60,
                    borderRadius: 14,
                    padding: 8,
                    flexDirection: "column",
                    justifyContent: "center",
                    backgroundColor: t.state === "done" ? p.good : p.surface,
                  }}
                >
                  <TextWidget
                    text={t.label}
                    style={{ fontSize: 13, fontWeight: "700", color: t.state === "done" ? p.onFill : p.text }}
                    maxLines={1}
                    truncate="END"
                  />
                  {t.sub ? (
                    <TextWidget
                      text={t.sub}
                      style={{ fontSize: 10, color: t.state === "done" ? p.onFill : p.muted }}
                      maxLines={1}
                      truncate="END"
                    />
                  ) : null}
                </FlexWidget>
              ))}
            </FlexWidget>
          ))}
        </FlexWidget>
      );
    }

    case "pages":
      return null;
  }
}

function PageArrows({ block, p }: { block: Extract<WidgetBlock, { kind: "pages" }>; p: WidgetPalette }) {
  const count = block.tabs.length;
  const prev: WidgetAction = { type: "flip_page", page: (block.current - 1 + count) % count };
  const next: WidgetAction = { type: "flip_page", page: (block.current + 1) % count };
  const arrow = (label: string, action: WidgetAction) => (
    <FlexWidget
      {...tap(action)}
      style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: p.surface }}
    >
      <TextWidget text={label} style={{ fontSize: 14, fontWeight: "700", color: p.text }} />
    </FlexWidget>
  );
  return (
    <FlexWidget style={{ flexDirection: "row", flexGap: 4 }}>
      {arrow("‹", prev)}
      {arrow("›", next)}
    </FlexWidget>
  );
}

/** Sticky-note bookmark tabs, like the edge of a real journal. */
function Tabs({ block }: { block: Extract<WidgetBlock, { kind: "pages" }> }) {
  return (
    <FlexWidget style={{ width: "match_parent", flexDirection: "row", flexGap: 3 }}>
      {block.tabs.map((t, i) => (
        <FlexWidget
          key={i}
          {...tap(t.action)}
          style={{
            paddingHorizontal: 6,
            paddingVertical: i === block.current ? 5 : 3,
            borderTopLeftRadius: 6,
            borderTopRightRadius: 6,
            backgroundColor: t.color as Hex,
          }}
        >
          <TextWidget
            text={t.label.slice(0, 4)}
            style={{ fontSize: 9, fontWeight: i === block.current ? "700" : "400", color: "#2B2622" }}
          />
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

function Bar({
  value,
  width,
  p,
  good,
  height = 6,
}: {
  value: number | null;
  width: number;
  p: WidgetPalette;
  good?: boolean;
  height?: number;
}) {
  const fill = Math.round(Math.min(1, Math.max(0, value ?? 0)) * width);
  return (
    <FlexWidget style={{ width, height, borderRadius: height, backgroundColor: p.track }}>
      {fill > 0 ? (
        <FlexWidget
          style={{
            width: fill,
            height,
            borderRadius: height,
            backgroundColor: good || (value ?? 0) >= 1 ? p.good : p.accent,
          }}
        />
      ) : null}
    </FlexWidget>
  );
}

function cellColors(state: CellState, p: WidgetPalette): { backgroundColor: Hex; borderColor: Hex } {
  const clear = "#00000000" as Hex;
  switch (state) {
    case "done":
      return { backgroundColor: p.good, borderColor: p.good };
    case "minimum":
      return { backgroundColor: p.goodSoft, borderColor: p.good };
    case "skipped":
      return { backgroundColor: p.track, borderColor: p.track };
    case "missed":
      return { backgroundColor: p.accentSoft, borderColor: p.accent };
    case "empty":
      return { backgroundColor: clear, borderColor: p.line };
    case "off":
      return { backgroundColor: clear, borderColor: clear };
  }
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(1));
const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
