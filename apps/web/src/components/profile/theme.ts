import type { Theme } from "@/lib/types";

export interface ResolvedTheme {
  bg: string;
  fg: string;
  card: string;
  muted: string;
  border: string;
  primary: string;
  primaryFg: string;
  radius: string;
  fontFamily: string;
  dark: boolean;
}

const PRESETS: Record<string, Omit<ResolvedTheme, "radius" | "fontFamily" | "primaryFg">> = {
  minimal: { bg: "#ffffff", fg: "#111114", card: "#f5f5f6", muted: "#6b6b76", border: "#e7e7ea", primary: "#111114", dark: false },
  midnight: { bg: "#0b0b12", fg: "#f4f4f6", card: "#16161f", muted: "#a1a1b0", border: "#262633", primary: "#6366f1", dark: true },
  sand: { bg: "#f6f1ea", fg: "#2b2118", card: "#fffaf3", muted: "#7c6a58", border: "#e8dccd", primary: "#b45309", dark: false },
  ocean: { bg: "#eef6fb", fg: "#0b2537", card: "#ffffff", muted: "#4f6b80", border: "#d5e6f1", primary: "#0369a1", dark: false },
  forest: { bg: "#eef5ef", fg: "#10261a", card: "#ffffff", muted: "#4b6656", border: "#d4e6d8", primary: "#15803d", dark: false },
  brand: { bg: "#ffffff", fg: "#111114", card: "#f6f7f8", muted: "#62626d", border: "#e7e7ea", primary: "#111827", dark: false },
};

export const THEME_PRESETS = Object.keys(PRESETS);
export const PRESET_SWATCH: Record<string, { bg: string; primary: string }> = Object.fromEntries(
  Object.entries(PRESETS).map(([k, v]) => [k, { bg: v.bg, primary: v.primary }]),
);

const FONTS: Record<string, string> = {
  inter: "var(--font-inter), var(--font-cairo), system-ui, sans-serif",
  cairo: "var(--font-cairo), var(--font-inter), system-ui, sans-serif",
  tajawal: "var(--font-cairo), system-ui, sans-serif",
  "ibm-plex": "var(--font-inter), var(--font-cairo), system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', var(--font-cairo), serif",
};

/** Pick black or white text for a background color (WCAG relative luminance). */
function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.45 ? "#111114" : "#ffffff";
}

export function resolveTheme(theme: Theme | null | undefined, orgBrand?: string | null, locale: "en" | "ar" = "en"): ResolvedTheme {
  const preset = PRESETS[theme?.preset ?? ""] ?? (orgBrand ? PRESETS.brand : PRESETS.minimal);
  let primary = theme?.primary ?? preset.primary;
  if ((theme?.preset === "brand" || !theme?.preset) && orgBrand && !theme?.primary) primary = orgBrand;
  const radius = theme?.buttonStyle === "pill" ? "9999px" : theme?.buttonStyle === "square" ? "6px" : "14px";
  const font = theme?.font ?? (locale === "ar" ? "cairo" : "inter");
  return {
    ...preset,
    bg: theme?.background ?? preset.bg,
    primary,
    primaryFg: readableOn(primary),
    radius,
    fontFamily: FONTS[font] ?? FONTS.inter,
  };
}
