export type FontPackId =
  | 'theme-auto'
  | 'syne-studio'
  | 'cinzel-royal'
  | 'chakra-gotham'
  | 'bebas-cinema'
  | 'cormorant-gothic'
  | 'syncopate-arrakis'
  | 'outfit-clean';

export type BackdropIntensity = 'subtle' | 'balanced' | 'vivid';
export type GlassIntensity = 'crisp' | 'frosted' | 'ultra';

export interface ThemeCustomization {
  fontPack: FontPackId;
  accentOverride: string; // '' = theme default, or hex #RRGGBB
  logoFxEnabled: boolean;
  characterBackdropEnabled: boolean;
  backdropIntensity: BackdropIntensity;
  glassIntensity: GlassIntensity;
}

export interface FontPackOption {
  id: FontPackId;
  label: string;
  sample: string;
  displayFont: string;
  bodyFont: string;
  tracking: string;
}

export const FONT_PACK_OPTIONS: FontPackOption[] = [
  {
    id: 'theme-auto',
    label: 'Auto per Theme',
    sample: 'Unique typography automatically matched to every theme',
    displayFont: '',
    bodyFont: '',
    tracking: '',
  },
  {
    id: 'syne-studio',
    label: 'Syne Luxury',
    sample: 'Modern studio geometric editorial',
    displayFont: "'Syne', system-ui, sans-serif",
    bodyFont: "'Plus Jakarta Sans', system-ui, sans-serif",
    tracking: '-0.025em',
  },
  {
    id: 'cinzel-royal',
    label: 'Asgard & Royal Serif',
    sample: 'Regal sculpted epic titles',
    displayFont: "'Cinzel', Georgia, serif",
    bodyFont: "'Barlow', system-ui, sans-serif",
    tracking: '0.03em',
  },
  {
    id: 'chakra-gotham',
    label: 'Gotham Tactical',
    sample: 'Sharp angular nocturnal HUD',
    displayFont: "'Chakra Petch', system-ui, sans-serif",
    bodyFont: "'Rajdhani', system-ui, sans-serif",
    tracking: '0.02em',
  },
  {
    id: 'bebas-cinema',
    label: 'IMAX Blockbuster',
    sample: 'Tall bold theatrical poster display',
    displayFont: "'Bebas Neue', 'Oswald', sans-serif",
    bodyFont: "'Barlow', system-ui, sans-serif",
    tracking: '0.04em',
  },
  {
    id: 'cormorant-gothic',
    label: 'Nevermore Gothic',
    sample: 'Refined dark literary serif',
    displayFont: "'Cormorant Garamond', Georgia, serif",
    bodyFont: "'DM Sans', system-ui, sans-serif",
    tracking: '0.01em',
  },
  {
    id: 'syncopate-arrakis',
    label: 'Arrakis Sci-Fi',
    sample: 'Wide futuristic cinema spacing',
    displayFont: "'Syncopate', 'Orbitron', sans-serif",
    bodyFont: "'Manrope', system-ui, sans-serif",
    tracking: '0.05em',
  },
  {
    id: 'outfit-clean',
    label: 'Pure Minimal',
    sample: 'Clean high-clarity modern sans',
    displayFont: "'Outfit', system-ui, sans-serif",
    bodyFont: "'DM Sans', system-ui, sans-serif",
    tracking: '-0.02em',
  },
];

export const ACCENT_SWATCHES = [
  { label: 'Theme Default', hex: '' },
  { label: 'Bat Gold', hex: '#F5B700' },
  { label: 'Bifrost Cyan', hex: '#38BDF8' },
  { label: 'Marvel Red', hex: '#E23636' },
  { label: 'Nevermore Violet', hex: '#A855F7' },
  { label: 'Spice Amber', hex: '#D97706' },
  { label: 'Doom Emerald', hex: '#10B981' },
  { label: 'King Gold', hex: '#EAB308' },
] as const;

