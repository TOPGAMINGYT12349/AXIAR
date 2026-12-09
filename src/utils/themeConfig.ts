import type { ThemeId } from '../types/music';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  isMarvel?: boolean;
  isDc?: boolean;
  isCinema?: boolean;
  isStranger?: boolean;
  badgeLabel?: string;
  fontLabel: string;
  logoFxLabel: string;
  previewBg: string;
  previewSurface: string;
  previewAccent: string;
  previewSecondary?: string;
  previewBorder: string;
  previewText: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'liquid-glass',
    name: 'Liquid Glass',
    tagline: 'Translucent obsidian-indigo glass panels, backdrop blur & specular reflections.',
    isDark: true,
    badgeLabel: 'DEFAULT',
    fontLabel: 'Syne · Plus Jakarta',
    logoFxLabel: 'Liquid Specular Ring',
    previewBg: '#090D16',
    previewSurface: 'rgba(255, 255, 255, 0.12)',
    previewAccent: '#38BDF8',
    previewBorder: 'rgba(255, 255, 255, 0.22)',
    previewText: '#F8FAFC',
  },
  {
    id: 'clear-glass',
    name: 'Clear Glass',
    tagline: 'Ultra-transparent crystal panes, refractive edge sheen & airy frost blur.',
    isDark: true,
    badgeLabel: 'CRYSTAL',
    fontLabel: 'Manrope · DM Sans',
    logoFxLabel: 'Crystal Prism Sheen',
    previewBg: '#0a1626',
    previewSurface: 'rgba(255, 255, 255, 0.09)',
    previewAccent: '#7DD3FC',
    previewSecondary: '#E0F2FE',
    previewBorder: 'rgba(255, 255, 255, 0.34)',
    previewText: '#FFFFFF',
  },
  {
    id: 'nothing-ui',
    name: 'Nothing UI',
    tagline: 'Stark monochrome black-and-white with dot-matrix typography details.',
    isDark: true,
    fontLabel: 'DotGothic16 · Space',
    logoFxLabel: 'Dot-Matrix Red Pulse',
    previewBg: '#000000',
    previewSurface: '#0D0D0D',
    previewAccent: '#D71921',
    previewBorder: '#2A2A2A',
    previewText: '#FFFFFF',
  },
  {
    id: 'amoled-dark',
    name: 'AMOLED Dark',
    tagline: 'Pure true-black canvas, deep obsidian surfaces, brushed gold accents.',
    isDark: true,
    fontLabel: 'Outfit · Plus Jakarta',
    logoFxLabel: 'Signature Gold Emblem',
    previewBg: '#000000',
    previewSurface: '#0E1014',
    previewAccent: '#D8B35E',
    previewBorder: '#1E222B',
    previewText: '#F4F5F7',
  },
  {
    id: 'modern-light',
    name: 'Modern Light',
    tagline: 'Crisp white surfaces, soft elevation shadows, minimalist clarity.',
    isDark: false,
    fontLabel: 'Bricolage · Jakarta',
    logoFxLabel: 'Studio Obsidian Frame',
    previewBg: '#F6F7F9',
    previewSurface: '#FFFFFF',
    previewAccent: '#0F172A',
    previewBorder: '#E2E8F0',
    previewText: '#0F172A',
  },
];

