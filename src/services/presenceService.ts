import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ListenerPresence, ListenerPresenceTrack, QualityTier, ThemeId } from '../types/music';

const ACTIVE_PRESENCE_TTL_MS = 3 * 60 * 1000; // 3 minutes

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export interface LivePresencePublishPayload {
  displayName: string;
  platform: 'windows-exe' | 'web-desktop' | 'mobile';
  theme: ThemeId;
  qualityTier: QualityTier;
  languages: string[];
  isPlaying: boolean;
  currentTrack: ListenerPresenceTrack | null;
}

/**
 * Publishes compact live listener presence to Firestore `/live_presence/{uid}` (STRICTLY NO PII).
 * Enables real-time "Live AXIAR Listeners & Now Playing" and "Listen Along" across Windows .exe & Web!
 */
export async function publishLivePresenceFirestore(
  user: User,
  isHost: boolean,
  payload: LivePresencePublishPayload
): Promise<void> {
  if (!user || !user.uid || !user.emailVerified) return;

  const cleanName = (
    payload.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'AXIAR Listener'
  )
    .trim()
    .slice(0, 60) || 'AXIAR Listener';

  const track = payload.currentTrack;
  const coverUrl =
    track?.coverUrl && /^https?:\/\//i.test(track.coverUrl)
      ? track.coverUrl.slice(0, 500)
      : '';
  const durationSec = Math.max(0, Math.min(3600, Math.round(track?.durationSec || 0)));
  const positionSec = Math.max(0, Math.min(3600, Math.round(track?.positionSec || 0)));
  const languagesCsv = (payload.languages || [])
    .map((l) => String(l || '').trim())
    .filter(Boolean)
    .slice(0, 8)
    .join(',')
    .slice(0, 120);

  try {
    await setDoc(doc(db, 'live_presence', user.uid), {
      uid: user.uid,
      displayName: cleanName,
      platform: payload.platform,
      isHost: Boolean(isHost),
      isPlaying: Boolean(payload.isPlaying && track),
      trackId: track?.id ? String(track.id).slice(0, 128) : '',
      trackTitle: track?.title ? String(track.title).slice(0, 120) : '',
      trackArtist: track?.artist ? String(track.artist).slice(0, 100) : '',
      trackAlbum: track?.album ? String(track.album).slice(0, 100) : '',
      trackCoverUrl: coverUrl,
      trackDurationSec: durationSec,
      trackPositionSec: positionSec,
      trackUpdatedAtMs: Math.max(0, Math.round(track?.positionUpdatedAtMs || Date.now())),
      theme: String(payload.theme || 'liquid-glass').slice(0, 48),
      qualityTier: String(payload.qualityTier || 'hires').slice(0, 24),
      languagesCsv,
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal background presence write — log via structured handler only on unexpected failure
    try {
      handleFirestoreError(err, OperationType.WRITE, `live_presence/${user.uid}`);
    } catch {
      // Do not crash playback on transient offline presence sync
    }
  }
}

export async function removeLivePresenceFirestore(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'live_presence', uid));
  } catch {
    // Ignore cleanup errors on sign-out
  }
}

/**
 * Computes the live synced playback position (in seconds) for "Listen Along".
 */
export function computeLiveSyncedPositionSec(
  listener: ListenerPresence,
  nowMs = Date.now()
): number {
  const track = listener.currentTrack;
  if (!track) return 0;
  const basePos = Math.max(0, Number(track.positionSec) || 0);
  const dur = Math.max(0, Number(track.durationSec) || 0);
  if (!listener.isPlaying) return basePos;
  const updatedAt = Number(track.positionUpdatedAtMs) || listener.lastActiveMs || nowMs;
  const elapsedSec = Math.max(0, (nowMs - updatedAt) / 1000);
  const synced = basePos + elapsedSec;
  return dur > 0 ? Math.min(Math.max(0, dur - 2), synced) : synced;
}

/**
 * Subscribes to global live AXIAR listeners across Windows PC .exe, Web, and Mobile.
 * Bounded to 60 docs for quota efficiency.
 */
export function subscribeLivePresenceFirestore(
  onListeners: (listeners: ListenerPresence[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'live_presence'),
    where('isPublic', '==', true),
    limit(60)
  );

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const active: ListenerPresence[] = [];

      for (const d of snap.docs) {
        const data = d.data();
        const updatedAtMs = timestampToMs(data.updatedAt);
        // Filter out stale sessions whose heartbeat hasn't updated in 3 minutes
        if (now - updatedAtMs > ACTIVE_PRESENCE_TTL_MS) continue;

        const hasTrack = typeof data.trackTitle === 'string' && data.trackTitle.trim().length > 0;
        const currentTrack: ListenerPresenceTrack | null = hasTrack
          ? {
              id: String(data.trackId || `live_${d.id}`),
              title: String(data.trackTitle || ''),
              artist: String(data.trackArtist || 'Unknown Artist'),
              album: String(data.trackAlbum || 'Single'),
              coverUrl: String(data.trackCoverUrl || ''),
              durationSec: Number(data.trackDurationSec) || 0,
              positionSec: Number(data.trackPositionSec) || 0,
              positionUpdatedAtMs: Number(data.trackUpdatedAtMs) || updatedAtMs,
            }
          : null;

        const rawPlatform = String(data.platform || 'web-desktop');
        const platform: ListenerPresence['platform'] =
          rawPlatform === 'windows-exe' || rawPlatform === 'mobile' ? rawPlatform : 'web-desktop';

        const langs = String(data.languagesCsv || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        active.push({
          sessionId: `fs_${d.id}`,
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'AXIAR Listener'),
          email: null, // Strictly no PII in public presence
          accountType: 'google',
          isHost: Boolean(data.isHost),
          platform,
          theme: String(data.theme || 'liquid-glass'),
          qualityTier: String(data.qualityTier || 'hires'),
          languages: langs.length > 0 ? langs : ['hindi'],
          isPlaying: Boolean(data.isPlaying && currentTrack),
          currentTrack,
          connectedAtMs: updatedAtMs,
          lastActiveMs: updatedAtMs,
        });
      }

      // Playing listeners first, then most recently active
      active.sort((a, b) => {
        if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
        return b.lastActiveMs - a.lastActiveMs;
      });
      onListeners(active);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'live_presence');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}
