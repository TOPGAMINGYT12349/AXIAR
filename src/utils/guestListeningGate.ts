import type { Track } from '../types/music';

/**
 * Unauthenticated guests can preview AXIAR for 5 minutes (300 seconds) total.
 * Once signed in with Google, listening is 100% unlimited forever!
 */
export const GUEST_LISTEN_LIMIT_SEC = 300;
const GUEST_USAGE_KEY = 'axiar_guest_listen_sec_v1';
const RESUME_STATE_KEY = 'axiar_playback_resume_v1';

export interface GuestListenState {
  usedSec: number;
  remainingSec: number;
  limitReached: boolean;
  isUnlimited: boolean;
}

export interface PlaybackResumeSnapshot {
  track: Track;
  currentTimeSec: number;
  wasPlaying: boolean;
  savedAtMs: number;
}

export function readGuestListenSeconds(): number {
  try {
    const raw = localStorage.getItem(GUEST_USAGE_KEY);
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? Math.min(GUEST_LISTEN_LIMIT_SEC * 2, val) : 0;
  } catch {
    return 0;
  }
}

export function writeGuestListenSeconds(sec: number): void {
  try {
    localStorage.setItem(GUEST_USAGE_KEY, String(Math.max(0, Math.round(sec))));
  } catch {
    // Ignore storage quota errors
  }
}

export function getGuestListenState(isAuthenticated: boolean, usedSecOverride?: number): GuestListenState {
  if (isAuthenticated) {
    return {
      usedSec: 0,
      remainingSec: Number.POSITIVE_INFINITY,
      limitReached: false,
      isUnlimited: true,
    };
  }
  const usedSec = Math.max(0, usedSecOverride ?? readGuestListenSeconds());
  const remainingSec = Math.max(0, GUEST_LISTEN_LIMIT_SEC - usedSec);
  return {
    usedSec,
    remainingSec,
    limitReached: remainingSec <= 0,
    isUnlimited: false,
  };
}

export function addGuestListenSeconds(deltaSec: number, isAuthenticated: boolean): GuestListenState {
  if (isAuthenticated) {
    return getGuestListenState(true);
  }
  const safeDelta = Number.isFinite(deltaSec) && deltaSec > 0 ? Math.min(30, deltaSec) : 0;
  const nextUsed = Math.min(GUEST_LISTEN_LIMIT_SEC, readGuestListenSeconds() + safeDelta);
  writeGuestListenSeconds(nextUsed);
  return getGuestListenState(false, nextUsed);
}

export function formatGuestRemaining(remainingSec: number): string {
  const clamped = Math.max(0, Math.floor(remainingSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Persists the user's exact song + timestamp so reopening AXIAR resumes seamlessly where they left off.
 */
export function savePlaybackResumeState(snapshot: PlaybackResumeSnapshot): void {
  if (!snapshot?.track?.id || !snapshot.track.title) return;
  // Never store local blob URLs (they expire across sessions)
  if (snapshot.track.audioType === 'local') return;
  try {
    const safeTrack: Track = {
      ...snapshot.track,
      // Avoid storing huge inline base64 covers in localStorage
      coverUrl:
        snapshot.track.coverUrl && snapshot.track.coverUrl.length <= 2000
          ? snapshot.track.coverUrl
          : '',
    };
    const payload: PlaybackResumeSnapshot = {
      track: safeTrack,
      currentTimeSec: Math.max(0, Number.isFinite(snapshot.currentTimeSec) ? snapshot.currentTimeSec : 0),
      wasPlaying: Boolean(snapshot.wasPlaying),
      savedAtMs: snapshot.savedAtMs || Date.now(),
    };
    localStorage.setItem(RESUME_STATE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPlaybackResumeState(maxAgeMs = 14 * 24 * 60 * 60 * 1000): PlaybackResumeSnapshot | null {
  try {
    const raw = localStorage.getItem(RESUME_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlaybackResumeSnapshot>;
    if (!parsed || !parsed.track || typeof parsed.track.id !== 'string' || typeof parsed.track.title !== 'string') {
      return null;
    }
    const savedAtMs = Number(parsed.savedAtMs) || 0;
    if (savedAtMs > 0 && Date.now() - savedAtMs > maxAgeMs) {
      return null;
    }
    const currentTimeSec = Math.max(
      0,
      Number.isFinite(Number(parsed.currentTimeSec)) ? Number(parsed.currentTimeSec) : 0
    );
    return {
      track: parsed.track as Track,
      currentTimeSec,
      wasPlaying: Boolean(parsed.wasPlaying),
      savedAtMs: savedAtMs || Date.now(),
    };
  } catch {
    return null;
  }
}
