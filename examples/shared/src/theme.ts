/** Light and dark palettes shared by every demo scene. */
import { parseColor, type RGBA } from "thoth-flow";

export type ThemeName = "light" | "dark";

export interface Palette {
  name: ThemeName;
  /** CSS colour of the area behind the canvas. */
  canvas: string;
  /** CSS colour of the background dots. */
  dots: string;
  card: RGBA;
  border: RGBA;
  text: RGBA;
  muted: RGBA;
  shadow: RGBA;
  edge: RGBA;
  edgeSelected: RGBA;
  accent: RGBA;
}

export const PALETTES: Record<ThemeName, Palette> = {
  light: {
    name: "light",
    canvas: "#f8fafc",
    dots: "#cbd5e1",
    card: parseColor("#ffffff"),
    border: parseColor("#e2e8f0"),
    text: parseColor("#0f172a"),
    muted: parseColor("#64748b"),
    shadow: [0, 0, 0, 0.08],
    edge: parseColor("#94a3b8"),
    edgeSelected: parseColor("#2563eb"),
    accent: parseColor("#5847e8"),
  },
  dark: {
    name: "dark",
    canvas: "#101218",
    dots: "#2c313c",
    card: parseColor("#1b1e26"),
    border: parseColor("#2f3441"),
    text: parseColor("#e6e8ee"),
    muted: parseColor("#8b93a3"),
    shadow: [0, 0, 0, 0.45],
    edge: parseColor("#4b5466"),
    edgeSelected: parseColor("#7b6dff"),
    accent: parseColor("#7b6dff"),
  },
};

/** Mixes `color` over `base` by `amount` (0..1), giving an opaque colour. */
export function tint(base: RGBA, color: RGBA, amount: number): RGBA {
  return [
    base[0] + (color[0] - base[0]) * amount,
    base[1] + (color[1] - base[1]) * amount,
    base[2] + (color[2] - base[2]) * amount,
    1,
  ];
}

export const SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Small deterministic PRNG so every run draws the same graph. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Caches one value per theme, so renderer maps stay the same objects (the canvas redraws everything when they change). */
export function perTheme<T>(make: (palette: Palette) => T): (theme: ThemeName) => T {
  const cache = new Map<ThemeName, T>();
  return (theme) => {
    let value = cache.get(theme);
    if (!value) {
      value = make(PALETTES[theme]);
      cache.set(theme, value);
    }
    return value;
  };
}
