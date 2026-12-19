import { useState } from "react";
import { TextInput, View } from "react-native";
import { useSyncController, useSyncState } from "../lib/sync";
import { Button, Card, T } from "./kit";
import { radius, space, useTheme } from "./theme";

function ago(ms: number | null): string {
  if (ms === null) return "never";
  const minutes = Math.round((Date.now() - ms) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : new Date(ms).toLocaleDateString();
}

/** Settings → Sync: sign in once per device, then sync runs by itself. */
export function SyncCard({ pending }: { pending: number }) {
  const t = useTheme();
  const controller = useSyncController();
  const state = useSyncState();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  if (!state.configured || !controller) {
    return (
      <Card style={{ gap: space.sm }}>
        <T variant="muted">Sync isn't set up in this build yet. Your data stays on this device.</T>
        <T variant="small">Changes waiting to sync: {pending}</T>
      </Card>
    );
  }

  const act = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    try {
      const done = await fn();
      if (done) setNote({ ok: true, text: done });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const input = [
    {
      borderWidth: 1,
      borderColor: t.line,
      borderRadius: radius.sm,
      paddingHorizontal: space.md,
      minHeight: 44,
      color: t.text,
    },
  ];

  if (state.status === "signed_out") {
    const ready = email.includes("@") && password.length >= 8;
    return (
      <Card style={{ gap: space.md }}>
        <T variant="muted">
          Sign in to keep your phone and laptop in step. Your data is copied to your own Supabase project, and only your
          account can read it.
        </T>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          placeholderTextColor={t.muted}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          accessibilityLabel="Email"
          style={input}
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Password (8+ characters)"
          placeholderTextColor={t.muted}
          secureTextEntry
          autoComplete="password"
          textContentType="password"
          accessibilityLabel="Password"
          onSubmitEditing={() => ready && void act(async () => (await controller.signIn(email, password), null))}
          style={input}
        />
        <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
          <Button
            label="Sign in"
            disabled={busy || !ready}
            onPress={() => act(async () => (await controller.signIn(email, password), null))}
          />
          <Button
            label="Create account"
            kind="quiet"
            disabled={busy || !ready}
            onPress={() =>
              act(async () =>
                (await controller.signUp(email, password))
                  ? null
                  : "Check your email to confirm the account, then sign in here.",
              )
            }
          />
          <Button
            label="Forgot password"
            kind="quiet"
            disabled={busy || !email.includes("@")}
            onPress={() =>
              act(async () => {
                await controller.sendPasswordReset(email);
                return "If that email has an account, a reset link is on its way.";
              })
            }
          />
        </View>
        {(note ?? state.message) && (
          <T style={{ color: note?.ok ? t.good : t.accent }}>{note?.text ?? state.message}</T>
        )}
      </Card>
    );
  }

  const status =
    state.status === "syncing"
      ? "Syncing…"
      : state.status === "offline"
        ? `Offline. Last synced ${ago(state.lastSyncedAt)}.`
        : state.status === "error"
          ? "Sync failed."
          : `Up to date · last synced ${ago(state.lastSyncedAt)}`;
  return (
    <Card style={{ gap: space.md }}>
      <T>Signed in as {state.email ?? "your account"}</T>
      <T variant="muted">{status}</T>
      <T variant="small">Changes waiting to sync: {pending}</T>
      {(note ?? state.message) && (
        <T style={{ color: note?.ok ? t.good : state.status === "error" ? t.accent : t.muted }}>
          {note?.text ?? state.message}
        </T>
      )}
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        <Button
          label="Sync now"
          disabled={busy || state.status === "syncing"}
          onPress={() => act(async () => (await controller.syncNow(), null))}
        />
        <Button
          label="Sign out"
          kind="quiet"
          disabled={busy}
          onPress={() => act(async () => (await controller.signOut(), null))}
        />
      </View>
      <T variant="small">Signing out keeps everything on this device.</T>
    </Card>
  );
}