export const MARVEL_THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'thor-odinforce',
    name: 'Thor · Stormbreaker',
    tagline: 'Asgardian thunder-midnight, crackling Bifrost lightning & Odinforce sovereign gold.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'ODINFORCE',
    fontLabel: 'Cinzel Decorative · Barlow',
    logoFxLabel: 'Stormbreaker Axe + Lightning',
    previewBg: '#040916',
    previewSurface: '#0c1a36',
    previewAccent: '#38BDF8',
    previewSecondary: '#FACC15',
    previewBorder: 'rgba(56, 189, 248, 0.5)',
    previewText: '#F0F9FF',
  },
  {
    id: 'marvel-studios',
    name: 'Marvel Studios',
    tagline: 'Iconic Marvel crimson theater, Infinity gold gleam & bold heroic typography.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'MCU',
    fontLabel: 'Oswald · Plus Jakarta',
    logoFxLabel: 'Crimson Studio Frame + Spark',
    previewBg: '#120306',
    previewSurface: '#28090F',
    previewAccent: '#E23636',
    previewSecondary: '#FBBF24',
    previewBorder: 'rgba(226, 54, 54, 0.5)',
    previewText: '#FFF5F5',
  },
  {
    id: 'marvel-ironman',
    name: 'Iron Man',
    tagline: 'Crimson-gold Stark armor, glowing cyan Arc Reactor & futuristic HUD.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'MK-LXXXV',
    fontLabel: 'Orbitron · Rajdhani',
    logoFxLabel: 'Arc Reactor Cyan Core',
    previewBg: '#120407',
    previewSurface: '#2A0B10',
    previewAccent: '#F59E0B',
    previewSecondary: '#38BDF8',
    previewBorder: 'rgba(56, 189, 248, 0.45)',
    previewText: '#FEF7E5',
  },
  {
    id: 'marvel-captain',
    name: 'Captain America',
    tagline: 'Vibranium shield rings, tactical midnight navy, crimson & brushed silver.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'AVENGER-01',
    fontLabel: 'Oswald · Barlow',
    logoFxLabel: 'Vibranium Shield Rim',
    previewBg: '#060D1E',
    previewSurface: '#102042',
    previewAccent: '#E11D48',
    previewSecondary: '#E2E8F0',
    previewBorder: 'rgba(147, 197, 253, 0.42)',
    previewText: '#F8FAFC',
  },
  {
    id: 'marvel-strange',
    name: 'Doctor Strange',
    tagline: 'Sanctum Sanctorum twilight, rotating Eldritch Sling Ring & astral gold.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'SANCTUM',
    fontLabel: 'Cinzel · Plus Jakarta',
    logoFxLabel: 'Eldritch Mandala Ring',
    previewBg: '#0D0617',
    previewSurface: '#1E1133',
    previewAccent: '#F59E0B',
    previewSecondary: '#A855F7',
    previewBorder: 'rgba(245, 158, 11, 0.45)',
    previewText: '#FEF3C7',
  },
  {
    id: 'marvel-doom',
    name: 'Doctor Doom',
    tagline: 'Latverian emerald fire, forged metallic silver & dark cinematic energy.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'LATVERIA',
    fontLabel: 'Cinzel · Barlow',
    logoFxLabel: 'Latverian Emerald Mask',
    previewBg: '#030A06',
    previewSurface: '#0D1E15',
    previewAccent: '#10B981',
    previewSecondary: '#CBD5E1',
    previewBorder: 'rgba(16, 185, 129, 0.45)',
    previewText: '#ECFDF5',
  },
  {
    id: 'marvel-spiderman',
    name: 'Spider-Man',
    tagline: 'Midnight crimson & cobalt suit energy with subtle geometric web lines.',
    isDark: true,
    isMarvel: true,
    badgeLabel: 'EARTH-616',
    fontLabel: 'Bricolage · Jakarta',
    logoFxLabel: 'Crimson Spider Web',
    previewBg: '#060A18',
    previewSurface: '#111A3A',
    previewAccent: '#EF4444',
    previewSecondary: '#3B82F6',
    previewBorder: 'rgba(239, 68, 68, 0.45)',
    previewText: '#F8FAFC',
  },
];

export const DC_THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'batman',
    name: 'Batman · Dark Knight',
    tagline: 'Gotham noir obsidian, Bat-Signal amber gold & subtle cowl silhouette.',
    isDark: true,
    isDc: true,
    badgeLabel: 'GOTHAM',
    fontLabel: 'Chakra Petch · Rajdhani',
    logoFxLabel: 'Batman Cowl Mask & Wings',
    previewBg: '#06070B',
    previewSurface: '#12151E',
    previewAccent: '#F5B700',
    previewSecondary: '#94A3B8',
    previewBorder: 'rgba(245, 183, 0, 0.42)',
    previewText: '#F8FAFC',
  },
  {
    id: 'dc-universe',
    name: 'DC · Justice League',
    tagline: 'Hall of Justice cosmic navy, Kryptonian cobalt blue & Lasso of Truth gold.',
    isDark: true,
    isDc: true,
    badgeLabel: 'DC · JUSTICE',
    fontLabel: 'Bebas Neue · Barlow',
    logoFxLabel: 'DC Justice Crest Ring',
    previewBg: '#040B19',
    previewSurface: '#0D1D3B',
    previewAccent: '#38BDF8',
    previewSecondary: '#EAB308',
    previewBorder: 'rgba(56, 189, 248, 0.48)',
    previewText: '#F0F9FF',
  },
];

