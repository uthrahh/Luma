import type { ReactNode } from "react";
import {
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, space, useTheme } from "./theme";

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const content = <View style={[styles.inner, { paddingTop: insets.top + space.lg }]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xl * 2 }} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </View>
  );
}

export function Card({ style, ...props }: ViewProps) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }, style]} {...props} />;
}

type Variant = "title" | "heading" | "body" | "muted" | "small";

export function T({ variant = "body", style, ...props }: TextProps & { variant?: Variant }) {
  const t = useTheme();
  const color = variant === "muted" || variant === "small" ? t.muted : t.text;
  return <Text style={[styles[variant], { color }, style]} {...props} />;
}

export function Button({
  label,
  kind = "primary",
  style,
  ...props
}: PressableProps & { label: string; kind?: "primary" | "quiet" }) {
  const t = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      style={(state) => [
        styles.button,
        {
          backgroundColor: primary ? t.accent : "transparent",
          borderColor: primary ? t.accent : t.line,
          opacity: props.disabled ? 0.5 : state.pressed ? 0.8 : 1,
        },
        typeof style === "function" ? style(state) : style,
      ]}
      {...props}
    >
      <Text style={[styles.buttonText, { color: primary ? "#FFFFFF" : t.text }]}>{label}</Text>
    </Pressable>
  );
}

export function ProgressBar({ value, height = 6 }: { value: number | null; height?: number }) {
  const t = useTheme();
  const pct = value === null ? 0 : Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height, borderRadius: height, backgroundColor: t.track, overflow: "hidden" }}
    >
      <View
        style={{ width: `${pct}%`, height, borderRadius: height, backgroundColor: pct >= 100 ? t.good : t.accent }}
      />
    </View>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ marginTop: space.xl }}>
      <View style={styles.sectionHeader}>
        <T variant="heading">{title}</T>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  inner: { paddingHorizontal: space.lg, maxWidth: 720, width: "100%", alignSelf: "center" },
  card: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
  title: { fontSize: 28, fontWeight: "700", letterSpacing: -0.3 },
  heading: { fontSize: 17, fontWeight: "700" },
  body: { fontSize: 16, lineHeight: 22 },
  muted: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  button: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: "center",
    minHeight: 44,
    justifyContent: "center",
  },
  buttonText: { fontSize: 15, fontWeight: "600" },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: space.sm,
  },
});
