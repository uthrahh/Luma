import { Tabs } from "expo-router";
import { type ColorValue, Text } from "react-native";
import { useTheme } from "../../ui/theme";

function Glyph({ char, color }: { char: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 18 }}>{char}</Text>;
}

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.line },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Today", tabBarIcon: ({ color }) => <Glyph char="☀" color={color} /> }}
      />
      <Tabs.Screen
        name="goals"
        options={{ title: "Goals", tabBarIcon: ({ color }) => <Glyph char="◎" color={color} /> }}
      />
      <Tabs.Screen
        name="widgets"
        options={{ title: "Widgets", tabBarIcon: ({ color }) => <Glyph char="▦" color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Settings", tabBarIcon: ({ color }) => <Glyph char="⚙" color={color} /> }}
      />
    </Tabs>
  );
}
