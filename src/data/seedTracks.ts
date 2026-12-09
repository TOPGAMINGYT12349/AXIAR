import type { Track } from '../types/music';

function makeMinimalSleeve(bg1: string, bg2: string, accent: string, ring: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="200" r="132" fill="none" stroke="${ring}" stroke-width="2" opacity="0.35"/><circle cx="200" cy="200" r="88" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.72"/><circle cx="200" cy="200" r="24" fill="${accent}" opacity="0.9"/><circle cx="200" cy="200" r="7" fill="${bg1}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Clean vector-only cover sleeves for Host Upload Studio (zero AI-generated photography).
 */
export const COVER_PRESETS = [
  {
    id: 'obsidian-gold',
    label: 'Obsidian Gold',
    url: makeMinimalSleeve('#090b10', '#161b26', '#d8b35e', '#94a3b8'),
  },
  {
    id: 'cobalt-wave',
    label: 'Cobalt Wave',
    url: makeMinimalSleeve('#061124', '#102a52', '#38bdf8', '#93c5fd'),
  },
  {
    id: 'crimson-vinyl',
    label: 'Crimson Vinyl',
    url: makeMinimalSleeve('#14050a', '#350a18', '#f43f5e', '#fda4af'),
  },
  {
    id: 'emerald-pulse',
    label: 'Emerald Pulse',
    url: makeMinimalSleeve('#03120c', '#0b2d1f', '#10b981', '#6ee7b7'),
  },
  {
    id: 'violet-dusk',
    label: 'Violet Dusk',
    url: makeMinimalSleeve('#0d061a', '#241142', '#a855f7', '#d8b4fe'),
  },
  {
    id: 'mono-studio',
    label: 'Mono Studio',
    url: makeMinimalSleeve('#09090b', '#27272a', '#f4f4f5', '#a1a1aa'),
  },
] as const;

/**
 * Built-in demo songs intentionally removed per user request —
 * AXIAR streams real host releases, Spotify synced libraries, and global catalog tracks.
 */
export const SEED_TRACKS: Track[] = [];
