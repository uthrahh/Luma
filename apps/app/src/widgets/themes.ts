/**
 * Widget themes, shared by the in-app preview and the home-screen renderer.
 * Colours are plain hex so both React Native and Android RemoteViews accept them.
 */
import type { WidgetTheme } from "@lifeos/domain";

export interface WidgetPalette {
  /** Solid background, or the start of a gradient. */
  bg: `#${string}`;
  /** End of the background gradient (top-left → bottom-right); same as bg for flat themes. */
  bg2: `#${string}`;
  surface: `#${string}`;
  text: `#${string}`;
  muted: `#${string}`;
  line: `#${string}`;
  accent: `#${string}`;
  accentSoft: `#${string}`;
  good: `#${string}`;
  goodSoft: `#${string}`;
  warn: `#${string}`;
  track: `#${string}`;
  /** Text on accent/good fills. */
  onFill: `#${string}`;
  /** Draw ruled notebook lines behind the content. */
  ruled: boolean;
}

const light: WidgetPalette = {
  bg: "#FFFDF8",
  bg2: "#FFFDF8",
  surface: "#F6F1E9",
  text: "#2B2622",
  muted: "#7A7067",
  line: "#E7DFD3",
  accent: "#C8553D",
  accentSoft: "#F3DCD3",
  good: "#3F7D5C",
  goodSoft: "#DCEDE2",
  warn: "#B7791F",
  track: "#EDE6DA",
  onFill: "#FFFFFF",
  ruled: false,
};

const dark: WidgetPalette = {
  bg: "#221E1B",
  bg2: "#221E1B",
  surface: "#2E2925",
  text: "#F2ECE4",
  muted: "#A89D92",
  line: "#36302B",
  accent: "#E07A5F",
  accentSoft: "#43281F",
  good: "#7BC29A",
  goodSoft: "#1F3529",
  warn: "#E0B15A",
  track: "#3A332E",
  onFill: "#171412",
  ruled: false,
};

const PALETTES: Record<Exclude<WidgetTheme, "auto">, WidgetPalette> = {
  paper: {
    bg: "#FBF6E9",
    bg2: "#F6EFDC",
    surface: "#F1E8D2",
    text: "#2F3A56",
    muted: "#7C7A73",
    line: "#C9D7EA",
    accent: "#D2574A",
    accentSoft: "#F7D9D2",
    good: "#4C8C5E",
    goodSoft: "#D7EBD9",
    warn: "#C1851C",
    track: "#E6DCC4",
    onFill: "#FFFFFF",
    ruled: true,
  },
  ink: {
    bg: "#14161C",
    bg2: "#1E2230",
    surface: "#262B39",
    text: "#EEF1F8",
    muted: "#9AA3B8",
    line: "#2F3647",
    accent: "#8AB4FF",
    accentSoft: "#26324D",
    good: "#6FD3A0",
    goodSoft: "#1D3A2E",
    warn: "#F2C46D",
    track: "#2B3142",
    onFill: "#0E1117",
    ruled: false,
  },
  sunrise: {
    bg: "#FF9A62",
    bg2: "#E8577E",
    surface: "#FFFFFF33",
    text: "#FFFFFF",
    muted: "#FFE6DA",
    line: "#FFFFFF44",
    accent: "#FFFFFF",
    accentSoft: "#FFFFFF33",
    good: "#FFF3B0",
    goodSoft: "#FFFFFF2E",
    warn: "#FFF3B0",
    track: "#FFFFFF40",
    onFill: "#C2415E",
    ruled: false,
  },
  ocean: {
    bg: "#2E8BC0",
    bg2: "#163E73",
    surface: "#FFFFFF26",
    text: "#FFFFFF",
    muted: "#CFE6F7",
    line: "#FFFFFF3D",
    accent: "#9BE7FF",
    accentSoft: "#FFFFFF2E",
    good: "#A6F4C5",
    goodSoft: "#FFFFFF26",
    warn: "#FFE08A",
    track: "#FFFFFF38",
    onFill: "#123A66",
    ruled: false,
  },
  forest: {
    bg: "#3C7A55",
    bg2: "#1D3B2C",
    surface: "#FFFFFF22",
    text: "#F4FBF6",
    muted: "#CFE5D7",
    line: "#FFFFFF33",
    accent: "#F6D365",
    accentSoft: "#FFFFFF26",
    good: "#B8F2C8",
    goodSoft: "#FFFFFF22",
    warn: "#F6D365",
    track: "#FFFFFF33",
    onFill: "#1D3B2C",
    ruled: false,
  },
};

export const THEME_LABELS: Record<WidgetTheme, string> = {
  auto: "Match phone",
  paper: "Paper",
  ink: "Ink",
  sunrise: "Sunrise",
  ocean: "Ocean",
  forest: "Forest",
};

export function widgetPalette(theme: WidgetTheme, dark_: boolean): WidgetPalette {
  return theme === "auto" ? (dark_ ? dark : light) : PALETTES[theme];
}
