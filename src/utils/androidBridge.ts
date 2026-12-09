import { useEffect, useState } from 'react';
import type { Track } from '../types/music';

export type AndroidHapticKind = 'tap' | 'confirm' | 'beat' | 'warning';

export interface AndroidAutoMediaItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationSec: number;
}

export interface AndroidAutoPlaylistItem {
  id: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  tracks: AndroidAutoMediaItem[];
}

export interface AndroidAutoCatalogPayload {
  updatedAt: number;
  liked: AndroidAutoMediaItem[];
  recent: AndroidAutoMediaItem[];
  offline: AndroidAutoMediaItem[];
  mixes: AndroidAutoPlaylistItem[];
}

export interface AndroidNowPlayingPayload {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  isLiked: boolean;
}

export type AndroidCommandEventDetail =
  | { type: 'toggle-play' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'toggle-like' }
  | { type: 'seek-by'; deltaSec: number }
  | { type: 'seek-to'; positionSec: number }
  | { type: 'play-media-id'; mediaId: string }
  | { type: 'voice-search'; query: string }
  | { type: 'open-car-mode' }
  | { type: 'back-pressed' };

export interface AxiarAndroidNativeBridge {
  isNativeAndroid?: () => boolean;
  isAndroidAutoConnected?: () => boolean;
  syncNowPlaying?: (jsonPayload: string) => void;
  syncAutoCatalog?: (jsonPayload: string) => void;
  haptic?: (kind: AndroidHapticKind) => void;
  setKeepScreenOn?: (enabled: boolean) => void;
  shareTrack?: (title: string, artist: string, url: string) => void;
  openExternalUrl?: (url: string) => void;
}

declare global {
  interface Window {
    axiarAndroid?: AxiarAndroidNativeBridge;
    __axiarDispatchAndroidCommand?: (rawJsonOrObj: string | AndroidCommandEventDetail) => void;
  }
}

export interface AndroidEnvironmentInfo {
  isAndroidDevice: boolean;
  isNativeAndroidShell: boolean;
  isAndroidAutoConnected: boolean;
  isStandalonePwa: boolean;
  isIOSDevice: boolean;
  supportsWakeLock: boolean;
  supportsVoiceSearch: boolean;
}

export const ANDROID_CLOUD_APP_URL =
  'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

export const WAKE_LOCK_PREF_KEY = 'axiar_car_wakelock_v1';

export function detectAndroidEnvironment(): AndroidEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isAndroidDevice: false,
      isNativeAndroidShell: false,
      isAndroidAutoConnected: false,
      isStandalonePwa: false,
      isIOSDevice: false,
      supportsWakeLock: false,
      supportsVoiceSearch: false,
    };
  }

  const ua = (navigator.userAgent || '').toLowerCase();
  const isAndroidDevice = /android/.test(ua);
  const isIOSDevice = /iphone|ipad|ipod/.test(ua);
  const bridge = window.axiarAndroid;
  let isNativeAndroidShell = false;
  let isAndroidAutoConnected = false;
  try {
    isNativeAndroidShell = Boolean(bridge && (bridge.isNativeAndroid ? bridge.isNativeAndroid() : true));
    isAndroidAutoConnected = Boolean(bridge?.isAndroidAutoConnected?.());
  } catch {
    isNativeAndroidShell = Boolean(bridge);
  }

  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true ||
    isNativeAndroidShell;

  const supportsWakeLock =
    'wakeLock' in navigator || typeof bridge?.setKeepScreenOn === 'function';

  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  const supportsVoiceSearch = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);

  return {
    isAndroidDevice,
    isNativeAndroidShell,
    isAndroidAutoConnected,
    isStandalonePwa,
    isIOSDevice,
    supportsWakeLock,
    supportsVoiceSearch,
  };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeCoverUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  if (trimmed.startsWith('/')) return `${ANDROID_CLOUD_APP_URL}${trimmed}`.slice(0, 500);
  return '';
}

function toAutoMediaItem(track: Track): AndroidAutoMediaItem {
  return {
    id: sanitizeText(track.id, 140),
    title: sanitizeText(track.title, 120) || 'Untitled Track',
    artist: sanitizeText(track.artist, 100) || 'AXIAR Artist',
    album: sanitizeText(track.album || 'AXIAR', 100) || 'AXIAR',
    coverUrl: sanitizeCoverUrl(track.coverUrl),
    durationSec: Math.max(0, Math.round(Number(track.durationSec) || 0)),
  };
}

