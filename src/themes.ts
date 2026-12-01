import type { ITheme } from "@xterm/xterm";

type Theme = { bg: string; fg: string; accent: string; colors: string[] };

// colors: as 16 cores ANSI na ordem black, red, green, yellow, blue, magenta, cyan, white, depois as bright.
export const themes: Record<string, Theme> = {
  tillus: {
    bg: "#0f1115", fg: "#c9d1cc", accent: "#7ee0a5",
    colors: ["#1a1d23", "#f0717d", "#7ee0a5", "#f0c36b", "#7fb4ff", "#c39bff", "#6fd6e0", "#c9d1cc",
             "#5c6560", "#ff8f9a", "#a8f0c4", "#ffd890", "#a3c9ff", "#d6b8ff", "#96e6ee", "#e8eee9"],
  },
  "tokyo-night": {
    bg: "#1a1b26", fg: "#c0caf5", accent: "#7aa2f7",
    colors: ["#15161e", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#a9b1d6",
             "#414868", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#c0caf5"],
  },
  dracula: {
    bg: "#282a36", fg: "#f8f8f2", accent: "#bd93f9",
    colors: ["#21222c", "#ff5555", "#50fa7b", "#f1fa8c", "#bd93f9", "#ff79c6", "#8be9fd", "#f8f8f2",
             "#6272a4", "#ff6e6e", "#69ff94", "#ffffa5", "#d6acff", "#ff92df", "#a4ffff", "#ffffff"],
  },
  catppuccin: {
    bg: "#1e1e2e", fg: "#cdd6f4", accent: "#cba6f7",
    colors: ["#45475a", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#bac2de",
             "#585b70", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#a6adc8"],
  },
  nord: {
    bg: "#2e3440", fg: "#d8dee9", accent: "#88c0d0",
    colors: ["#3b4252", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#88c0d0", "#e5e9f0",
             "#4c566a", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#8fbcbb", "#eceff4"],
  },
};

const names = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];

export function getTheme(name: string): Theme {
  return themes[name] ?? themes.tillus;
}

export function xtermTheme(t: Theme): ITheme {
  const palette = Object.fromEntries(
    t.colors.map((c, i) => [i < 8 ? names[i] : "bright" + names[i - 8][0].toUpperCase() + names[i - 8].slice(1), c]),
  );
  // fundo transparente: quem pinta é o CSS, para a opacidade da janela funcionar
  return { ...palette, background: "#00000000", foreground: t.fg, cursor: t.accent, selectionBackground: t.accent + "55" };
}