export const DEFAULT_THEME_CUSTOMIZATION: ThemeCustomization = {
  fontPack: 'theme-auto',
  accentOverride: '',
  logoFxEnabled: true,
  characterBackdropEnabled: true,
  backdropIntensity: 'subtle',
  glassIntensity: 'frosted',
};

const STORAGE_KEY = 'axiar_theme_customization_v1';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeThemeCustomization(raw: unknown): ThemeCustomization {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_THEME_CUSTOMIZATION };
  const rec = raw as Partial<ThemeCustomization>;
  const validFonts = new Set<FontPackId>(FONT_PACK_OPTIONS.map((f) => f.id));
  const fontPack: FontPackId =
    typeof rec.fontPack === 'string' && validFonts.has(rec.fontPack as FontPackId)
      ? (rec.fontPack as FontPackId)
      : 'theme-auto';
  const accentOverride =
    typeof rec.accentOverride === 'string' && HEX_COLOR_RE.test(rec.accentOverride.trim())
      ? rec.accentOverride.trim()
      : '';
  const backdropIntensity: BackdropIntensity =
    rec.backdropIntensity === 'balanced' || rec.backdropIntensity === 'vivid'
      ? rec.backdropIntensity
      : 'subtle';
  const glassIntensity: GlassIntensity =
    rec.glassIntensity === 'crisp' || rec.glassIntensity === 'ultra'
      ? rec.glassIntensity
      : 'frosted';

  return {
    fontPack,
    accentOverride,
    logoFxEnabled: rec.logoFxEnabled !== false,
    characterBackdropEnabled: rec.characterBackdropEnabled !== false,
    backdropIntensity,
    glassIntensity,
  };
}

export function loadThemeCustomization(): ThemeCustomization {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_THEME_CUSTOMIZATION };
    return sanitizeThemeCustomization(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_THEME_CUSTOMIZATION };
  }
}

export function saveThemeCustomization(next: ThemeCustomization): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeThemeCustomization(next)));
  } catch {
    // Ignore storage quota issues
  }
}

export function hexToRgbTuple(hex: string): string | null {
  if (!HEX_COLOR_RE.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

export function computeContrastText(hex: string): string {
  if (!HEX_COLOR_RE.test(hex)) return '#060709';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.56 ? '#07090e' : '#ffffff';
}

/**
 * Applies live CSS variable overrides & data attributes onto document.documentElement
 * with zero React layout thrash.
 */
export function applyThemeCustomizationToDom(custom: ThemeCustomization): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.logoFx = custom.logoFxEnabled ? 'on' : 'off';
  root.dataset.characterBackdrop = custom.characterBackdropEnabled ? custom.backdropIntensity : 'off';
  root.dataset.glassIntensity = custom.glassIntensity;

  const pack = FONT_PACK_OPTIONS.find((f) => f.id === custom.fontPack);
  if (pack && pack.id !== 'theme-auto' && pack.displayFont) {
    root.style.setProperty('--font-display', pack.displayFont);
    root.style.setProperty('--font-sans', pack.bodyFont);
    root.style.setProperty('--heading-tracking', pack.tracking);
  } else {
    root.style.removeProperty('--font-display');
    root.style.removeProperty('--font-sans');
    root.style.removeProperty('--heading-tracking');
  }

  if (custom.accentOverride && HEX_COLOR_RE.test(custom.accentOverride)) {
    const rgb = hexToRgbTuple(custom.accentOverride);
    root.style.setProperty('--accent', custom.accentOverride);
    root.style.setProperty('--accent-hover', custom.accentOverride);
    root.style.setProperty('--accent-contrast', computeContrastText(custom.accentOverride));
    if (rgb) {
      root.style.setProperty('--accent-soft', `rgba(${rgb}, 0.2)`);
      root.style.setProperty('--visualizer-rgb', rgb);
    }
  } else {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-hover');
    root.style.removeProperty('--accent-contrast');
    root.style.removeProperty('--accent-soft');
    root.style.removeProperty('--visualizer-rgb');
  }
}
