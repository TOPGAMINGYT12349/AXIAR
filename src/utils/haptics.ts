export const HAPTICS_STORAGE_KEY = 'axiar_haptics_enabled_v1';
export const BEAT_FX_STORAGE_KEY = 'axiar_beat_fx_enabled_v1';

export type HapticKind = 'tap' | 'confirm' | 'beat' | 'warning';

let cachedHapticsEnabled = true;

export function loadHapticsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(HAPTICS_STORAGE_KEY);
    cachedHapticsEnabled = raw === null ? true : raw === 'true';
    return cachedHapticsEnabled;
  } catch {
    return true;
  }
}

export function saveHapticsEnabled(enabled: boolean): void {
  cachedHapticsEnabled = enabled;
  try {
    window.localStorage.setItem(HAPTICS_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadBeatFxEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(BEAT_FX_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveBeatFxEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(BEAT_FX_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota errors
  }
}

let lastBeatVibrateMs = 0;

/**
 * Triggers crisp tactile haptic vibration where supported (Android/mobile/touch devices)
 * and safely no-ops on desktop browsers without vibration hardware.
 */
export function triggerHaptic(kind: HapticKind = 'tap'): void {
  if (!cachedHapticsEnabled) return;

  if (kind === 'beat') {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastBeatVibrateMs < 360) return;
    lastBeatVibrateMs = now;
  }

  // Native Android APK hardware haptic engine (crisper VibrationEffect API on Android 8+)
  if (typeof window !== 'undefined' && typeof window.axiarAndroid?.haptic === 'function') {
    try {
      window.axiarAndroid.haptic(kind);
      return;
    } catch {
      // Fall through to Web Vibration API
    }
  }

  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

  try {
    if (kind === 'beat') {
      navigator.vibrate(10);
      return;
    }
    if (kind === 'tap') {
      navigator.vibrate(8);
    } else if (kind === 'confirm') {
      navigator.vibrate([12, 24, 14]);
    } else if (kind === 'warning') {
      navigator.vibrate([22, 30, 22]);
    }
  } catch {
    // Ignore vibration errors in restricted frames
  }
}
