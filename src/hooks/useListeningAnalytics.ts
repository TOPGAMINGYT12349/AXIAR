import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ListeningAnalyticsState, Track, TrackListenStat } from '../types/music';

const STORAGE_PREFIX = 'axiar_v7_analytics_';
const MILESTONE_MINUTES = [5, 15, 30, 60, 120, 300];

function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyAnalytics(): ListeningAnalyticsState {
  const now = Date.now();
  return {
    totalSeconds: 0,
    totalPlays: 0,
    dailySeconds: {},
    hourlySeconds: {},
    tracks: {},
    artists: {},
    genres: {},
    milestonesUnlocked: [],
    firstActiveMs: now,
    lastActiveMs: now,
  };
}

function loadAnalytics(scopeKey: string): ListeningAnalyticsState {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return createEmptyAnalytics();
    const parsed = JSON.parse(raw) as Partial<ListeningAnalyticsState>;
    return {
      ...createEmptyAnalytics(),
      ...parsed,
      dailySeconds: parsed.dailySeconds || {},
      hourlySeconds: parsed.hourlySeconds || {},
      tracks: parsed.tracks || {},
      artists: parsed.artists || {},
      genres: parsed.genres || {},
      milestonesUnlocked: Array.isArray(parsed.milestonesUnlocked) ? parsed.milestonesUnlocked : [],
    };
  } catch {
    return createEmptyAnalytics();
  }
}

export interface ListeningAnalyticsResult {
  stats: ListeningAnalyticsState;
  todaySeconds: number;
  streakDays: number;
  topTracks: TrackListenStat[];
  topArtists: Array<{ name: string; seconds: number; plays: number }>;
  topGenres: Array<{ name: string; seconds: number; plays: number }>;
  last7Days: Array<{ dateKey: string; label: string; minutes: number }>;
  peakHourLabel: string;
  vibeBadge: string;
  resetAnalytics: () => void;
}

