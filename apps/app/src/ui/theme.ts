import { useColorScheme } from "react-native";

const light = {
  bg: "#F6F1E9",
  card: "#FFFDF8",
  text: "#2B2622",
  muted: "#7A7067",
  line: "#E7DFD3",
  accent: "#C8553D",
  accentSoft: "#F3DCD3",
  good: "#3F7D5C",
  goodSoft: "#DCEDE2",
  warn: "#B7791F",
  warnSoft: "#F6E7C8",
  track: "#EDE6DA",
};

const dark: typeof light = {
  bg: "#171412",
  card: "#221E1B",
  text: "#F2ECE4",
  muted: "#A89D92",
  line: "#36302B",
  accent: "#E07A5F",
  accentSoft: "#43281F",
  good: "#7BC29A",
  goodSoft: "#1F3529",
  warn: "#E0B15A",
  warnSoft: "#3B2F17",
  track: "#2E2925",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 14, lg: 20 } as const;
