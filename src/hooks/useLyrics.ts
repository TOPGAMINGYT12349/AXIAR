import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LyricLine, LyricsResponse, Track } from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import { findActiveLyricIndex, parsePlainLyrics, parseSyncedLyrics } from '../utils/lyricsParser';

export interface LyricsState {
  loading: boolean;
  found: boolean;
  instrumental: boolean;
  syncedLines: LyricLine[];
  plainLines: string[];
  activeLineIndex: number;
  syncOffsetSec: number;
  adjustSyncOffset: (deltaSec: number) => void;
  resetSyncOffset: () => void;
  source: string;
  matchedTrack: string | null;
  matchedArtist: string | null;
  error: string | null;
  searchLyrics: (customTitle: string, customArtist: string) => Promise<void>;
}

// Default +0.30s lookahead compensates for audio output buffer + visual perception so lyrics hit right on the beat
const DEFAULT_LYRICS_LOOKAHEAD_SEC = 0.3;
const LYRICS_OFFSET_STORAGE_KEY = 'axiar_lyrics_offset_v1';

function loadSavedLyricsOffset(trackId?: string): number {
  try {
    const raw = window.localStorage.getItem(LYRICS_OFFSET_STORAGE_KEY);
    if (!raw) return DEFAULT_LYRICS_LOOKAHEAD_SEC;
    const map = JSON.parse(raw) as Record<string, number>;
    if (trackId && typeof map[trackId] === 'number' && Number.isFinite(map[trackId])) {
      return Math.max(-4, Math.min(4, map[trackId]));
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_LYRICS_LOOKAHEAD_SEC;
}

function saveLyricsOffset(trackId: string, offsetSec: number): void {
  try {
    const raw = window.localStorage.getItem(LYRICS_OFFSET_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[trackId] = Number(offsetSec.toFixed(2));
    // Cap stored per-track offsets to last 80 tracks
    const keys = Object.keys(map);
    if (keys.length > 80) {
      delete map[keys[0]];
    }
    window.localStorage.setItem(LYRICS_OFFSET_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

const lyricsCache = new Map<string, LyricsResponse>();

export function useLyrics(track: Track | null, currentTimeSec: number): LyricsState {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LyricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncOffsetSec, setSyncOffsetSec] = useState<number>(() => loadSavedLyricsOffset(track?.id));
  const abortRef = useRef<AbortController | null>(null);
  const trackIdRef = useRef<string | undefined>(track?.id);
  trackIdRef.current = track?.id;

  const fetchForQuery = useCallback(
    async (title: string, artist: string, album?: string, durationSec?: number) => {
      const cleanTitle = title.trim();
      const cleanArtist = artist.trim();
      if (!cleanTitle) {
        setResult(null);
        setLoading(false);
        return;
      }

      const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
      const cached = lyricsCache.get(cacheKey);
      if (cached) {
        setResult(cached);
        setError(cached.error ?? null);
        setLoading(false);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          title: cleanTitle,
          artist: cleanArtist,
        });
        if (album) params.set('album', album);
        if (durationSec && durationSec > 0) params.set('duration', String(Math.round(durationSec)));

        const resp = await fetch(resolveApiUrl(`/api/lyrics?${params.toString()}`), {
          signal: controller.signal,
        });
        const data = (await resp.json()) as LyricsResponse;

        if (!controller.signal.aborted) {
          if (resp.ok) {
            lyricsCache.set(cacheKey, data);
          }
          setResult(data);
          setError(data.error ?? null);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setResult({
          found: false,
          syncedLyrics: null,
          plainLyrics: null,
          instrumental: false,
          source: 'LRCLIB',
          error: 'Could not reach lyrics service.',
        });
        setError('Could not reach lyrics service.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!track) {
      setResult(null);
      setLoading(false);
      setError(null);
      setSyncOffsetSec(DEFAULT_LYRICS_LOOKAHEAD_SEC);
      return;
    }
    setSyncOffsetSec(loadSavedLyricsOffset(track.id));
    void fetchForQuery(track.title, track.artist, track.album, track.durationSec);
    return () => {
      abortRef.current?.abort();
    };
  }, [track, fetchForQuery]);

  const adjustSyncOffset = useCallback((deltaSec: number) => {
    setSyncOffsetSec((prev) => {
      const next = Number(Math.max(-4, Math.min(4, prev + deltaSec)).toFixed(2));
      if (trackIdRef.current) saveLyricsOffset(trackIdRef.current, next);
      return next;
    });
  }, []);

  const resetSyncOffset = useCallback(() => {
    setSyncOffsetSec(DEFAULT_LYRICS_LOOKAHEAD_SEC);
    if (trackIdRef.current) saveLyricsOffset(trackIdRef.current, DEFAULT_LYRICS_LOOKAHEAD_SEC);
  }, []);

  const syncedLines = useMemo(
    () => parseSyncedLyrics(result?.syncedLyrics),
    [result?.syncedLyrics]
  );

  const plainLines = useMemo(
    () => parsePlainLyrics(result?.plainLyrics),
    [result?.plainLyrics]
  );

  const activeLineIndex = useMemo(
    () => findActiveLyricIndex(syncedLines, Math.max(0, currentTimeSec + syncOffsetSec)),
    [syncedLines, currentTimeSec, syncOffsetSec]
  );

  const searchLyrics = useCallback(
    async (customTitle: string, customArtist: string) => {
      await fetchForQuery(customTitle, customArtist);
    },
    [fetchForQuery]
  );

  return {
    loading,
    found: Boolean(result?.found),
    instrumental: Boolean(result?.instrumental),
    syncedLines,
    plainLines,
    activeLineIndex,
    syncOffsetSec,
    adjustSyncOffset,
    resetSyncOffset,
    source: result?.source ?? 'LRCLIB',
    matchedTrack: result?.matchedTrack ?? null,
    matchedArtist: result?.matchedArtist ?? null,
    error,
    searchLyrics,
  };
}
