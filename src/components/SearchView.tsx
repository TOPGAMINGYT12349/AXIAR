import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Disc3,
  Download,
  Globe,
  ListMusic,
  Loader2,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import type {
  AlbumCollection,
  ImportedExternalPlaylist,
  Track,
  UserPlaylist,
} from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import {
  buildCuratedPlaylists,
  fetchCuratedPlaylistTracks,
  SPOTIFY_BROWSE_CATEGORIES,
  type CuratedPlaylistSpec,
} from '../utils/curatedPlaylists';
import {
  buildLanguageAwareSearchQuery,
  formatLanguageNames,
  getQuickSearchPicksForLanguages,
  getSearchStorefrontForLanguages,
  scoreTrackForLanguages,
  type MusicLanguageId,
} from '../utils/languageConfig';
import { scoreSearchQueryRelevance } from '../utils/streamMatcher';
import { formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';
import { TrackRow } from './TrackRow';

type SearchTab = 'all' | 'songs' | 'artists' | 'albums' | 'playlists';

interface DerivedArtist {
  name: string;
  coverUrl: string;
  songCount: number;
  albumCount: number;
}

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  localTracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  offlineTrackIds: Set<string>;
  downloadingTrackIds: Set<string>;
  playlists: UserPlaylist[];
  externalPlaylists?: ImportedExternalPlaylist[];
  spotifyConnected: boolean;
  preferredLanguages?: MusicLanguageId[];
  seedArtists?: string[];
  userName?: string | null;
  onOpenLanguagePicker?: () => void;
  onOpenAlbum?: (album: AlbumCollection) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
}