/**
 * Builds a sanitized, size-capped Android Auto browsable catalog payload
 * for AxiarAutoMediaService (MediaBrowserServiceCompat).
 */
export function buildAndroidAutoCatalogPayload(params: {
  likedTracks: Track[];
  recentTracks: Track[];
  offlineTracks: Track[];
  mixes: Array<{ id: string; title: string; subtitle?: string; coverUrl?: string; tracks: Track[] }>;
}): AndroidAutoCatalogPayload {
  const MAX_LIST_ITEMS = 30;
  const MAX_MIXES = 10;
  const MAX_MIX_TRACKS = 18;

  const dedupe = (list: Track[]) => {
    const seen = new Set<string>();
    const out: AndroidAutoMediaItem[] = [];
    for (const t of list) {
      if (!t || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(toAutoMediaItem(t));
      if (out.length >= MAX_LIST_ITEMS) break;
    }
    return out;
  };

  return {
    updatedAt: Date.now(),
    liked: dedupe(params.likedTracks || []),
    recent: dedupe(params.recentTracks || []),
    offline: dedupe(params.offlineTracks || []),
    mixes: (params.mixes || []).slice(0, MAX_MIXES).map((mix) => ({
      id: sanitizeText(mix.id, 80) || 'mix',
      title: sanitizeText(mix.title, 90) || 'AXIAR Drive Mix',
      subtitle: sanitizeText(mix.subtitle || `${mix.tracks?.length || 0} songs`, 90),
      coverUrl: sanitizeCoverUrl(mix.coverUrl || mix.tracks?.[0]?.coverUrl || ''),
      tracks: (mix.tracks || []).slice(0, MAX_MIX_TRACKS).map(toAutoMediaItem),
    })),
  };
}

export function syncAndroidNowPlaying(payload: AndroidNowPlayingPayload): void {
  if (typeof window === 'undefined' || !window.axiarAndroid?.syncNowPlaying) return;
  try {
    const safePayload: AndroidNowPlayingPayload = {
      id: sanitizeText(payload.id, 140),
      title: sanitizeText(payload.title, 120),
      artist: sanitizeText(payload.artist, 100),
      album: sanitizeText(payload.album || 'AXIAR', 100),
      coverUrl: sanitizeCoverUrl(payload.coverUrl),
      isPlaying: Boolean(payload.isPlaying),
      isBuffering: Boolean(payload.isBuffering),
      positionSec: Math.max(0, Math.round(Number(payload.positionSec) || 0)),
      durationSec: Math.max(0, Math.round(Number(payload.durationSec) || 0)),
      isLiked: Boolean(payload.isLiked),
    };
    window.axiarAndroid.syncNowPlaying(JSON.stringify(safePayload));
  } catch {
    // Ignore bridge serialization/runtime errors
  }
}

export function syncAndroidAutoCatalog(payload: AndroidAutoCatalogPayload): void {
  if (typeof window === 'undefined' || !window.axiarAndroid?.syncAutoCatalog) return;
  try {
    window.axiarAndroid.syncAutoCatalog(JSON.stringify(payload));
  } catch {
    // Ignore bridge serialization/runtime errors
  }
}

/**
 * Computes clamped MediaSession position state so Android lockscreen,
 * Bluetooth car stereos, and Android Auto render an accurate live progress bar.
 */
export function computeSafePositionState(
  durationSec: number,
  positionSec: number,
  playbackRate = 1
): { duration: number; position: number; playbackRate: number } | null {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const safeDuration = Math.max(1, durationSec);
  const safePosition = Number.isFinite(positionSec)
    ? Math.max(0, Math.min(positionSec, safeDuration))
    : 0;
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  return {
    duration: safeDuration,
    position: safePosition,
    playbackRate: safeRate,
  };
}

export function syncMediaSessionPositionState(
  durationSec: number,
  positionSec: number,
  isPlaying: boolean
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;

  const state = computeSafePositionState(durationSec, positionSec, isPlaying ? 1 : 1);
  if (!state) return;

  try {
    navigator.mediaSession.setPositionState(state);
  } catch {
    // Ignore on browsers that reject transient metadata mismatches
  }
}

export type ParsedVoiceCommand =
  | { action: 'play'; query: string }
  | { action: 'next' }
  | { action: 'prev' }
  | { action: 'pause' }
  | { action: 'resume' }
  | { action: 'like' }
  | { action: 'seek-forward'; seconds: number }
  | { action: 'seek-backward'; seconds: number };

/**
 * Parses hands-free driving / Android Auto voice commands in English & Hinglish
 * (e.g. "Play Kesariya", "Chala de Tum Hi Ho", "Next song", "Pause", "Like this track").
 */
export function parseVoicePlayCommand(rawTranscript: string): ParsedVoiceCommand | null {
  const cleaned = sanitizeText(rawTranscript, 160);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  if (/^(pause|stop|ruk|band kar|pause music|stop music)$/.test(lower)) {
    return { action: 'pause' };
  }
  if (/^(resume|continue|play|start|chalu kar|play music)$/.test(lower)) {
    return { action: 'resume' };
  }
  if (/^(next|skip|next song|next track|agla|agla gana|skip song)$/.test(lower)) {
    return { action: 'next' };
  }
  if (/^(previous|prev|back|previous song|last song|pichla|pichla gana)$/.test(lower)) {
    return { action: 'prev' };
  }
  if (/^(like|like this|like song|like this song|favorite|save song|pasand)$/.test(lower)) {
    return { action: 'like' };
  }
  if (/^(forward|skip forward|ahead|aage|fast forward)$/.test(lower)) {
    return { action: 'seek-forward', seconds: 15 };
  }
  if (/^(rewind|back 10|go back|peeche|piche)$/.test(lower)) {
    return { action: 'seek-backward', seconds: 15 };
  }

  // Strip common voice command prefixes like "Hey AXIAR play ...", "Play song ...", "Chala do ..."
  const stripped = cleaned
    .replace(
      /^(?:(?:hey|ok|okay)\s+(?:axiar|google)\s+)?(?:please\s+)?(?:play|search|find|listen to|put on|chala de|chala do|chala|baja de|baja|laga do|lagao)\s+(?:the\s+)?(?:song\s+|track\s+|music\s+)?/i,
      ''
    )
    .replace(/\s+(?:on\s+axiar|in\s+axiar|song|gaana|gana)$/i, '')
    .trim();

  const query = stripped || cleaned;
  return { action: 'play', query };
}

/**
 * Installs global dispatch entrypoint so Android Kotlin (MainActivity / AxiarAutoMediaService)
 * can push steering-wheel, lockscreen, notification, and Android Auto commands into React cleanly.
 */
export function installAndroidCommandDispatcher(): void {
  if (typeof window === 'undefined') return;
  window.__axiarDispatchAndroidCommand = (raw) => {
    try {
      const detail: AndroidCommandEventDetail =
        typeof raw === 'string' ? (JSON.parse(raw) as AndroidCommandEventDetail) : raw;
      if (!detail || typeof detail.type !== 'string') return;
      window.dispatchEvent(new CustomEvent<AndroidCommandEventDetail>('axiar-android-command', { detail }));
    } catch {
      // Ignore malformed native command JSON
    }
  };
}

export function loadCarWakeLockPref(): boolean {
  try {
    const raw = window.localStorage.getItem(WAKE_LOCK_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveCarWakeLockPref(enabled: boolean): void {
  try {
    window.localStorage.setItem(WAKE_LOCK_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage quota errors
  }
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

/**
 * Keeps the Android screen awake while Car Mode is open using the Screen Wake Lock API
 * plus native Android FLAG_KEEP_SCREEN_ON when inside the AXIAR APK.
 */
export function useScreenWakeLock(enabled: boolean): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const applyNativeFlag = (on: boolean) => {
      try {
        window.axiarAndroid?.setKeepScreenOn?.(on);
      } catch {
        // Ignore
      }
    };

    const requestLock = async () => {
      if (!enabled || cancelled) return;
      applyNativeFlag(true);
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock?.request) {
        try {
          sentinel = await nav.wakeLock.request('screen');
          if (!cancelled) setActive(true);
        } catch {
          // Some browsers require visible focus; native flag may still be active
          if (!cancelled) setActive(Boolean(window.axiarAndroid?.setKeepScreenOn));
        }
      } else if (window.axiarAndroid?.setKeepScreenOn) {
        setActive(true);
      }
    };

    const releaseLock = async () => {
      applyNativeFlag(false);
      if (sentinel && !sentinel.released) {
        try {
          await sentinel.release();
        } catch {
          // Ignore
        }
      }
      sentinel = null;
      if (!cancelled) setActive(false);
    };

    if (enabled) {
      void requestLock();
    } else {
      void releaseLock();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabled) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseLock();
    };
  }, [enabled]);

  return active;
}
