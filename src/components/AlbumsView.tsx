import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Clock3,
  Disc3,
  Globe,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  UserRound,
  X,
} from 'lucide-react';
import type { SpotifySyncController } from '../hooks/useSpotifySync';
import type { AlbumCollection, ImportedExternalPlaylist, Track, UserPlaylist } from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import {
  getSearchStorefrontForLanguages,
  type MusicLanguageId,
} from '../utils/languageConfig';
import { formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';
import { TrackRow } from './TrackRow';

const CLIENT_ALBUM_CACHE = new Map<string, { albums: AlbumCollection[]; cachedAt: number }>();

type AlbumsTab = 'global' | 'library' | 'artists';

interface ArtistGroup {
  name: string;
  avatarUrl: string;
  genres: string[];
  tracks: Track[];
  albums: AlbumCollection[];
}

interface AlbumsViewProps {
  allTracks: Track[];
  hostPlaylists: ImportedExternalPlaylist[];
  externalPlaylists: ImportedExternalPlaylist[];
  spotify: SpotifySyncController;
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  offlineTrackIds: Set<string>;
  downloadingTrackIds: Set<string>;
  playlists: UserPlaylist[];
  preferredLanguages?: MusicLanguageId[];
  initialFocusAlbum?: { title: string; artist?: string } | null;
  onConsumeFocusAlbum?: () => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
  onToast?: (msg: string) => void;
}

const WORLD_ALBUM_CHIPS = [
  'Bollywood Hits',
  'Arijit Singh',
  'Sajid-Wajid',
  'Pritam',
  'The Weeknd',
  'Diljit Dosanjh',
  'AP Dhillon',
  'Karan Aujla',
  'A.R. Rahman',
  'Taylor Swift',
  'Travis Scott',
  'Billie Eilish',
  'Coldplay',
  'Vishal-Shekhar',
  'Metro Boomin',
  'Daft Punk',
  'Anime OST',
];

function formatAlbumDurationLong(tracks: Track[]): string {
  const totalSec = tracks.reduce((sum, t) => sum + Math.max(0, t.durationSec || 0), 0);
  if (totalSec <= 0) return '';
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${mins} min ${secs} sec`;
}

function formatFullReleaseDate(iso?: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 4);
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  allTracks,
  hostPlaylists,
  externalPlaylists,
  spotify,
  currentTrack,
  isPlaying,
  likedIds,
  offlineTrackIds,
  downloadingTrackIds,
  playlists,
  preferredLanguages = [],
  initialFocusAlbum = null,
  onConsumeFocusAlbum,
  onPlayTrack,
  onToggleLike,
  onToggleDownload,
  onAddToQueue,
  onAddToPlaylist,
  onToast,
}) => {
  const [tab, setTab] = useState<AlbumsTab>('global');
  const [searchInput, setSearchInput] = useState('');
  const [activeWorldChip, setActiveWorldChip] = useState('Bollywood Hits');
  const [globalAlbums, setGlobalAlbums] = useState<AlbumCollection[]>([]);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [selectedAlbum, setSelectedAlbum] = useState<AlbumCollection | null>(null);
  const [loadingAlbumTracks, setLoadingAlbumTracks] = useState(false);
  const [moreByArtist, setMoreByArtist] = useState<AlbumCollection[]>([]);
  const [loadingMoreByArtist, setLoadingMoreByArtist] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);

  // Build deduplicated local + Spotify Saved Albums collection
  const localAlbums = useMemo<AlbumCollection[]>(() => {
    const map = new Map<string, AlbumCollection>();

    for (const spAlb of spotify.savedAlbums || []) {
      const key = `${spAlb.title.toLowerCase().trim()}::${spAlb.artist.toLowerCase().trim()}`;
      map.set(key, {
        id: spAlb.id,
        title: spAlb.title,
        artist: spAlb.artist,
        coverUrl: spAlb.coverUrl || spAlb.tracks[0]?.coverUrl || '',
        releaseYear: spAlb.releaseDate ? spAlb.releaseDate.slice(0, 4) : undefined,
        releaseDate: spAlb.releaseDate,
        genre: spAlb.tracks[0]?.genre || 'Pop',
        trackCount: Math.max(spAlb.totalTracks, spAlb.tracks.length),
        source: 'spotify',
        sourceUrl: spAlb.sourceUrl,
        tracks: spAlb.tracks,
      });
    }

    const combinedTracks: Track[] = [
      ...allTracks,
      ...hostPlaylists.flatMap((p) => p.tracks),
      ...externalPlaylists.flatMap((p) => p.tracks),
    ];
    const seenTrackIds = new Set<string>();

    for (const track of combinedTracks) {
      if (!track || seenTrackIds.has(track.id)) continue;
      seenTrackIds.add(track.id);

      const albumTitle = (track.album || '').trim();
      if (!albumTitle || /^(single|youtube music|shared in chat|unknown album)$/i.test(albumTitle)) {
        continue;
      }
      const primaryArtist =
        (track.artist || 'Unknown Artist').split(/[,&]|feat\.|ft\./i)[0].trim() || track.artist;
      const key = `${albumTitle.toLowerCase()}::${primaryArtist.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        if (
          !existing.tracks.some(
            (t) =>
              t.id === track.id ||
              (t.title.toLowerCase() === track.title.toLowerCase() &&
                t.artist.toLowerCase() === track.artist.toLowerCase())
          )
        ) {
          existing.tracks = [...existing.tracks, track];
          existing.trackCount = Math.max(existing.trackCount, existing.tracks.length);
        }
        if (!existing.coverUrl && track.coverUrl) existing.coverUrl = track.coverUrl;
      } else {
        map.set(key, {
          id: `alb_loc_${encodeURIComponent(key).slice(0, 48)}`,
          title: albumTitle,
          artist: primaryArtist,
          coverUrl: track.coverUrl || '',
          genre: track.genre || 'Pop',
          trackCount: 1,
          source:
            track.externalSource === 'spotify'
              ? 'spotify'
              : track.audioType === 'chunks' || track.audioType === 'url'
                ? 'host'
                : 'library',
          tracks: [track],
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.tracks.length !== a.tracks.length) return b.tracks.length - a.tracks.length;
      return a.title.localeCompare(b.title);
    });
  }, [allTracks, hostPlaylists, externalPlaylists, spotify.savedAlbums]);

  const artists = useMemo<ArtistGroup[]>(() => {
    const map = new Map<string, ArtistGroup>();

    for (const spArt of spotify.topArtists || []) {
      const key = spArt.name.toLowerCase().trim();
      map.set(key, {
        name: spArt.name,
        avatarUrl: spArt.avatarUrl || '',
        genres: spArt.genres || [],
        tracks: [],
        albums: [],
      });
    }

    for (const track of allTracks) {
      const primary = (track.artist || '').split(/[,&]|feat\.|ft\./i)[0].trim();
      if (!primary || /^(unknown artist|youtube music)$/i.test(primary)) continue;
      const key = primary.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        if (!existing.tracks.some((t) => t.id === track.id)) existing.tracks.push(track);
        if (!existing.avatarUrl && track.coverUrl) existing.avatarUrl = track.coverUrl;
      } else {
        map.set(key, {
          name: primary,
          avatarUrl: track.coverUrl || '',
          genres: track.genre ? [track.genre] : [],
          tracks: [track],
          albums: [],
        });
      }
    }

    for (const alb of localAlbums) {
      const key = alb.artist.toLowerCase().trim();
      const group = map.get(key);
      if (group && !group.albums.some((a) => a.id === alb.id)) {
        group.albums.push(alb);
        if (!group.avatarUrl && alb.coverUrl) group.avatarUrl = alb.coverUrl;
      }
    }

    return Array.from(map.values())
      .filter((a) => a.tracks.length > 0 || a.albums.length > 0 || a.avatarUrl)
      .sort(
        (a, b) => b.tracks.length + b.albums.length * 2 - (a.tracks.length + a.albums.length * 2)
      );
  }, [allTracks, localAlbums, spotify.topArtists]);

  const langParam = preferredLanguages.join(',');

  const fetchAlbumsByQuery = useCallback(
    async (queryText: string): Promise<AlbumCollection[]> => {
      const q = queryText.trim();
      if (q.length < 2) return [];
      const cacheKey = `${langParam || 'default'}::${q.toLowerCase()}`;
      const cached = CLIENT_ALBUM_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < 10 * 60 * 1000) {
        return cached.albums;
      }

      try {
        const params = new URLSearchParams({ q });
        if (langParam) params.set('languages', langParam);
        const resp = await fetch(resolveApiUrl(`/api/music/albums?${params.toString()}`));
        const data = (await resp.json().catch(() => ({}))) as { albums?: AlbumCollection[] };
        if (resp.ok && Array.isArray(data.albums) && data.albums.length > 0) {
          CLIENT_ALBUM_CACHE.set(cacheKey, { albums: data.albums, cachedAt: Date.now() });
          return data.albums;
        }
        const storefront = getSearchStorefrontForLanguages(preferredLanguages);
        const direct = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=${encodeURIComponent(storefront)}&media=music&entity=album&limit=24`
        );
        if (direct.ok) {
          const raw = (await direct.json()) as {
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
          const mapped = (raw.results || [])
            .filter((x) => x.collectionId && x.collectionName)
            .map((x) => ({
              id: `alb_it_${x.collectionId}`,
              externalAlbumId: String(x.collectionId),
              title: x.collectionName || 'Album',
              artist: x.artistName || 'Artist',
              coverUrl: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
              releaseYear: x.releaseDate ? x.releaseDate.slice(0, 4) : undefined,
              releaseDate: x.releaseDate,
              genre: x.primaryGenreName || 'Pop',
              trackCount: Math.max(1, Number(x.trackCount) || 1),
              source: 'global' as const,
              sourceUrl: x.collectionViewUrl || undefined,
              tracks: [],
            }));
          CLIENT_ALBUM_CACHE.set(cacheKey, { albums: mapped, cachedAt: Date.now() });
          return mapped;
        }
      } catch {
        // Ignore network errors
      }
      return [];
    },
    [langParam]
  );

  const searchGlobalAlbums = useCallback(
    async (queryText: string) => {
      const q = queryText.trim();
      if (q.length < 2) return;
      setGlobalLoading(true);
      try {
        const results = await fetchAlbumsByQuery(q);
        setGlobalAlbums(results);
      } finally {
        setGlobalLoading(false);
      }
    },
    [fetchAlbumsByQuery]
  );

  const loadArtistDiscography = useCallback(
    async (artistName: string, excludeAlbumId: string) => {
      const cleanArtist = artistName.split(/[,&]|feat\.|ft\./i)[0]?.trim() || artistName.trim();
      if (!cleanArtist || /^(various artists|unknown artist)$/i.test(cleanArtist)) {
        setMoreByArtist([]);
        return;
      }
      setLoadingMoreByArtist(true);
      try {
        const found = await fetchAlbumsByQuery(cleanArtist);
        setMoreByArtist(found.filter((a) => a.id !== excludeAlbumId).slice(0, 12));
      } finally {
        setLoadingMoreByArtist(false);
      }
    },
    [fetchAlbumsByQuery]
  );

  const openAlbumDetail = useCallback(
    async (album: AlbumCollection) => {
      setSelectedArtistName(null);
      setSelectedAlbum(album);
      setMoreByArtist(album.moreByArtist || []);
      setCopiedLink(false);

      const expectedCount = Math.max(1, album.trackCount || 0);
      const needsTrackLookup =
        album.tracks.length === 0 ||
        (album.tracks.length < expectedCount && expectedCount <= 40);

      if (!needsTrackLookup && album.moreByArtist && album.moreByArtist.length > 0) {
        return;
      }

      setLoadingAlbumTracks(album.tracks.length === 0);
      try {
        const params = new URLSearchParams();
        if (album.externalAlbumId) params.set('id', album.externalAlbumId);
        if (album.title) params.set('title', album.title);
        if (album.artist) params.set('artist', album.artist);
        const resp = await fetch(resolveApiUrl(`/api/music/album-tracks?${params.toString()}`));
        const data = (await resp.json().catch(() => ({}))) as {
          album?: AlbumCollection;
          tracks?: Track[];
          moreByArtist?: AlbumCollection[];
        };
        if (resp.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
          const disc = data.moreByArtist || data.album?.moreByArtist || [];
          setSelectedAlbum((prev) =>
            prev && prev.id === album.id
              ? {
                  ...prev,
                  externalAlbumId: data.album?.externalAlbumId || prev.externalAlbumId,
                  tracks: data.tracks!,
                  trackCount: Math.max(prev.trackCount || 0, data.tracks!.length),
                  coverUrl: data.album?.coverUrl || prev.coverUrl,
                  releaseYear: data.album?.releaseYear || prev.releaseYear,
                  releaseDate: data.album?.releaseDate || prev.releaseDate,
                  copyright: data.album?.copyright || prev.copyright,
                  moreByArtist: disc,
                }
              : prev
          );
          if (disc.length > 0) {
            setMoreByArtist(disc);
          } else if (album.artist) {
            void loadArtistDiscography(album.artist, album.id);
          }
          return;
        }
        if (album.artist) {
          void loadArtistDiscography(album.artist, album.id);
        }
      } catch {
        if (album.artist) {
          void loadArtistDiscography(album.artist, album.id);
        }
      } finally {
        setLoadingAlbumTracks(false);
      }
    },
    [loadArtistDiscography]
  );

  // Load initial global albums automatically on mount so World Albums are always populated
  useEffect(() => {
    if (globalAlbums.length === 0 && !globalLoading) {
      void searchGlobalAlbums(searchInput.trim() || activeWorldChip);
    }
  }, [globalAlbums.length, globalLoading, searchGlobalAlbums, searchInput, activeWorldChip]);

  // Handle deep-link from clicking an album name on Discover / TrackRow / NowPlayingSheet
  useEffect(() => {
    if (!initialFocusAlbum) return;
    const targetTitle = initialFocusAlbum.title.trim().toLowerCase();
    const matchedLocal = localAlbums.find(
      (a) =>
        a.title.toLowerCase() === targetTitle ||
        (a.title.toLowerCase().includes(targetTitle) &&
          (!initialFocusAlbum.artist ||
            a.artist
              .toLowerCase()
              .includes(initialFocusAlbum.artist.toLowerCase().split(',')[0].trim())))
    );
    if (matchedLocal && matchedLocal.tracks.length > 1) {
      void openAlbumDetail(matchedLocal);
    } else {
      const q = `${initialFocusAlbum.title} ${initialFocusAlbum.artist || ''}`.trim();
      setSearchInput(q);
      setTab('global');
      setSelectedAlbum(null);
      void (async () => {
        setGlobalLoading(true);
        const results = await fetchAlbumsByQuery(q);
        setGlobalAlbums(results);
        setGlobalLoading(false);
        if (results.length > 0) {
          void openAlbumDetail(results[0]);
        }
      })();
    }
    onConsumeFocusAlbum?.();
  }, [initialFocusAlbum, localAlbums, openAlbumDetail, fetchAlbumsByQuery, onConsumeFocusAlbum]);

  const filteredLocalAlbums = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return localAlbums;
    return localAlbums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.artist.toLowerCase().includes(q) ||
        a.genre.toLowerCase().includes(q)
    );
  }, [localAlbums, searchInput]);

  const filteredArtists = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return artists;
    return artists.filter((a) => a.name.toLowerCase().includes(q));
  }, [artists, searchInput]);

  const activeArtistGroup = useMemo(
    () => (selectedArtistName ? artists.find((a) => a.name === selectedArtistName) || null : null),
    [artists, selectedArtistName]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length >= 2) {
      setTab('global');
      setSelectedAlbum(null);
      setSelectedArtistName(null);
      setActiveWorldChip('');
      void searchGlobalAlbums(searchInput);
    }
  };

  const handleShufflePlayAlbum = (tracks: Track[]) => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    onPlayTrack(shuffled[0], shuffled);
  };

  const handleCopyAlbumLink = (album: AlbumCollection) => {
    const shareText = album.sourceUrl || `${album.title} — ${album.artist} on AXIAR`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    setCopiedLink(true);
    onToast?.('Link copied to clipboard');
    window.setTimeout(() => setCopiedLink(false), 2400);
  };

  // ============================================================================
  // SPOTIFY-STYLE IMMERSIVE ALBUM DETAIL VIEW
  // ============================================================================
  if (selectedAlbum) {
    const albumTracks = selectedAlbum.tracks;
    const isAlbumPlaying =
      isPlaying && currentTrack !== null && albumTracks.some((t) => t.id === currentTrack.id);
    const allLiked =
      albumTracks.length > 0 && albumTracks.every((t) => likedIds.has(t.id));
    const fullReleaseDate = formatFullReleaseDate(selectedAlbum.releaseDate);
    const runtimeLabel = formatAlbumDurationLong(albumTracks);
    const primaryArtistName =
      selectedAlbum.artist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || selectedAlbum.artist;

    return (
      <div className="space-y-7 pb-12">
        {/* Top Back Navigation */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedAlbum(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Albums
          </button>
          <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
            {selectedAlbum.source === 'spotify'
              ? 'Spotify Synced Album'
              : selectedAlbum.source === 'global'
                ? 'Global Catalog'
                : 'Library Album'}
          </span>
        </div>

        {/* Immersive Spotify-Inspired Album Container (Ambient Hero + Action Row + Clean Track Table) */}
        <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {/* Ambient Color Gradient Hero Header */}
          <section
            className="relative px-5 pt-7 pb-6 sm:px-8 sm:pt-9 sm:pb-7"
            style={{
              background:
                'linear-gradient(180deg, color-mix(in srgb, var(--accent) 42%, #0c0d12) 0%, color-mix(in srgb, var(--accent) 16%, var(--bg-surface)) 72%, var(--bg-surface) 100%)',
            }}
          >
            <div className="flex flex-col sm:flex-row items-start sm:items-end gap-5 sm:gap-7">
              <div className="w-40 h-40 sm:w-52 sm:h-52 rounded-lg overflow-hidden shadow-2xl shrink-0 bg-[var(--bg-elevated)] ring-1 ring-white/15">
                <TrackCover
                  src={selectedAlbum.coverUrl}
                  alt={selectedAlbum.title}
                  className="w-full h-full rounded-lg"
                  iconSize={52}
                />
              </div>

              <div className="min-w-0 flex-1 space-y-2.5 pb-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-primary)]/85">
                  Album
                </p>
                <h2 className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[var(--text-primary)] leading-[1.04] break-words">
                  {selectedAlbum.title}
                </h2>
                <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAlbum(null);
                      setSearchInput(primaryArtistName);
                      setTab('global');
                      void searchGlobalAlbums(primaryArtistName);
                    }}
                    className="font-bold text-[var(--text-primary)] hover:underline cursor-pointer"
                  >
                    {selectedAlbum.artist}
                  </button>
                  {selectedAlbum.releaseYear && (
                    <>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="font-mono-tabular">{selectedAlbum.releaseYear}</span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="font-mono-tabular">
                    {albumTracks.length || selectedAlbum.trackCount}{' '}
                    {(albumTracks.length || selectedAlbum.trackCount) === 1 ? 'song' : 'songs'}
                    {runtimeLabel ? `, ${runtimeLabel}` : ''}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Spotify-Style Action Bar */}
          <div className="px-5 py-4 sm:px-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                disabled={albumTracks.length === 0}
                onClick={() => albumTracks[0] && onPlayTrack(albumTracks[0], albumTracks)}
                aria-label={isAlbumPlaying ? 'Playing album' : `Play ${selectedAlbum.title}`}
                className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-[var(--accent-contrast)] flex items-center justify-center shadow-lg transition-colors cursor-pointer"
              >
                {isAlbumPlaying ? (
                  <Pause size={22} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={22} fill="currentColor" className="translate-x-[1.5px]" aria-hidden="true" />
                )}
              </motion.button>

              <button
                type="button"
                disabled={albumTracks.length === 0}
                onClick={() => handleShufflePlayAlbum(albumTracks)}
                title="Shuffle play album"
                aria-label="Shuffle play album"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Shuffle size={19} aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={albumTracks.length === 0}
                onClick={() => {
                  albumTracks.forEach((t) => {
                    if (!likedIds.has(t.id)) onToggleLike(t);
                  });
                  onToast?.(`Saved ${albumTracks.length} songs from "${selectedAlbum.title}" to Liked Songs`);
                }}
                title={allLiked ? 'All songs saved to Liked Songs' : 'Save album to Liked Songs'}
                aria-label="Save album to Liked Songs"
                className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
                  allLiked
                    ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {allLiked ? <Heart size={19} fill="currentColor" aria-hidden="true" /> : <Plus size={20} aria-hidden="true" />}
              </button>

              <button
                type="button"
                disabled={albumTracks.length === 0}
                onClick={() => {
                  albumTracks.forEach((t) => onAddToQueue(t));
                  onToast?.(`Added ${albumTracks.length} tracks to Up Next queue`);
                }}
                title="Add entire album to Queue"
                aria-label="Add entire album to Queue"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ListPlus size={19} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleCopyAlbumLink(selectedAlbum)}
                title="Copy album share link"
                aria-label="Copy album share link"
                className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <Check size={18} className="text-emerald-400" aria-hidden="true" />
                ) : (
                  <Share2 size={18} aria-hidden="true" />
                )}
              </button>
            </div>

            {copiedLink && (
              <span className="text-xs font-medium text-[var(--accent)]">
                Link copied to clipboard
              </span>
            )}
          </div>

          {/* Crisp Tracklist Header (# | Title | Duration) */}
          <div className="px-5 sm:px-8 pb-5">
            {albumTracks.length > 0 && (
              <div className="grid grid-cols-[28px_1fr_auto] items-center gap-3 px-3 pb-2.5 mb-1 border-b border-[var(--border-subtle)] text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <span className="text-center">#</span>
                <span>Title</span>
                <span className="pr-14 flex items-center justify-end" aria-label="Duration">
                  <Clock3 size={13} aria-hidden="true" />
                </span>
              </div>
            )}

            {loadingAlbumTracks ? (
              <div className="py-14 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                Loading full album tracklist...
              </div>
            ) : albumTracks.length === 0 ? (
              <div className="py-12 text-center space-y-2.5">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Full tracklist is ready to look up globally.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const q = `${selectedAlbum.title} ${selectedAlbum.artist}`.trim();
                    setSelectedAlbum(null);
                    setSearchInput(q);
                    setTab('global');
                    void searchGlobalAlbums(q);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold cursor-pointer"
                >
                  Find Full Album Worldwide
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                {albumTracks.map((track, idx) => (
                  <TrackRow
                    key={`${selectedAlbum.id}-${track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isActive={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isLiked={likedIds.has(track.id)}
                    isDownloaded={offlineTrackIds.has(track.id)}
                    isDownloading={downloadingTrackIds.has(track.id)}
                    canDelete={false}
                    playlists={playlists}
                    onPlay={(t) => onPlayTrack(t, albumTracks)}
                    onToggleLike={onToggleLike}
                    onToggleDownload={onToggleDownload}
                    onAddToQueue={onAddToQueue}
                    onAddToPlaylist={onAddToPlaylist}
                  />
                ))}
              </div>
            )}

            {/* Release Date & Copyright Footer (Spotify-style) */}
            {(fullReleaseDate || selectedAlbum.copyright || selectedAlbum.releaseYear) && (
              <footer className="mt-7 pt-4 border-t border-[var(--border-subtle)] space-y-0.5 text-[11px] text-[var(--text-muted)]">
                <p className="font-medium text-[var(--text-secondary)]">
                  {fullReleaseDate || selectedAlbum.releaseYear}
                </p>
                {selectedAlbum.copyright && <p>{selectedAlbum.copyright}</p>}
              </footer>
            )}
          </div>
        </div>

        {/* "More by [Artist]" Horizontal Discography Shelf */}
        {(loadingMoreByArtist || moreByArtist.length > 0) && (
          <section className="space-y-3.5" aria-labelledby="more-by-artist-heading">
            <div className="flex items-baseline justify-between gap-3">
              <h3
                id="more-by-artist-heading"
                className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]"
              >
                More by {primaryArtistName}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum(null);
                  setSearchInput(primaryArtistName);
                  setTab('global');
                  void searchGlobalAlbums(primaryArtistName);
                }}
                className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
              >
                See discography
              </button>
            </div>

            {loadingMoreByArtist ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-6">
                <Loader2 size={14} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                Loading discography...
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {moreByArtist.slice(0, 12).map((alb) => (
                  <motion.button
                    key={alb.id}
                    type="button"
                    whileHover={{ y: -3 }}
                    onClick={() => void openAlbumDetail(alb)}
                    className="group text-left rounded-xl p-2.5 nomus-surface border hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                      <TrackCover
                        src={alb.coverUrl}
                        alt={alb.title}
                        className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                        iconSize={26}
                      />
                      <span className="absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all">
                        <Play size={14} fill="currentColor" className="translate-x-[1px]" />
                      </span>
                    </div>
                    <p className="mt-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                      {alb.title}
                    </p>
                    <p className="mt-0.5 text-[11px] font-mono-tabular text-[var(--text-muted)] truncate">
                      {alb.releaseYear || 'Album'} · {alb.trackCount} {alb.trackCount === 1 ? 'song' : 'songs'}
                    </p>
                  </motion.button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // ============================================================================
  // ARTIST DETAIL VIEW
  // ============================================================================
  if (activeArtistGroup) {
    return (
      <div className="space-y-6 pb-10">
        <button
          type="button"
          onClick={() => setSelectedArtistName(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Back to Artists
        </button>

        <section
          className="rounded-2xl border border-[var(--border-subtle)] p-5 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center gap-5"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--accent) 30%, #0b0d13) 0%, var(--bg-surface) 100%)',
          }}
        >
          <TrackCover
            src={activeArtistGroup.avatarUrl}
            alt={activeArtistGroup.name}
            className="w-28 h-28 sm:w-36 sm:h-36 rounded-full shrink-0 border border-white/15 shadow-xl"
            iconSize={38}
          />
          <div className="min-w-0 flex-1 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
              Artist
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {activeArtistGroup.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] font-mono-tabular">
              {activeArtistGroup.tracks.length} songs · {activeArtistGroup.albums.length} albums in your catalog
              {activeArtistGroup.genres.length > 0 ? ` · ${activeArtistGroup.genres.slice(0, 2).join(', ')}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {activeArtistGroup.tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(activeArtistGroup.tracks[0], activeArtistGroup.tracks)}
                  className="min-h-[40px] px-5 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play size={14} fill="currentColor" aria-hidden="true" />
                  Play Top Tracks
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const name = activeArtistGroup.name;
                  setSelectedArtistName(null);
                  setSearchInput(name);
                  setTab('global');
                  void searchGlobalAlbums(name);
                }}
                className="min-h-[40px] px-4 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Globe size={14} className="text-[var(--accent)]" aria-hidden="true" />
                Explore Full Discography
              </button>
            </div>
          </div>
        </section>

        {activeArtistGroup.albums.length > 0 && (
          <section className="space-y-3">
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">Albums</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {activeArtistGroup.albums.map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => void openAlbumDetail(alb)}
                  className="group text-left rounded-xl p-2.5 nomus-surface border hover:border-[var(--accent)] transition-colors cursor-pointer"
                >
                  <div className="aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                    <TrackCover src={alb.coverUrl} alt={alb.title} className="w-full h-full rounded-lg" iconSize={26} />
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] truncate">{alb.title}</p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                    {alb.tracks.length} {alb.tracks.length === 1 ? 'song' : 'songs'}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {activeArtistGroup.tracks.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">Tracks</h3>
            <div className="rounded-2xl nomus-surface border p-2.5 space-y-0.5">
              {activeArtistGroup.tracks.map((track, idx) => (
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
                  onPlay={(t) => onPlayTrack(t, activeArtistGroup.tracks)}
                  onToggleLike={onToggleLike}
                  onToggleDownload={onToggleDownload}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ============================================================================
  // MAIN WORLD ALBUMS & ARTISTS EXPLORER
  // ============================================================================
  return (
    <div className="space-y-6 pb-10">
      <section className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)] inline-flex items-center gap-1.5">
              <Disc3 size={14} aria-hidden="true" />
              Global Albums &amp; Discographies
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Every Album Worldwide, Built In
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Search any album or artist on Earth — Bollywood, Punjabi, Pop, Hip-Hop, Anime, Rock — open full tracklists, copyrights, and artist discographies.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Albums browser tabs"
            className="inline-flex p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] gap-1 self-start"
          >
            {[
              { id: 'global' as const, label: 'World Albums', icon: <Globe size={14} aria-hidden="true" /> },
              { id: 'library' as const, label: `Your Albums (${localAlbums.length})`, icon: <Disc3 size={14} aria-hidden="true" /> },
              { id: 'artists' as const, label: `Artists (${artists.length})`, icon: <UserRound size={14} aria-hidden="true" /> },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  tab === t.id
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any album worldwide (e.g. Main Tera Hero, Aashiqui 2, After Hours, Moosetape, Animal)..."
              aria-label="Search albums and artists"
              className="w-full h-11 pl-10 pr-9 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear album search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
          >
            Search Worldwide
          </button>
        </form>

        {tab === 'global' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {WORLD_ALBUM_CHIPS.map((q) => {
              const active = activeWorldChip === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setActiveWorldChip(q);
                    setSearchInput(q);
                    void searchGlobalAlbums(q);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {q}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* TAB 1: WORLD ALBUMS (GLOBAL BUILT-IN CATALOG) */}
      {tab === 'global' && (
        globalLoading ? (
          <div className="rounded-2xl nomus-surface border p-14 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
            Loading global album catalog...
          </div>
        ) : globalAlbums.length === 0 ? (
          <div className="rounded-2xl nomus-surface border p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--text-primary)]">No global albums found</p>
            <p className="text-xs text-[var(--text-muted)]">
              Try searching any album or artist like &ldquo;Main Tera Hero&rdquo;, &ldquo;Aashiqui 2&rdquo;, or &ldquo;Starboy&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {globalAlbums.map((alb) => (
              <motion.button
                key={alb.id}
                type="button"
                whileHover={{ y: -3 }}
                onClick={() => void openAlbumDetail(alb)}
                className="group text-left rounded-xl p-3 nomus-surface border hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="relative aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                  <TrackCover
                    src={alb.coverUrl}
                    alt={alb.title}
                    className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                    iconSize={28}
                  />
                  <span className="absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all">
                    <Play size={14} fill="currentColor" className="translate-x-[1px]" />
                  </span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] truncate">
                  {alb.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">{alb.artist}</p>
                <p className="mt-1 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {alb.trackCount} {alb.trackCount === 1 ? 'song' : 'songs'}
                  {alb.releaseYear ? ` · ${alb.releaseYear}` : ''}
                </p>
              </motion.button>
            ))}
          </div>
        )
      )}

      {/* TAB 2: YOUR & SYNCED ALBUMS */}
      {tab === 'library' && (
        filteredLocalAlbums.length === 0 ? (
          <div className="rounded-2xl nomus-surface border p-10 text-center space-y-3">
            <Disc3 size={28} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">No matching albums in your library</p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Switch to World Albums to stream any full album on Earth, or connect Spotify to auto-import your saved albums.
            </p>
            <button
              type="button"
              onClick={() => setTab('global')}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold cursor-pointer"
            >
              Browse World Albums
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {filteredLocalAlbums.map((alb) => (
              <motion.div
                key={alb.id}
                whileHover={{ y: -3 }}
                className="group rounded-xl p-3 nomus-surface border hover:border-[var(--border-strong)] transition-colors flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => void openAlbumDetail(alb)}
                  className="text-left flex-1 cursor-pointer"
                >
                  <div className="relative aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                    <TrackCover
                      src={alb.coverUrl}
                      alt={alb.title}
                      className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                      iconSize={28}
                    />
                    {alb.tracks.length > 0 && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Play ${alb.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayTrack(alb.tracks[0], alb.tracks);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onPlayTrack(alb.tracks[0], alb.tracks);
                          }
                        }}
                        className="absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all"
                      >
                        <Play size={14} fill="currentColor" className="translate-x-[1px]" />
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] truncate">
                    {alb.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">{alb.artist}</p>
                  <p className="mt-1 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    {alb.tracks.length} {alb.tracks.length === 1 ? 'song' : 'songs'}
                    {alb.releaseYear ? ` · ${alb.releaseYear}` : ''}
                    {alb.source === 'spotify' ? ' · Spotify' : ''}
                  </p>
                </button>
              </motion.div>
            ))}
          </div>
        )
      )}

      {/* TAB 3: ARTISTS */}
      {tab === 'artists' && (
        filteredArtists.length === 0 ? (
          <div className="rounded-2xl nomus-surface border p-10 text-center text-xs text-[var(--text-muted)]">
            No artists found for that filter.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {filteredArtists.map((art) => (
              <motion.button
                key={art.name}
                type="button"
                whileHover={{ y: -3 }}
                onClick={() => setSelectedArtistName(art.name)}
                className="group text-center rounded-xl p-4 nomus-surface border hover:border-[var(--accent)] transition-colors cursor-pointer flex flex-col items-center"
              >
                <TrackCover
                  src={art.avatarUrl}
                  alt={art.name}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border border-[var(--border-subtle)]"
                  iconSize={30}
                />
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)] truncate w-full">
                  {art.name}
                </p>
                <p className="mt-0.5 text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {art.tracks.length} {art.tracks.length === 1 ? 'track' : 'tracks'}
                  {art.albums.length > 0 ? ` · ${art.albums.length} albums` : ''}
                </p>
              </motion.button>
            ))}
          </div>
        )
      )}
    </div>
  );
};