const CLIENT_SEARCH_CACHE = new Map<string, { tracks: Track[]; cachedAt: number }>();
const CLIENT_ALBUM_CACHE = new Map<string, { albums: AlbumCollection[]; cachedAt: number }>();

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  localTracks,
  currentTrack,
  isPlaying,
  likedIds,
  offlineTrackIds,
  downloadingTrackIds,
  playlists,
  externalPlaylists = [],
  spotifyConnected,
  preferredLanguages = [],
  seedArtists = [],
  userName = null,
  onOpenLanguagePicker,
  onOpenAlbum,
  onPlayTrack,
  onToggleLike,
  onToggleDownload,
  onAddToQueue,
  onAddToPlaylist,
}) => {
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [globalResults, setGlobalResults] = useState<Track[]>([]);
  const [globalAlbums, setGlobalAlbums] = useState<AlbumCollection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCurated, setActiveCurated] = useState<CuratedPlaylistSpec | null>(null);
  const [curatedTracks, setCuratedTracks] = useState<Track[]>([]);
  const [curatedLoading, setCuratedLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('axiar_v7_recent_searches');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const abortRef = useRef<AbortController | null>(null);

  const trimmedQuery = query.trim();
  const langParam = preferredLanguages.join(',');
  const seedKey = seedArtists.slice(0, 6).join('|');

  const curatedPlaylists = useMemo(
    () =>
      buildCuratedPlaylists({
        preferredLanguages,
        seedArtists,
        userName,
      }),
    [langParam, seedKey, userName]
  );

  const quickPicks = useMemo(
    () => getQuickSearchPicksForLanguages(preferredLanguages),
    [langParam]
  );

  // Reset curated inspector whenever user edits search query directly
  useEffect(() => {
    if (trimmedQuery.length > 0 && activeCurated) {
      setActiveCurated(null);
    }
  }, [trimmedQuery]);

  const openCuratedPlaylist = useCallback(
    async (pl: CuratedPlaylistSpec, autoPlay = false) => {
      setActiveCurated(pl);
      setCuratedLoading(true);
      try {
        const tracks = await fetchCuratedPlaylistTracks(pl, preferredLanguages, pl.targetCount || 24);
        setCuratedTracks(tracks);
        if (autoPlay && tracks.length > 0) {
          onPlayTrack(tracks[0], tracks);
        }
      } finally {
        setCuratedLoading(false);
      }
    },
    [langParam, onPlayTrack]
  );

  // Instant match inside AXIAR's local + host + Spotify imported catalog (ranked by preferred language)
  const localMatches = useMemo(() => {
    if (!trimmedQuery) return [];
    const low = trimmedQuery.toLowerCase();
    return localTracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(low) ||
          t.artist.toLowerCase().includes(low) ||
          t.album.toLowerCase().includes(low) ||
          t.genre.toLowerCase().includes(low)
      )
      .sort(
        (a, b) =>
          scoreTrackForLanguages(b, preferredLanguages, trimmedQuery) -
          scoreTrackForLanguages(a, preferredLanguages, trimmedQuery)
      );
  }, [localTracks, trimmedQuery, langParam]);

  // Parallel cached global Songs + Albums search (works identically on Web and Windows PC .exe)
  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setGlobalResults([]);
      setGlobalAlbums([]);
      setLoading(false);
      setError(null);
      return;
    }

    const cacheKey = `${langParam || 'default'}::${trimmedQuery.toLowerCase()}`;
    const cachedSongs = CLIENT_SEARCH_CACHE.get(cacheKey);
    const cachedAlbums = CLIENT_ALBUM_CACHE.get(cacheKey);
    const now = Date.now();
    if (
      cachedSongs &&
      now - cachedSongs.cachedAt < 10 * 60 * 1000 &&
      cachedAlbums &&
      now - cachedAlbums.cachedAt < 10 * 60 * 1000
    ) {
      setGlobalResults(cachedSongs.tracks);
      setGlobalAlbums(cachedAlbums.albums);
      setLoading(false);
      setError(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ q: trimmedQuery });
        if (langParam) params.set('languages', langParam);
        const storefront = getSearchStorefrontForLanguages(preferredLanguages);
        const { itunesTerm } = buildLanguageAwareSearchQuery(trimmedQuery, preferredLanguages);

        // Fetch songs + albums in parallel
        const [songsOutcome, albumsOutcome] = await Promise.all([
          (async (): Promise<Track[]> => {
            try {
              const resp = await fetch(resolveApiUrl(`/api/music/search?${params.toString()}`), {
                credentials: 'include',
                signal: ctrl.signal,
              });
              const ct = resp.headers.get('content-type') || '';
              if (resp.ok && ct.includes('application/json')) {
                const data = (await resp.json()) as { tracks?: Track[] };
                if (Array.isArray(data.tracks) && data.tracks.length > 0) {
                  return data.tracks;
                }
              }
            } catch (err) {
              if ((err as { name?: string })?.name === 'AbortError') throw err;
            }

            // Direct regional public catalog fallback
            const itunesResp = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=${encodeURIComponent(storefront)}&media=music&entity=song&limit=24`,
              { signal: ctrl.signal }
            );
            if (!itunesResp.ok) {
              throw new Error('Could not reach global music catalog. Check your internet connection.');
            }
            const itunesData = (await itunesResp.json()) as {
              results?: Array<{
                trackId?: number;
                trackName?: string;
                artistName?: string;
                collectionName?: string;
                trackTimeMillis?: number;
                artworkUrl100?: string;
              }>;
            };
            const rawList = (itunesData.results || [])
              .filter((it) => Boolean(it.trackName && it.artistName))
              .map((it, idx) => ({
                id: `global_it_${it.trackId ?? idx}`,
                title: String(it.trackName),
                artist: String(it.artistName),
                album: String(it.collectionName || 'Single'),
                genre: 'Pop' as const,
                durationSec: it.trackTimeMillis
                  ? Math.max(20, Math.round(it.trackTimeMillis / 1000))
                  : 200,
                coverUrl:
                  typeof it.artworkUrl100 === 'string'
                    ? it.artworkUrl100.replace(/100x100bb/i, '600x600bb')
                    : '',
                audioType: 'youtube' as const,
                audioUrl: '',
                chunkCount: 0,
                mimeType: 'audio/mpeg',
                fileSizeBytes: 0,
                uploaderUid: 'global_catalog',
                uploaderName: 'Global Catalog',
                isPublic: true,
                playCount: 0,
                createdAtMs: Date.now() - idx * 500,
                externalSource: 'spotify' as const,
              }));
            const scored = rawList.map((track) => {
              const rel = scoreSearchQueryRelevance(track, trimmedQuery);
              const langScore = scoreTrackForLanguages(track, preferredLanguages, trimmedQuery);
              return { track, matchedTokens: rel.matchedTokens, total: rel.score * 2 + langScore };
            });
            const strong = scored.filter((s) => s.matchedTokens > 0);
            const pool = strong.length >= 2 ? strong : scored;
            return pool.sort((a, b) => b.total - a.total).map((s) => s.track);
          })(),
          (async (): Promise<AlbumCollection[]> => {
            try {
              const resp = await fetch(resolveApiUrl(`/api/music/albums?${params.toString()}`), {
                credentials: 'include',
                signal: ctrl.signal,
              });
              const ct = resp.headers.get('content-type') || '';
              if (resp.ok && ct.includes('application/json')) {
                const data = (await resp.json()) as { albums?: AlbumCollection[] };
                if (Array.isArray(data.albums) && data.albums.length > 0) {
                  return data.albums;
                }
              }
            } catch (err) {
              if ((err as { name?: string })?.name === 'AbortError') throw err;
            }

            try {
              const itunesAlbResp = await fetch(
                `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=${encodeURIComponent(storefront)}&media=music&entity=album&limit=12`,
                { signal: ctrl.signal }
              );
              if (!itunesAlbResp.ok) return [];
              const albData = (await itunesAlbResp.json()) as {
                results?: Array<{
                  collectionId?: number;
                  collectionName?: string;
                  artistName?: string;
                  artworkUrl100?: string;
                  releaseDate?: string;
                  primaryGenreName?: string;
                  trackCount?: number;
                  collectionViewUrl?: string;
                }>;
              };
              return (albData.results || [])
                .filter((a) => Boolean(a.collectionId && a.collectionName))
                .map((a) => ({
                  id: `global_alb_${a.collectionId}`,
                  title: String(a.collectionName),
                  artist: String(a.artistName || 'Various Artists'),
                  coverUrl:
                    typeof a.artworkUrl100 === 'string'
                      ? a.artworkUrl100.replace(/100x100bb/i, '600x600bb')
                      : '',
                  releaseYear: typeof a.releaseDate === 'string' ? a.releaseDate.slice(0, 4) : undefined,
                  releaseDate: typeof a.releaseDate === 'string' ? a.releaseDate : undefined,
                  genre: String(a.primaryGenreName || 'Music'),
                  trackCount: Number(a.trackCount) || 0,
                  source: 'global' as const,
                  tracks: [],
                  externalAlbumId: String(a.collectionId),
                  sourceUrl: typeof a.collectionViewUrl === 'string' ? a.collectionViewUrl : undefined,
                }));
            } catch {
              return [];
            }
          })(),
        ]);

        CLIENT_SEARCH_CACHE.set(cacheKey, { tracks: songsOutcome, cachedAt: Date.now() });
        CLIENT_ALBUM_CACHE.set(cacheKey, { albums: albumsOutcome, cachedAt: Date.now() });
        if (CLIENT_SEARCH_CACHE.size > 60) {
          const oldest = CLIENT_SEARCH_CACHE.keys().next().value;
          if (oldest) CLIENT_SEARCH_CACHE.delete(oldest);
        }
        if (CLIENT_ALBUM_CACHE.size > 60) {
          const oldest = CLIENT_ALBUM_CACHE.keys().next().value;
          if (oldest) CLIENT_ALBUM_CACHE.delete(oldest);
        }

        setGlobalResults(songsOutcome);
        setGlobalAlbums(albumsOutcome);

        setRecentSearches((prev) => {
          const next = [
            trimmedQuery,
            ...prev.filter((s) => s.toLowerCase() !== trimmedQuery.toLowerCase()),
          ].slice(0, 8);
          try {
            localStorage.setItem('axiar_v7_recent_searches', JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Search failed.');
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmedQuery, langParam]);

  const combinedResults = useMemo(() => {
    const merged = new Map<string, Track>();
    for (const t of localMatches) merged.set(t.id, t);
    for (const t of globalResults) {
      const dup = Array.from(merged.values()).some(
        (m) =>
          m.title.toLowerCase() === t.title.toLowerCase() &&
          m.artist.toLowerCase() === t.artist.toLowerCase()
      );
      if (!dup) merged.set(t.id, t);
    }
    return Array.from(merged.values());
  }, [localMatches, globalResults]);

  // Extract unique ranked artists from songs + albums (Spotify-style circular artist cards)
  const derivedArtists = useMemo<DerivedArtist[]>(() => {
    const map = new Map<string, DerivedArtist>();
    for (const track of combinedResults) {
      const primary = track.artist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || track.artist.trim();
      if (!primary) continue;
      const key = primary.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.songCount += 1;
        if (!existing.coverUrl && track.coverUrl) existing.coverUrl = track.coverUrl;
      } else {
        map.set(key, {
          name: primary,
          coverUrl: track.coverUrl || '',
          songCount: 1,
          albumCount: 0,
        });
      }
    }
    for (const album of globalAlbums) {
      const primary = album.artist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || album.artist.trim();
      if (!primary) continue;
      const key = primary.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.albumCount += 1;
        if (!existing.coverUrl && album.coverUrl) existing.coverUrl = album.coverUrl;
      } else {
        map.set(key, {
          name: primary,
          coverUrl: album.coverUrl || '',
          songCount: 0,
          albumCount: 1,
        });
      }
    }
    const qLow = trimmedQuery.toLowerCase();
    return Array.from(map.values())
      .sort((a, b) => {
        const aExact = a.name.toLowerCase().includes(qLow) ? 10 : 0;
        const bExact = b.name.toLowerCase().includes(qLow) ? 10 : 0;
        return bExact + b.songCount * 2 + b.albumCount - (aExact + a.songCount * 2 + a.albumCount);
      })
      .slice(0, 12);
  }, [combinedResults, globalAlbums, trimmedQuery]);

  // Match playlists across AXIAR's 15 Curated Playlists + Imported Spotify/External Playlists
  const matchingCurated = useMemo(() => {
    if (!trimmedQuery) return curatedPlaylists;
    const tokens = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean);
    return curatedPlaylists.filter((pl) => {
      const hay = `${pl.title} ${pl.subtitle} ${pl.description} ${pl.badge} ${pl.tags.join(' ')} ${pl.queries.join(' ')}`.toLowerCase();
      return tokens.some((tk) => hay.includes(tk));
    });
  }, [curatedPlaylists, trimmedQuery]);

  const matchingExternalPlaylists = useMemo(() => {
    if (!trimmedQuery) return [];
    const low = trimmedQuery.toLowerCase();
    return externalPlaylists.filter(
      (pl) =>
        pl.title.toLowerCase().includes(low) ||
        pl.tracks.some(
          (t) => t.title.toLowerCase().includes(low) || t.artist.toLowerCase().includes(low)
        )
    );
  }, [externalPlaylists, trimmedQuery]);

  const topResult = combinedResults[0] ?? null;
  const matchingTopAlbum = useMemo(() => {
    if (!topResult) return null;
    const albLow = topResult.album.toLowerCase();
    return (
      globalAlbums.find((a) => a.title.toLowerCase() === albLow) ||
      globalAlbums[0] ||
      null
    );
  }, [topResult, globalAlbums]);

  const totalPlaylistsCount = matchingCurated.length + matchingExternalPlaylists.length;

  const tabs: { id: SearchTab; label: string; count?: number }[] = [
    { id: 'all', label: 'All' },
    { id: 'songs', label: 'Songs', count: combinedResults.length },
    { id: 'artists', label: 'Artists', count: derivedArtists.length },
    { id: 'albums', label: 'Albums', count: globalAlbums.length },
    { id: 'playlists', label: 'Playlists', count: totalPlaylistsCount },
  ];

  // Inline Curated Playlist Inspector (triggered from Browse All or Playlists search tab)
  if (activeCurated) {
    return (
      <div className="space-y-6 pb-10">
        <button
          type="button"
          onClick={() => setActiveCurated(null)}
          className="axiar-press inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nomus-surface border text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Search
        </button>

        <section
          className={`rounded-3xl bg-gradient-to-br ${activeCurated.gradient} p-6 sm:p-8 text-white shadow-2xl border border-white/15`}
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/30 border border-white/20 text-[10px] font-bold uppercase tracking-widest">
                <Sparkles size={11} aria-hidden="true" />
                AXIAR Curated · {activeCurated.badge}
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
                {activeCurated.title}
              </h2>
              <p className="text-sm text-white/85 leading-relaxed">{activeCurated.description}</p>
              <p className="text-xs text-white/70">
                {activeCurated.subtitle} · {curatedTracks.length} songs ready
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={curatedLoading || curatedTracks.length === 0}
                onClick={() => {
                  if (curatedTracks.length > 0) onPlayTrack(curatedTracks[0], curatedTracks);
                }}
                className="axiar-press min-h-[44px] px-5 py-2.5 rounded-full bg-white text-black hover:bg-white/90 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Play size={15} fill="currentColor" aria-hidden="true" />
                Play All
              </button>
              <button
                type="button"
                disabled={curatedLoading || curatedTracks.length === 0}
                onClick={() => {
                  if (curatedTracks.length > 0) {
                    const shuffled = [...curatedTracks].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuffled[0], shuffled);
                  }
                }}
                className="axiar-press min-h-[44px] px-4 py-2.5 rounded-full bg-black/35 hover:bg-black/50 disabled:opacity-60 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Shuffle size={14} aria-hidden="true" />
                Shuffle
              </button>
            </div>
          </div>
        </section>

        {curatedLoading ? (
          <div className="rounded-2xl nomus-surface border p-10 text-center space-y-2">
            <Loader2 size={24} className="mx-auto animate-spin text-[var(--accent)]" aria-hidden="true" />
            <p className="text-xs text-[var(--text-secondary)]">
              Curating {activeCurated.title} at peak quality...
            </p>
          </div>
        ) : curatedTracks.length > 0 ? (
          <div className="rounded-2xl nomus-surface border p-3 sm:p-4 space-y-0.5">
            {curatedTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                isActive={currentTrack?.id === track.id}
                isPlaying={isPlaying}
                isLiked={likedIds.has(track.id)}
                isDownloaded={offlineTrackIds.has(track.id)}
                isDownloading={downloadingTrackIds.has(track.id)}
                canDelete={false}
                playlists={playlists}
                onPlay={(t) => onPlayTrack(t, curatedTracks)}
                onToggleLike={onToggleLike}
                onToggleDownload={onToggleDownload}
                onAddToQueue={onAddToQueue}
                onAddToPlaylist={onAddToPlaylist}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl nomus-surface border p-8 text-center text-xs text-[var(--text-muted)]">
            Could not load tracks for this mix right now. Try again in a moment.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Spotify-Style Language-Tuned Global Search Header */}
      <section className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <Globe size={14} aria-hidden="true" />
              <span>AXIAR Spotify-Grade Search</span>
            </div>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              What do you want to play?
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenLanguagePicker && (
              <button
                type="button"
                onClick={onOpenLanguagePicker}
                className="axiar-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors cursor-pointer"
              >
                <Globe size={12} aria-hidden="true" />
                <span>
                  {preferredLanguages.length > 0
                    ? `Priority: ${formatLanguageNames(preferredLanguages)}`
                    : 'Set Music Languages'}
                </span>
              </button>
            )}
            <span className="text-xs text-[var(--text-muted)]">
              {spotifyConnected
                ? 'Songs · Artists · Albums · Spotify & Curated'
                : 'Songs · Artists · Albums · 15 Curated Mixes'}
            </span>
          </div>
        </div>

        <div className="relative flex items-center">
          <Search
            size={18}
            className="absolute left-4 text-[var(--accent)] pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={
              preferredLanguages.length > 0
                ? `Search ${formatLanguageNames(preferredLanguages)} songs, artists, albums, or playlists...`
                : 'Search songs, artists, albums, moods, Hindi, Punjabi, Haryanvi, English...'
            }
            aria-label="Global song search"
            className="w-full h-12 pl-12 pr-12 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm sm:text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
          {loading ? (
            <Loader2
              size={18}
              className="absolute right-4 text-[var(--accent)] animate-spin"
              aria-hidden="true"
            />
          ) : (
            query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear global search"
                className="absolute right-3 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )
          )}
        </div>

        {/* Dynamic Language-Tailored Quick Discovery Picks */}
        <div className="flex flex-wrap items-center gap-2">
          {quickPicks.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setActiveTab('all');
                onQueryChange(item.query);
              }}
              className={`axiar-press min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                trimmedQuery.toLowerCase() === item.query.toLowerCase()
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)] font-semibold'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Spotify-Style Multi-Tab Result Filter Bar */}
        {trimmedQuery.length >= 2 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`axiar-press min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 border ${
                    selected
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)] shadow-md'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && tab.count > 0 && (
                    <span
                      className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full ${
                        selected ? 'bg-black/20' : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Empty Search Landing: Recent Searches + Spotify-Style "Browse All" Grid */}
      {!trimmedQuery ? (
        <div className="space-y-6">
          {recentSearches.length > 0 && (
            <section className="rounded-2xl nomus-surface border p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Recent Searches
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setRecentSearches([]);
                    try {
                      localStorage.removeItem('axiar_v7_recent_searches');
                    } catch {
                      // Ignore
                    }
                  }}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setActiveTab('all');
                      onQueryChange(term);
                    }}
                    className="axiar-press px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Spotify-Style Browse All Colorful Category Tiles */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Browse All · Moods, Languages &amp; Curated Mixes
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Click any card to open its full AXIAR curated playlist instantly.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
                {SPOTIFY_BROWSE_CATEGORIES.length} collections
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {SPOTIFY_BROWSE_CATEGORIES.map((tile) => {
                const linkedPlaylist = tile.curatedPlaylistId
                  ? curatedPlaylists.find((p) => p.id === tile.curatedPlaylistId)
                  : undefined;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      if (linkedPlaylist) {
                        void openCuratedPlaylist(linkedPlaylist, false);
                      } else {
                        onQueryChange(tile.query);
                      }
                    }}
                    className={`axiar-press group relative h-28 sm:h-32 rounded-2xl bg-gradient-to-br ${tile.gradient} p-4 text-left text-white overflow-hidden shadow-lg border border-white/10 hover:scale-[1.015] transition-transform cursor-pointer`}
                  >
                    <div className="relative z-10 flex flex-col justify-between h-full">
                      <div>
                        <p className="font-display text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                          {tile.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/80 line-clamp-1">
                          {tile.subtitle}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/90">
                        <Play size={10} fill="currentColor" aria-hidden="true" />
                        Open Mix
                      </span>
                    </div>
                    <Disc3
                      size={74}
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-4 -bottom-4 text-white/15 group-hover:rotate-12 transition-transform duration-300"
                    />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-7">
          {/* ALL TAB: Spotify Top Result + Top 4 Songs */}
          {activeTab === 'all' && topResult && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="lg:col-span-5 rounded-2xl nomus-surface border border-[var(--border-strong)] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <TrackCover
                    src={topResult.coverUrl}
                    alt={`${topResult.title} cover`}
                    className="w-24 h-24 rounded-xl shrink-0 shadow-xl border border-[var(--border-subtle)]"
                    iconSize={32}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      <Sparkles size={11} aria-hidden="true" />
                      Top Result
                    </span>
                    <h3 className="font-display text-xl font-bold text-[var(--text-primary)] truncate">
                      {topResult.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onQueryChange(topResult.artist)}
                      className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] truncate block text-left cursor-pointer"
                    >
                      {topResult.artist}
                    </button>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {topResult.album} · {formatTime(topResult.durationSec)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onPlayTrack(topResult, combinedResults)}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-md"
                  >
                    <Play size={14} fill="currentColor" aria-hidden="true" />
                    Play Now
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => onAddToQueue(topResult)}
                    className="axiar-press min-h-[42px] px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} aria-hidden="true" />
                    Queue
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTrackIds.has(topResult.id)}
                    onClick={() => onToggleDownload(topResult)}
                    className={`axiar-press min-h-[42px] px-3.5 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      offlineTrackIds.has(topResult.id)
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                        : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {downloadingTrackIds.has(topResult.id) ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : offlineTrackIds.has(topResult.id) ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Download size={14} aria-hidden="true" />
                    )}
                    <span>
                      {downloadingTrackIds.has(topResult.id)
                        ? 'Saving...'
                        : offlineTrackIds.has(topResult.id)
                          ? 'Saved Offline'
                          : 'Download'}
                    </span>
                  </button>
                  {onOpenAlbum && matchingTopAlbum && (
                    <button
                      type="button"
                      onClick={() => onOpenAlbum(matchingTopAlbum)}
                      className="min-h-[42px] px-3.5 py-2 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Disc3 size={14} aria-hidden="true" />
                      Album
                    </button>
                  )}
                </div>
              </motion.div>

              <div className="lg:col-span-7 rounded-2xl nomus-surface border p-4 space-y-2">
                <div className="flex items-center justify-between px-2">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Songs
                  </h3>
                  {combinedResults.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('songs')}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Show all {combinedResults.length}
                    </button>
                  )}
                </div>
                <div className="space-y-0.5">
                  {combinedResults.slice(0, 4).map((track, idx) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={idx}
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.id)}
                      isDownloaded={offlineTrackIds.has(track.id)}
                      isDownloading={downloadingTrackIds.has(track.id)}
                      canDelete={false}
                      playlists={playlists}
                      onPlay={(t) => onPlayTrack(t, combinedResults)}
                      onToggleLike={onToggleLike}
                      onToggleDownload={onToggleDownload}
                      onAddToQueue={onAddToQueue}
                      onAddToPlaylist={onAddToPlaylist}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* ARTISTS SECTION (All tab preview OR full Artists tab) */}
          {(activeTab === 'all' || activeTab === 'artists') && derivedArtists.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Artists
                </h3>
                {activeTab === 'all' && derivedArtists.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('artists')}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    See all
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {(activeTab === 'all' ? derivedArtists.slice(0, 6) : derivedArtists).map((artist) => (
                  <button
                    key={artist.name}
                    type="button"
                    onClick={() => {
                      setActiveTab('all');
                      onQueryChange(artist.name);
                    }}
                    className="axiar-card-hover group rounded-2xl nomus-surface border p-3.5 text-center space-y-2.5 hover:border-[var(--accent)] cursor-pointer"
                  >
                    <div className="relative mx-auto w-24 h-24 rounded-full overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-lg">
                      {artist.coverUrl ? (
                        <img
                          src={artist.coverUrl}
                          alt={artist.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--text-muted)]">
                          <UserRound size={32} aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {artist.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">Artist</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* ALBUMS SECTION (All tab preview OR full Albums tab) */}
          {(activeTab === 'all' || activeTab === 'albums') && globalAlbums.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Albums
                </h3>
                {activeTab === 'all' && globalAlbums.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('albums')}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    See all {globalAlbums.length}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {(activeTab === 'all' ? globalAlbums.slice(0, 6) : globalAlbums).map((album) => (
                  <button
                    key={album.id}
                    type="button"
                    onClick={() => {
                      if (onOpenAlbum) {
                        onOpenAlbum(album);
                      } else {
                        onQueryChange(`${album.title} ${album.artist}`);
                      }
                    }}
                    className="axiar-card-hover group rounded-2xl nomus-surface border p-3 text-left space-y-2.5 hover:border-[var(--accent)] cursor-pointer"
                  >
                    <TrackCover
                      src={album.coverUrl}
                      alt={`${album.title} album cover`}
                      className="w-full aspect-square rounded-xl border border-[var(--border-subtle)] shadow-md"
                      iconSize={28}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {album.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {album.releaseYear ? `${album.releaseYear} · ` : ''}
                        {album.artist}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* PLAYLISTS SECTION (All tab preview OR full Playlists tab) */}
          {(activeTab === 'all' || activeTab === 'playlists') && totalPlaylistsCount > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Playlists &amp; Curated Mixes
                </h3>
                {activeTab === 'all' && totalPlaylistsCount > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('playlists')}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    See all {totalPlaylistsCount}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                {(activeTab === 'all' ? matchingCurated.slice(0, 5) : matchingCurated).map((pl) => (
                  <div
                    key={pl.id}
                    onClick={() => void openCuratedPlaylist(pl, false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void openCuratedPlaylist(pl, false);
                      }
                    }}
                    className="axiar-card-hover group rounded-2xl nomus-surface border p-3 text-left space-y-2.5 hover:border-[var(--accent)] cursor-pointer"
                  >
                    <div
                      className={`relative aspect-square rounded-xl bg-gradient-to-br ${pl.gradient} p-3 flex flex-col justify-between text-white overflow-hidden shadow-md`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-black/30 px-2 py-0.5 rounded w-fit">
                        {pl.badge}
                      </span>
                      <div>
                        <p className="font-display text-sm font-extrabold leading-tight line-clamp-2">
                          {pl.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Play ${pl.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void openCuratedPlaylist(pl, true);
                        }}
                        className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-white text-black shadow-lg flex items-center justify-center opacity-95 group-hover:scale-105 transition-transform cursor-pointer"
                      >
                        <Play size={14} fill="currentColor" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {pl.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                        {pl.subtitle}
                      </p>
                    </div>
                  </div>
                ))}

                {(activeTab === 'all'
                  ? matchingExternalPlaylists.slice(0, 3)
                  : matchingExternalPlaylists
                ).map((ext) => (
                  <button
                    key={ext.id}
                    type="button"
                    onClick={() => {
                      if (ext.tracks.length > 0) {
                        onPlayTrack(ext.tracks[0], ext.tracks);
                      }
                    }}
                    className="axiar-card-hover group rounded-2xl nomus-surface border p-3 text-left space-y-2.5 hover:border-[var(--accent)] cursor-pointer"
                  >
                    <TrackCover
                      src={ext.coverUrl}
                      alt={ext.title}
                      className="w-full aspect-square rounded-xl border border-[var(--border-subtle)]"
                      iconSize={28}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {ext.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                        <ListMusic size={11} aria-hidden="true" />
                        {ext.tracks.length} songs · {ext.source === 'spotify' ? 'Spotify' : 'Playlist'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* FULL SONGS LIST (All tab remaining songs OR full Songs tab) */}
          {((activeTab === 'all' && combinedResults.length > 4) || activeTab === 'songs') && (
            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)] px-1">
                {activeTab === 'songs'
                  ? `All Matching Songs (${combinedResults.length})`
                  : 'More Matching Songs'}
              </h3>
              <div className="rounded-2xl nomus-surface border p-2 sm:p-3 space-y-0.5">
                {(activeTab === 'songs' ? combinedResults : combinedResults.slice(4)).map(
                  (track, idx) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={activeTab === 'songs' ? idx : idx + 4}
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.id)}
                      isDownloaded={offlineTrackIds.has(track.id)}
                      isDownloading={downloadingTrackIds.has(track.id)}
                      canDelete={false}
                      playlists={playlists}
                      onPlay={(t) => onPlayTrack(t, combinedResults)}
                      onToggleLike={onToggleLike}
                      onToggleDownload={onToggleDownload}
                      onAddToQueue={onAddToQueue}
                      onAddToPlaylist={onAddToPlaylist}
                    />
                  )
                )}
              </div>
            </section>
          )}

          {/* Empty State per Tab */}
          {!loading &&
            ((activeTab === 'all' && combinedResults.length === 0 && globalAlbums.length === 0) ||
              (activeTab === 'songs' && combinedResults.length === 0) ||
              (activeTab === 'artists' && derivedArtists.length === 0) ||
              (activeTab === 'albums' && globalAlbums.length === 0) ||
              (activeTab === 'playlists' && totalPlaylistsCount === 0)) && (
              <div className="rounded-2xl nomus-surface border p-8 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No {activeTab === 'all' ? 'results' : activeTab} found for &ldquo;{trimmedQuery}&rdquo;
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Try another song title, artist name, mood (like gym, lofi, romantic), or switch tabs above.
                </p>
              </div>
            )}
        </div>
      )}
    </div>
  );
};
