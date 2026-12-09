import type { FpsTarget, QualityTier } from '../types/music';

export const QUALITY_STORAGE_KEY = 'axiar_quality_tier_v1';

export interface QualityProfile {
  id: QualityTier;
  name: string;
  bitrateLabel: string;
  bitrateKbps: number;
  fpsCap: number;
  recommendedFps: FpsTarget;
  blurEnabled: boolean;
  ambientFx: boolean;
  beatReactive: boolean;
  dspHeadroomBoost: number; // dB multiplier / gain hint
  summary: string;
  badge: string;
}

export const QUALITY_PROFILES: QualityProfile[] = [
  {
    id: 'low',
    name: 'Low',
    bitrateLabel: '128 kbps',
    bitrateKbps: 128,
    fpsCap: 24,
    recommendedFps: 60,
    blurEnabled: false,
    ambientFx: false,
    beatReactive: false,
    dspHeadroomBoost: 0.96,
    badge: '128 KBPS · ULTRA SMOOTH',
    summary: '128 kbps audio · Disables heavy glass blur & background FX for zero-lag speed on any PC or battery.',
  },
  {
    id: 'medium',
    name: 'Medium',
    bitrateLabel: '192 kbps',
    bitrateKbps: 192,
    fpsCap: 45,
    recommendedFps: 60,
    blurEnabled: true,
    ambientFx: false,
    beatReactive: true,
    dspHeadroomBoost: 1.0,
    badge: '192 KBPS · BALANCED',
    summary: '192 kbps audio · Light glass blur, smooth 60 FPS transitions, and balanced CPU/GPU usage.',
  },
  {
    id: 'high',
    name: 'High',
    bitrateLabel: '320 kbps',
    bitrateKbps: 320,
    fpsCap: 60,
    recommendedFps: 60,
    blurEnabled: true,
    ambientFx: true,
    beatReactive: true,
    dspHeadroomBoost: 1.04,
    badge: '320 KBPS · STUDIO HD',
    summary: '320 kbps HD audio · Full glassmorphism, theme atmosphere, beat glow, and crisp 60 FPS visuals.',
  },
  {
    id: 'peak',
    name: 'Peak',
    bitrateLabel: 'Lossless Hi-Res',
    bitrateKbps: 1411,
    fpsCap: 120,
    recommendedFps: 120,
    blurEnabled: true,
    ambientFx: true,
    beatReactive: true,
    dspHeadroomBoost: 1.12,
    badge: 'HI-RES · MAX SOUND & FX',
    summary: 'Highest Hi-Res sound headroom + Dolby/3D/8D punch, 120 FPS ProMotion visualizer, full beat pulse & haptics.',
  },
];

export function normalizeQualityTier(raw: string | null | undefined): QualityTier {
  if (raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'peak') {
    return raw;
  }
  return 'high';
}

export function getQualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES.find((p) => p.id === tier) ?? QUALITY_PROFILES[2];
}

export function loadQualityTier(): QualityTier {
  try {
    return normalizeQualityTier(window.localStorage.getItem(QUALITY_STORAGE_KEY));
  } catch {
    return 'high';
  }
}

export function saveQualityTier(tier: QualityTier): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, tier);
  } catch {
    // Ignore storage quota errors
  }
}
