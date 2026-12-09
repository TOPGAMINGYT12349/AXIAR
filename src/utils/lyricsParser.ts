import type { LyricLine } from '../types/music';

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

/**
 * Parses standard LRC synchronized lyrics into chronologically sorted timestamped lines.
 * Supports multi-timestamp lines such as "[00:12.50][01:04.25]Chorus line".
 */
export function parseSyncedLyrics(lrc: string | null | undefined): LyricLine[] {
  if (!lrc || typeof lrc !== 'string') return [];

  const parsed: LyricLine[] = [];
  const rawLines = lrc.split(/\r?\n/);

  for (const raw of rawLines) {
    const timestamps: number[] = [];
    TIMESTAMP_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null = null;
    while ((match = TIMESTAMP_REGEX.exec(raw)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] || '0';
      const fracSec = Number(fracRaw) / Math.pow(10, fracRaw.length);
      if (Number.isFinite(minutes) && Number.isFinite(seconds) && Number.isFinite(fracSec)) {
        timestamps.push(minutes * 60 + seconds + fracSec);
      }
    }

    if (timestamps.length === 0) continue;

    const cleanText = raw.replace(TIMESTAMP_REGEX, '').trim();
    if (!cleanText) continue;

    for (const timeSec of timestamps) {
      parsed.push({ timeSec, text: cleanText });
    }
  }

  parsed.sort((a, b) => a.timeSec - b.timeSec);
  return parsed;
}

/**
 * Splits plain unsynced lyrics into clean display lines.
 */
export function parsePlainLyrics(plain: string | null | undefined): string[] {
  if (!plain || typeof plain !== 'string') return [];
  return plain
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0));
}

/**
 * Returns the active lyric line index for the given playback position in seconds.
 * Returns -1 before the first timestamped line begins.
 */
export function findActiveLyricIndex(lines: LyricLine[], currentTimeSec: number): number {
  if (lines.length === 0) return -1;
  const t = currentTimeSec + 0.15; // slight visual lead for natural reading cadence
  if (t < lines[0].timeSec) return -1;

  let low = 0;
  let high = lines.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].timeSec <= t) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}
