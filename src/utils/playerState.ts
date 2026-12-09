import type { FpsTarget, Genre, RepeatMode, Track } from '../types/music';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Stream';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFrameIntervalMs(targetFps: FpsTarget): number {
  return targetFps === 120 ? 1000 / 120 : 1000 / 60;
}

export function shouldRenderFrame(elapsedMs: number, targetFps: FpsTarget): boolean {
  // Small 0.5ms tolerance prevents frame drops due to sub-ms timer jitter on 60/120Hz displays
  const threshold = getFrameIntervalMs(targetFps) - 0.5;
  return elapsedMs >= threshold;
}

export function smoothAmplitude(current: number, target: number, dtMs: number): number {
  const clampedDt = Math.max(1, Math.min(dtMs, 50));
  const rate = target > current ? 0.34 : 0.14;
  const alpha = 1 - Math.pow(1 - rate, clampedDt / 16.6667);
  return current + (target - current) * alpha;
}

export function getNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  repeat: RepeatMode,
  shuffle: boolean,
  randomFn: () => number = Math.random
): number {
  if (queueLength <= 0) return -1;
  if (repeat === 'one') return Math.max(0, Math.min(currentIndex, queueLength - 1));
  if (shuffle && queueLength > 1) {
    let candidate = Math.floor(randomFn() * queueLength);
    if (candidate === currentIndex) {
      candidate = (candidate + 1) % queueLength;
    }
    return candidate;
  }
  if (currentIndex + 1 < queueLength) return currentIndex + 1;
  if (repeat === 'all') return 0;
  return -1;
}

export function getPrevTrackIndex(
  currentIndex: number,
  queueLength: number,
  currentTimeSec: number,
  repeat: RepeatMode
): { index: number; restartCurrent: boolean } {
  if (queueLength <= 0) return { index: -1, restartCurrent: false };
  if (currentTimeSec > 3) {
    return { index: currentIndex, restartCurrent: true };
  }
  if (currentIndex > 0) {
    return { index: currentIndex - 1, restartCurrent: false };
  }
  if (repeat === 'all') {
    return { index: queueLength - 1, restartCurrent: false };
  }
  return { index: 0, restartCurrent: true };
}

export function filterTracks(
  tracks: Track[],
  searchQuery: string,
  genreFilter: Genre | 'All'
): Track[] {
  const q = searchQuery.trim().toLowerCase();
  return tracks.filter((track) => {
    if (genreFilter !== 'All' && track.genre !== genreFilter) {
      return false;
    }
    if (!q) return true;
    return (
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      track.album.toLowerCase().includes(q) ||
      track.genre.toLowerCase().includes(q) ||
      track.uploaderName.toLowerCase().includes(q)
    );
  });
}

export function isHostAccount(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
  hostEmail: string
): boolean {
  if (!email || !emailVerified) return false;
  return email.trim().toLowerCase() === hostEmail.trim().toLowerCase();
}
