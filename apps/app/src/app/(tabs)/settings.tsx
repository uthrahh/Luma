import { ImportError, buildSeed, exportAll, importAll, isSetupPack } from "@lifeos/data";
import Constants from "expo-constants";
import { useState } from "react";
import { Platform, View } from "react-native";
import { pickJsonFile, saveTextFile } from "../../lib/files";
import { STARTER_FILES } from "../../lib/starter";
import { useDerived, usePendingCount, useStore } from "../../lib/store";
import { today } from "../../lib/today";
import { Button, Card, Screen, Section, T } from "../../ui/kit";
import { space, useTheme } from "../../ui/theme";

type Message = { kind: "ok" | "error"; text: string; details?: string[] };

const COUNTED: { kind: Parameters<ReturnType<typeof useStore>["list"]>[0]; label: string }[] = [
  { kind: "habit", label: "Habits" },
  { kind: "habit_log", label: "Habit logs" },
  { kind: "goal_node", label: "Goal nodes" },
  { kind: "problem_node", label: "Problems" },
  { kind: "metric", label: "Trackers" },
  { kind: "library_item", label: "Library items" },
  { kind: "quote", label: "Quotes" },
  { kind: "playbook_card", label: "Playbook cards" },
  { kind: "journal_template", label: "Journal templates" },
  { kind: "conflict_copy", label: "Conflict copies to review" },
];

export default function SettingsScreen() {
  const store = useStore();
  const t = useTheme();
  const pending = usePendingCount();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const counts = useDerived(
    COUNTED.map((c) => c.kind),
    (s) => COUNTED.map((c) => ({ ...c, count: s.list(c.kind).length })),
  );

  const run = async (fn: () => Promise<Message | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await fn();
      if (result) setMessage(result);
    } catch (e) {
      if (e instanceof ImportError) setMessage({ kind: "error", text: e.message, details: e.problems });
      else setMessage({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const onExport = () =>
    run(async () => {
      const file = exportAll(store);
      await saveTextFile(`lifeos-export-${today()}.json`, JSON.stringify(file));
      return { kind: "ok", text: `Exported ${file.records.length} records.` };
    });

  const onImport = () =>
    run(async () => {
      const value = await pickJsonFile();
      if (value === null) return null;
      if (isSetupPack(value)) {
        const result = buildSeed(value.files, [STARTER_FILES]);
        if (result.errors.length > 0) {
          return {
            kind: "error",
            text: `The personal setup has ${result.errors.length} broken reference(s). Nothing was imported.`,
            details: result.errors.slice(0, 20),
          };
        }
        const { inserted, skipped } = await store.applySeed(result.records, "personal");
        return {
          kind: "ok",
          text: `Personal setup imported: ${inserted} added or updated, ${skipped} kept as you had them.`,
        };
      }
      const report = await importAll(store, value);
      return {
        kind: "ok",
        text: `Imported ${report.total} records: ${report.applied} applied, ${report.kept} already up to date${report.conflicts ? `, ${report.conflicts} conflict copies kept` : ""}.`,
      };
    });

  return (
    <Screen>
      <T variant="title">Settings</T>

      <Section title="Your data">
        <Card style={{ gap: space.md }}>
          <T variant="muted">
            Everything is stored on this device first. Export a backup any time; importing never deletes anything and
            keeps whichever version of each item is newer.
          </T>
          <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
            <Button label="Export backup" onPress={onExport} disabled={busy} />
            <Button label="Import file…" kind="quiet" onPress={onImport} disabled={busy} />
          </View>
          <T variant="small">
            Import accepts a LifeOS backup or your personal-setup file (made with `npm run setup:pack`).
          </T>
          {message && (
            <View style={{ gap: 4 }}>
              <T style={{ color: message.kind === "ok" ? t.good : t.accent }}>{message.text}</T>
              {message.details?.map((d) => (
                <T key={d} variant="small">
                  • {d}
                </T>
              ))}
            </View>
          )}
        </Card>
      </Section>

      <Section title="On this device">
        <Card style={{ gap: 6 }}>
          {counts
            .filter((c) => c.count > 0 || c.kind === "habit")
            .map((c) => (
              <View key={c.kind} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <T variant="muted">{c.label}</T>
                <T>{c.count}</T>
              </View>
            ))}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: space.sm }}>
            <T variant="muted">Changes waiting to sync</T>
            <T>{pending}</T>
          </View>
          <T variant="small" style={{ marginTop: space.xs }}>
            Sync with your other devices arrives once a Supabase project is connected.
          </T>
        </Card>
      </Section>

      <Section title="About">
        <Card style={{ gap: 4 }}>
          <T variant="muted">
            LifeOS {Constants.expoConfig?.version ?? ""} · {Platform.OS}
          </T>
          <T variant="small">Device id {store.deviceId.slice(0, 8)}</T>
          <T variant="small">LifeOS tracks and reminds. It doesn't give medical or financial advice.</T>
        </Card>
      </Section>
    </Screen>
  );
}