export function useListeningAnalytics(params: {
  userId: string | null;
  currentTrack: Track | null;
  isPlaying: boolean;
  onMilestone?: (minutes: number) => void;
}): ListeningAnalyticsResult {
  const { userId, currentTrack, isPlaying, onMilestone } = params;
  const scopeKey = userId || 'guest';

  const [stats, setStats] = useState<ListeningAnalyticsState>(() => loadAnalytics(scopeKey));
  const lastCountedTrackIdRef = useRef<string | null>(null);
  const onMilestoneRef = useRef(onMilestone);

  useEffect(() => {
    onMilestoneRef.current = onMilestone;
  }, [onMilestone]);

  // Reload per signed-in account
  useEffect(() => {
    setStats(loadAnalytics(scopeKey));
  }, [scopeKey]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${scopeKey}`, JSON.stringify(stats));
    } catch {
      // Ignore storage quota errors
    }
  }, [scopeKey, stats]);

  // Record a track play when playback starts on a track
  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    if (lastCountedTrackIdRef.current === currentTrack.id) return;
    lastCountedTrackIdRef.current = currentTrack.id;

    setStats((prev) => {
      const now = Date.now();
      const prevTrack = prev.tracks[currentTrack.id];
      const nextTrack: TrackListenStat = {
        trackId: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'Single',
        genre: currentTrack.genre || 'Other',
        coverUrl: currentTrack.coverUrl || '',
        playCount: (prevTrack?.playCount || 0) + 1,
        totalSeconds: prevTrack?.totalSeconds || 0,
        lastPlayedMs: now,
        trackSnapshot: currentTrack,
      };

      const artistKey = currentTrack.artist.trim().toLowerCase() || 'unknown';
      const prevArtist = prev.artists[artistKey];
      const genreKey = currentTrack.genre || 'Other';
      const prevGenre = prev.genres[genreKey];

      return {
        ...prev,
        totalPlays: prev.totalPlays + 1,
        lastActiveMs: now,
        tracks: {
          ...prev.tracks,
          [currentTrack.id]: nextTrack,
        },
        artists: {
          ...prev.artists,
          [artistKey]: {
            name: currentTrack.artist || 'Unknown Artist',
            seconds: prevArtist?.seconds || 0,
            plays: (prevArtist?.plays || 0) + 1,
          },
        },
        genres: {
          ...prev.genres,
          [genreKey]: {
            name: genreKey,
            seconds: prevGenre?.seconds || 0,
            plays: (prevGenre?.plays || 0) + 1,
          },
        },
      };
    });
  }, [isPlaying, currentTrack]);

  // Reset play-count guard when track changes to null or pauses long enough
  useEffect(() => {
    if (!currentTrack) {
      lastCountedTrackIdRef.current = null;
    }
  }, [currentTrack]);

  // Accumulate exact active listening time every 2 seconds while audio is playing
  useEffect(() => {
    if (!isPlaying || !currentTrack) return;
    const TICK_SEC = 2;

    const timer = window.setInterval(() => {
      const nowDate = new Date();
      const todayKey = getTodayKey(nowDate);
      const hourKey = String(nowDate.getHours());

      setStats((prev) => {
        const nextTotal = prev.totalSeconds + TICK_SEC;
        const prevTrack = prev.tracks[currentTrack.id];
        const artistKey = currentTrack.artist.trim().toLowerCase() || 'unknown';
        const prevArtist = prev.artists[artistKey];
        const genreKey = currentTrack.genre || 'Other';
        const prevGenre = prev.genres[genreKey];

        const nextMilestones = [...prev.milestonesUnlocked];
        for (const m of MILESTONE_MINUTES) {
          if (nextTotal >= m * 60 && !nextMilestones.includes(m)) {
            nextMilestones.push(m);
            window.setTimeout(() => onMilestoneRef.current?.(m), 0);
          }
        }

        return {
          ...prev,
          totalSeconds: nextTotal,
          lastActiveMs: Date.now(),
          milestonesUnlocked: nextMilestones,
          dailySeconds: {
            ...prev.dailySeconds,
            [todayKey]: (prev.dailySeconds[todayKey] || 0) + TICK_SEC,
          },
          hourlySeconds: {
            ...prev.hourlySeconds,
            [hourKey]: (prev.hourlySeconds[hourKey] || 0) + TICK_SEC,
          },
          tracks: {
            ...prev.tracks,
            [currentTrack.id]: {
              trackId: currentTrack.id,
              title: currentTrack.title,
              artist: currentTrack.artist,
              album: currentTrack.album || 'Single',
              genre: currentTrack.genre || 'Other',
              coverUrl: currentTrack.coverUrl || '',
              playCount: Math.max(1, prevTrack?.playCount || 1),
              totalSeconds: (prevTrack?.totalSeconds || 0) + TICK_SEC,
              lastPlayedMs: Date.now(),
              trackSnapshot: currentTrack,
            },
          },
          artists: {
            ...prev.artists,
            [artistKey]: {
              name: currentTrack.artist || 'Unknown Artist',
              seconds: (prevArtist?.seconds || 0) + TICK_SEC,
              plays: Math.max(1, prevArtist?.plays || 1),
            },
          },
          genres: {
            ...prev.genres,
            [genreKey]: {
              name: genreKey,
              seconds: (prevGenre?.seconds || 0) + TICK_SEC,
              plays: Math.max(1, prevGenre?.plays || 1),
            },
          },
        };
      });
    }, TICK_SEC * 1000);

    return () => window.clearInterval(timer);
  }, [isPlaying, currentTrack]);

  const todayKey = getTodayKey();
  const todaySeconds = stats.dailySeconds[todayKey] || 0;

  const topTracks = useMemo(
    () =>
      Object.values(stats.tracks)
        .sort((a, b) => b.totalSeconds - a.totalSeconds || b.playCount - a.playCount)
        .slice(0, 12),
    [stats.tracks]
  );

  const topArtists = useMemo(
    () =>
      Object.values(stats.artists)
        .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
        .slice(0, 8),
    [stats.artists]
  );

  const topGenres = useMemo(
    () =>
      Object.values(stats.genres)
        .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
        .slice(0, 6),
    [stats.genres]
  );

  const last7Days = useMemo(() => {
    const out: Array<{ dateKey: string; label: string; minutes: number }> = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getTodayKey(d);
      const sec = stats.dailySeconds[key] || 0;
      out.push({
        dateKey: key,
        label: i === 0 ? 'Today' : dayNames[d.getDay()],
        minutes: Math.round((sec / 60) * 10) / 10,
      });
    }
    return out;
  }, [stats.dailySeconds]);

  const streakDays = useMemo(() => {
    let streak = 0;
    for (let i = 0; i < 365; i += 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getTodayKey(d);
      if ((stats.dailySeconds[key] || 0) > 0) {
        streak += 1;
      } else if (i === 0) {
        continue;
      } else {
        break;
      }
    }
    return streak;
  }, [stats.dailySeconds]);

  const { peakHourLabel, vibeBadge } = useMemo(() => {
    let bestHour = -1;
    let bestSec = 0;
    for (const [hr, sec] of Object.entries(stats.hourlySeconds)) {
      if (sec > bestSec) {
        bestSec = sec;
        bestHour = Number(hr);
      }
    }
    if (bestHour < 0) {
      return { peakHourLabel: 'Just Getting Started', vibeBadge: 'Fresh Ears' };
    }
    const suffix = bestHour >= 12 ? 'PM' : 'AM';
    const hour12 = bestHour % 12 === 0 ? 12 : bestHour % 12;
    const peakHourLabel = `${hour12}:00 ${suffix}`;
    let vibeBadge = 'All-Day Audiophile';
    if (bestHour >= 22 || bestHour < 4) vibeBadge = 'Midnight Night Owl';
    else if (bestHour >= 4 && bestHour < 11) vibeBadge = 'Morning Ritualist';
    else if (bestHour >= 11 && bestHour < 17) vibeBadge = 'Daytime Flow';
    else vibeBadge = 'Sunset Cruiser';
    return { peakHourLabel, vibeBadge };
  }, [stats.hourlySeconds]);

  const resetAnalytics = useCallback(() => {
    const fresh = createEmptyAnalytics();
    setStats(fresh);
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${scopeKey}`, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
  }, [scopeKey]);

  return {
    stats,
    todaySeconds,
    streakDays,
    topTracks,
    topArtists,
    topGenres,
    last7Days,
    peakHourLabel,
    vibeBadge,
    resetAnalytics,
  };
}
