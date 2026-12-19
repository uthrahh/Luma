import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { type OpenState, StoreProvider, useStore } from "../lib/store";
import { useSyncHost } from "../lib/sync";
import { useWidgetHost } from "../lib/widget-bridge";
import { useHomeScreenWidgets } from "../widgets/android-host";
import { Button, T } from "../ui/kit";
import { useTheme } from "../ui/theme";

function Fallback({ state }: { state: OpenState }) {
  const t = useTheme();
  return (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.bg, padding: 24, gap: 12 }}
    >
      {state.status === "error" ? (
        <>
          <T variant="heading">LifeOS couldn't open its database</T>
          <T variant="muted" style={{ textAlign: "center" }}>
            {state.error.message}
          </T>
          <T variant="small" style={{ textAlign: "center" }}>
            Your data hasn't been touched. Close the app and open it again; if this keeps happening, keep the app
            installed and don't clear its storage.
          </T>
        </>
      ) : state.status === "busy" || state.status === "moved" ? (
        <>
          <T variant="heading">
            {state.status === "busy" ? "LifeOS is open in another tab" : "LifeOS moved to another tab"}
          </T>
          <T variant="muted" style={{ textAlign: "center", maxWidth: 420 }}>
            Your data lives in one tab at a time so nothing gets overwritten. Widget windows keep working either way.
          </T>
          <Button label="Use LifeOS here" onPress={state.takeOver} />
        </>
      ) : (
        <ActivityIndicator color={t.accent} />
      )}
    </View>
  );
}

/** Keeps web widget windows and home-screen widgets current, and runs sync. */
function WidgetHost() {
  const store = useStore();
  useWidgetHost(store);
  useHomeScreenWidgets(store);
  useSyncHost(store);
  return null;
}

export default function RootLayout() {
  const pathname = usePathname();
  // Web widget windows render snapshots from the main tab and must not open the database themselves (D-045).
  const widgetWindow = Platform.OS === "web" && pathname.startsWith("/widget/");
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {widgetWindow ? (
        <Stack screenOptions={{ headerShown: false }} />
      ) : (
        <StoreProvider fallback={(state) => <Fallback state={state} />}>
          <WidgetHost />
          <Stack screenOptions={{ headerShown: false }} />
        </StoreProvider>
      )}
    </SafeAreaProvider>
  );
}
