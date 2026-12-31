export interface PremiumTheme {
  id: string;
  name: string;
  description: string;
  background: string;
  surface: string;
  accent: string;
  text: string;
  muted: string;
  border: string;
  dark: boolean;
}

export const premiumThemes: PremiumTheme[] = [
  {
    id: "signature-emerald",
    name: "Signature Emerald",
    description: "Premium midnight emerald",
    background: "#080F1C",
    surface: "#172333",
    accent: "#059669",
    text: "#F8FAFC",
    muted: "#A0AEC0",
    border: "#29394B",
    dark: true
  },
  {
    id: "royal-blue",
    name: "Royal Blue",
    description: "Modern enterprise blue",
    background: "#0B1428",
    surface: "#172744",
    accent: "#3B82F6",
    text: "#F8FAFC",
    muted: "#A5B4CF",
    border: "#30466B",
    dark: true
  },
  {
    id: "luxury-gold",
    name: "Luxury Gold",
    description: "Elegant black and gold",
    background: "#17130F",
    surface: "#2B241B",
    accent: "#D4AF37",
    text: "#FFF8E7",
    muted: "#C4B69C",
    border: "#493C28",
    dark: true
  },
  {
    id: "midnight-purple",
    name: "Midnight Purple",
    description: "Luxury violet atmosphere",
    background: "#130D24",
    surface: "#241B3D",
    accent: "#A855F7",
    text: "#F8F5FF",
    muted: "#B9A9D3",
    border: "#44345F",
    dark: true
  },
  {
    id: "pearl-white",
    name: "Pearl White",
    description: "Clean professional light",
    background: "#F1F5F9",
    surface: "#FFFFFF",
    accent: "#059669",
    text: "#0F172A",
    muted: "#566579",
    border: "#DCE5ED",
    dark: false
  },
  {
    id: "ocean-breeze",
    name: "Ocean Breeze",
    description: "Deep ocean cyan",
    background: "#08252D",
    surface: "#123A46",
    accent: "#22D3EE",
    text: "#ECFEFF",
    muted: "#9DC7D0",
    border: "#28515D",
    dark: true
  },
  {
    id: "rose-premium",
    name: "Rose Premium",
    description: "Elegant rose accents",
    background: "#29131F",
    surface: "#402333",
    accent: "#F472B6",
    text: "#FFF1F7",
    muted: "#D1A8BF",
    border: "#634154",
    dark: true
  },
  {
    id: "graphite-black",
    name: "Graphite Black",
    description: "Minimal monochrome luxury",
    background: "#09090B",
    surface: "#202024",
    accent: "#A1A1AA",
    text: "#FAFAFA",
    muted: "#A1A1AA",
    border: "#38383F",
    dark: true
  },
  {
    id: "sunset-orange",
    name: "Sunset Orange",
    description: "Warm energetic business",
    background: "#21140F",
    surface: "#38251C",
    accent: "#F97316",
    text: "#FFF7ED",
    muted: "#D4B29E",
    border: "#60402C",
    dark: true
  },
  {
    id: "arctic-silver",
    name: "Arctic Silver",
    description: "Modern silver workspace",
    background: "#E2E8F0",
    surface: "#FFFFFF",
    accent: "#475569",
    text: "#0F172A",
    muted: "#566579",
    border: "#CBD5E1",
    dark: false
  }
];

export const DEFAULT_THEME = "signature-emerald";
export const THEME_KEY = "smart-dukaan-premium-theme";

export function getSavedTheme(): PremiumTheme {
  let saved = DEFAULT_THEME;

  try {
    saved = localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
  } catch {
    // Storage may be unavailable.
  }

  return premiumThemes.find(t => t.id === saved)
    || premiumThemes[0]!;
}

function readableAccent(hex: string): string {
  const rgb = hex.slice(1).match(/.{2}/g);

  if (!rgb) return "#FFFFFF";

  const values = rgb.map(v => {
    const c = parseInt(v, 16) / 255;
    return c <= 0.04045
      ? c / 12.92
      : Math.pow((c + 0.055) / 1.055, 2.4);
  });

  const luminance =
    values[0]! * 0.2126 +
    values[1]! * 0.7152 +
    values[2]! * 0.0722;

  return luminance > 0.179 ? "#080F1C" : "#FFFFFF";
}

export function applyPremiumTheme(
  id: string,
  persist = true
): PremiumTheme {
  const theme = premiumThemes.find(t => t.id === id)
    || premiumThemes[0]!;

  const root = document.documentElement;

  root.dataset.sdPremiumTheme = theme.id;
  root.dataset.sdPremiumMode = theme.dark ? "dark" : "light";

  const tokens = {
    "--sdp-bg": theme.background,
    "--sdp-surface": theme.surface,
    "--sdp-accent": theme.accent,
    "--sdp-on-accent": readableAccent(theme.accent),
    "--sdp-accent-ink": readableAccent(theme.surface),
    "--sdp-positive-text": theme.dark ? "#86EFAC" : "#166534",
    "--sdp-negative-text": theme.dark ? "#FCA5A5" : "#B91C1C",
    "--sdp-warning-text": theme.dark ? "#FCD34D" : "#92400E",
    "--sdp-text": theme.text,
    "--sdp-muted": theme.muted,
    "--sdp-border": theme.border,
    "--sdp-soft": theme.accent + "18",
    "--sdp-glow": theme.accent + "28",
    "--sdp-shadow": theme.dark
      ? "0 8px 30px rgba(0,0,0,.22)"
      : "0 4px 18px rgba(15,23,42,.06)",
    "--sde-primary": theme.accent,
    "--sde-primary-soft": theme.accent + "18",
    "--sde-canvas": theme.background,
    "--sde-surface": theme.surface,
    "--sde-text": theme.text,
    "--sde-muted": theme.muted,
    "--sde-border": theme.border
  };

  Object.entries(tokens).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme.id);
    } catch {
      // Keep the current session theme.
    }
  }

  return theme;
}