export const CINEMA_THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'wednesday',
    name: 'Wednesday · Nevermore',
    tagline: 'Nevermore gothic obsidian, stained-glass violet & moonlight raven silhouette.',
    isDark: true,
    isCinema: true,
    badgeLabel: 'NEVERMORE',
    fontLabel: 'Cormorant · DM Sans',
    logoFxLabel: 'Gothic Arch + Raven Wing',
    previewBg: '#07050C',
    previewSurface: '#141021',
    previewAccent: '#A855F7',
    previewSecondary: '#E2E8F0',
    previewBorder: 'rgba(168, 85, 247, 0.45)',
    previewText: '#F5F3FF',
  },
  {
    id: 'king-srk',
    name: 'KING · SRK Edition',
    tagline: 'Royal Bollywood noir velvet, molten crown gold & crimson premiere spotlight.',
    isDark: true,
    isCinema: true,
    badgeLabel: 'THE KING',
    fontLabel: 'Playfair Display · Jakarta',
    logoFxLabel: 'Royal Golden Crown + Glint',
    previewBg: '#0B0605',
    previewSurface: '#1E110C',
    previewAccent: '#EAB308',
    previewSecondary: '#DC2626',
    previewBorder: 'rgba(234, 179, 8, 0.5)',
    previewText: '#FEF9E7',
  },
  {
    id: 'dune',
    name: 'Dune · Arrakis Spice',
    tagline: 'Sweeping Arrakis night umber, burnt desert amber & Fremen Spice-blue glow.',
    isDark: true,
    isCinema: true,
    badgeLabel: 'ARRAKIS',
    fontLabel: 'Syncopate · Manrope',
    logoFxLabel: 'Twin-Moon Eclipse + Spice',
    previewBg: '#0D0805',
    previewSurface: '#1F140C',
    previewAccent: '#D97706',
    previewSecondary: '#38BDF8',
    previewBorder: 'rgba(217, 119, 6, 0.48)',
    previewText: '#FAF0E6',
  },
];

export const STRANGER_THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'stranger-hawkins',
    name: 'Hawkins 1983',
    tagline: 'Right-Side Up 80s synthwave twilight, neon crimson glow & arcade horizon grid.',
    isDark: true,
    isStranger: true,
    badgeLabel: 'HAWKINS · 83',
    fontLabel: 'Playfair · DM Sans',
    logoFxLabel: '80s Neon Crimson Glow',
    previewBg: '#0D0514',
    previewSurface: '#1E0E2C',
    previewAccent: '#F43F5E',
    previewSecondary: '#38BDF8',
    previewBorder: 'rgba(244, 63, 94, 0.48)',
    previewText: '#FFF1F2',
  },
  {
    id: 'stranger-upsidedown',
    name: 'The Upside Down',
    tagline: 'Abyssal ash-blue shadow dimension, crimson rift pulse & drifting spores.',
    isDark: true,
    isStranger: true,
    badgeLabel: 'DIMENSION X',
    fontLabel: 'Playfair · Space Grotesk',
    logoFxLabel: 'Upside Down Rift Crack',
    previewBg: '#04080F',
    previewSurface: '#0B1422',
    previewAccent: '#DC2626',
    previewSecondary: '#64748B',
    previewBorder: 'rgba(220, 38, 38, 0.44)',
    previewText: '#E2E8F0',
  },
];

export const ALL_THEME_OPTIONS: ThemeOption[] = [
  ...THEME_OPTIONS,
  ...MARVEL_THEME_OPTIONS,
  ...DC_THEME_OPTIONS,
  ...CINEMA_THEME_OPTIONS,
  ...STRANGER_THEME_OPTIONS,
];

export const DEFAULT_THEME: ThemeId = 'liquid-glass';

const VALID_THEME_IDS = new Set<ThemeId>(ALL_THEME_OPTIONS.map((t) => t.id));

export function normalizeThemeId(value: string | null | undefined): ThemeId {
  if (value && VALID_THEME_IDS.has(value as ThemeId)) {
    return value as ThemeId;
  }
  return DEFAULT_THEME;
}

export function isDarkTheme(theme: ThemeId): boolean {
  return theme !== 'modern-light';
}

export function isMarvelTheme(theme: ThemeId): boolean {
  return (
    theme === 'thor-odinforce' ||
    theme === 'marvel-studios' ||
    theme === 'marvel-ironman' ||
    theme === 'marvel-captain' ||
    theme === 'marvel-strange' ||
    theme === 'marvel-doom' ||
    theme === 'marvel-spiderman'
  );
}

export function isDcTheme(theme: ThemeId): boolean {
  return theme === 'batman' || theme === 'dc-universe';
}

export function isCinemaTheme(theme: ThemeId): boolean {
  return theme === 'wednesday' || theme === 'king-srk' || theme === 'dune';
}

export function isStrangerTheme(theme: ThemeId): boolean {
  return theme === 'stranger-hawkins' || theme === 'stranger-upsidedown';
}

export function getThemeMeta(theme: ThemeId): ThemeOption {
  return (
    ALL_THEME_OPTIONS.find((t) => t.id === theme) ??
    THEME_OPTIONS.find((t) => t.id === DEFAULT_THEME) ??
    THEME_OPTIONS[0]
  );
}
