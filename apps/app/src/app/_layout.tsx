import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StoreProvider } from "../lib/store";
import { T } from "../ui/kit";
import { useTheme } from "../ui/theme";

function Fallback({ error }: { error?: Error }) {
  const t = useTheme();
  return (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.bg, padding: 24, gap: 12 }}
    >
      {error ? (
        <>
          <T variant="heading">LifeOS couldn't open its database</T>
          <T variant="muted" style={{ textAlign: "center" }}>
            {error.message}
          </T>
          <T variant="small" style={{ textAlign: "center" }}>
            Your data hasn't been touched. Close the app and open it again; if this keeps happening, keep the app
            installed and don't clear its storage.
          </T>
        </>
      ) : (
        <ActivityIndicator color={t.accent} />
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <StoreProvider fallback={(state) => <Fallback error={state.status === "error" ? state.error : undefined} />}>
        <Stack screenOptions={{ headerShown: false }} />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
