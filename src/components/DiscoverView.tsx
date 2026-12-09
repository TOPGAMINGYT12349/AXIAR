import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Disc3,
  Globe,
  Headphones,
  Link2,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SpotifySyncController } from '../hooks/useSpotifySync';
import {
  GENRES,
  type AlbumCollection,
  type Genre,
  type ImportedExternalPlaylist,
  type LocalProfile,
  type ThemeId,
  type Track,
  type UserPlaylist,
} from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import {
  buildCuratedPlaylists,
  CURATED_CATEGORY_LABELS,
  fetchCuratedPlaylistTracks,
  type CuratedCategory,
  type CuratedPlaylistSpec,
} from '../utils/curatedPlaylists';
import {
  CREATOR_LINKS,
  formatLanguageNames,
  type MusicLanguageId,
} from '../utils/languageConfig';
import { formatTime } from '../utils/playerState';
import { CreatorSocialBar } from './CreatorSocialBar';
import { ThemeArtworkBanner } from './ThemeArtworkBanner';
import { TrackCover } from './TrackCover';
import { TrackRow } from './TrackRow';

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

interface DiscoverViewProps {
  mode: 'discover' | 'community';
  user: User | null;
  localProfile?: LocalProfile | null;
  allTracks: Track[];
  cloudTracks: Track[];
  hostPlaylists: ImportedExternalPlaylist[];
  filteredTracks: Track[];
  featuredTrack: Track | null;
  selectedGenre: Genre | 'All';
  onSelectGenre: (genre: Genre | 'All') => void;
  searchQuery: string;
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  offlineTrackIds: Set<string>;
  downloadingTrackIds: Set<string>;
  playlists: UserPlaylist[];
  isAdmin: boolean;
  cloudLoading: boolean;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
  onDeleteTrack: (track: Track) => void;
  onDeleteHostPlaylist?: (playlistId: string) => void;
  onOpenUpload: () => void;
  spotify?: SpotifySyncController;
  theme?: ThemeId;
  preferredLanguages?: MusicLanguageId[];
  onOpenLanguagePicker?: () => void;
  onOpenThemes?: () => void;
  onNewSuggestions?: (summary: { count: number; reason: string }) => void;
  onToast?: (msg: string) => void;
  onOpenAlbum?: (albumTitle: string, artist?: string) => void;
  onOpenAlbumsView?: () => void;
  onOpenSpotifySync?: () => void;
  onSaveCuratedPlaylist?: (playlist: CuratedPlaylistSpec, tracks: Track[]) => void;
}

const FILTER_GENRES: (Genre | 'All')[] = [
  'All',
  'Electronic',
  'Lo-Fi',
  'House',
  'Ambient',
  'Indie',
  'R&B',
  'Hip-Hop',
  'Pop',
];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  mode,
  user,
  localProfile = null,
  allTracks,
  cloudTracks,
  hostPlaylists,
  filteredTracks,
  featuredTrack,
  selectedGenre,
  onSelectGenre,
  searchQuery,
  currentTrack,
  isPlaying,
  likedIds,
  offlineTrackIds,
  downloadingTrackIds,
  playlists,
  isAdmin,
  cloudLoading,
  onPlayTrack,
  onToggleLike,
  onToggleDownload,
  onAddToQueue,
  onAddToPlaylist,
  onDeleteTrack,
  onDeleteHostPlaylist,
  onOpenUpload,
  spotify,
  theme = 'amoled-dark',
  preferredLanguages = [],
  onOpenLanguagePicker,
  onOpenThemes,
  onNewSuggestions,
  onToast,
  onOpenAlbum,
  onOpenAlbumsView,
  onOpenSpotifySync,
  onSaveCuratedPlaylist,
}) => {
  const [openedHostPlaylistId, setOpenedHostPlaylistId] = useState<string | null>(null);
  const [spotifyFeedTab, setSpotifyFeedTab] = useState<'liked' | 'recent' | 'top' | 'albums' | 'playlists'>('liked');
  const [recTracks, setRecTracks] = useState<Track[]>([]);
  const [recAlbums, setRecAlbums] = useState<AlbumCollection[]>([]);
  const [recReason, setRecReason] = useState<string>('');
  const [recLoading, setRecLoading] = useState(false);
  const [recSeed, setRecSeed] = useState(0);
  const [curatedCategory, setCuratedCategory] = useState<'all' | CuratedCategory>('all');
  const [activeCurated, setActiveCurated] = useState<CuratedPlaylistSpec | null>(null);
  const [curatedTracks, setCuratedTracks] = useState<Track[]>([]);
  const [curatedLoading, setCuratedLoading] = useState(false);
  const [playingCuratedId, setPlayingCuratedId] = useState<string | null>(null);

  const activeHeroTrack = featuredTrack ?? recTracks[0] ?? null;
  const isFeaturedActive = Boolean(activeHeroTrack && currentTrack?.id === activeHeroTrack.id);
  const visibleList =
    mode === 'community' ? filteredTracks.filter((t) => t.audioType !== 'builtin') : filteredTracks;
  const shelfTracks = allTracks.slice(0, 6);
  const openedHostPlaylist = hostPlaylists.find((p) => p.id === openedHostPlaylistId) ?? null;

  const hasSpotifyFeed = Boolean(
    spotify?.syncData &&
      ((spotify.syncData.likedTracks?.length || 0) > 0 ||
        (spotify.syncData.topTracks?.length || 0) > 0 ||
        (spotify.syncData.recentTracks?.length || 0) > 0 ||
        (spotify.syncData.playlists?.length || 0) > 0 ||
        (spotify.syncData.savedAlbums?.length || 0) > 0)
  );

  // Collect seed artists from Spotify synced top artists / liked songs / AXIAR liked songs for smart recommendations
  const seedArtistsKey = useMemo(() => {
    const seeds: string[] = [];
    const seen = new Set<string>();
    const addArtist = (raw?: string) => {
      const clean = (raw || '').split(/[,&]|feat\.|ft\./i)[0]?.trim();
      if (!clean || clean.length < 2 || /^(unknown artist|spotify artist|axiar|nomus studio)$/i.test(clean)) return;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        seeds.push(clean);
      }
    };
    for (const a of spotify?.topArtists || []) addArtist(a.name);
    for (const t of spotify?.syncData?.topTracks || []) addArtist(t.artist);
    for (const t of spotify?.syncData?.likedTracks || []) addArtist(t.artist);
    for (const t of allTracks) {
      if (likedIds.has(t.id)) addArtist(t.artist);
    }
    return seeds.slice(0, 8).join(',');
  }, [spotify?.topArtists, spotify?.syncData?.topTracks, spotify?.syncData?.likedTracks, allTracks, likedIds]);

  const languagesKey = useMemo(() => preferredLanguages.join(','), [preferredLanguages]);

  const curatedPlaylists = useMemo(
    () =>
      buildCuratedPlaylists({
        preferredLanguages,
        seedArtists: seedArtistsKey ? seedArtistsKey.split(',') : [],
        userName: user?.displayName || localProfile?.displayName || null,
      }),
    [languagesKey, seedArtistsKey, user?.displayName, localProfile?.displayName]
  );

  const visibleCuratedPlaylists = useMemo(
    () =>
      curatedCategory === 'all'
        ? curatedPlaylists
        : curatedPlaylists.filter((pl) => pl.category === curatedCategory),
    [curatedPlaylists, curatedCategory]
  );

  const handleOpenCurated = useCallback(
    async (pl: CuratedPlaylistSpec, autoPlay = false) => {
      setActiveCurated(pl);
      setCuratedLoading(true);
      if (autoPlay) setPlayingCuratedId(pl.id);
      try {
        const tracks = await fetchCuratedPlaylistTracks(pl, preferredLanguages, pl.targetCount || 24);
        setCuratedTracks(tracks);
        if (autoPlay && tracks.length > 0) {
          onPlayTrack(tracks[0], tracks);
        }
      } finally {
        setCuratedLoading(false);
        setPlayingCuratedId(null);
      }
    },
    [languagesKey, onPlayTrack]
  );

  const fetchRecommendations = useCallback(async (seedOffset: number, notifyOnLoad = false) => {
    setRecLoading(true);
    try {
      const params = new URLSearchParams();
      if (seedArtistsKey) params.set('artists', seedArtistsKey);
      if (languagesKey) params.set('languages', languagesKey);
      params.set('seed', String(seedOffset));
      params.set('limit', '18');
      const resp = await fetch(resolveApiUrl(`/api/music/recommendations?${params.toString()}`));
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as {
        recommendations?: Track[];
        recommendedAlbums?: AlbumCollection[];
        reason?: string;
      };
      if (Array.isArray(data.recommendations)) setRecTracks(data.recommendations);
      if (Array.isArray(data.recommendedAlbums)) setRecAlbums(data.recommendedAlbums);
      if (typeof data.reason === 'string') setRecReason(data.reason);
      if (notifyOnLoad && Array.isArray(data.recommendations) && data.recommendations.length > 0) {
        onNewSuggestions?.({
          count: data.recommendations.length,
          reason: data.reason || formatLanguageNames(preferredLanguages),
        });
      }
    } catch {
      // Keep previous recommendations on transient network error
    } finally {
      setRecLoading(false);
    }
  }, [seedArtistsKey, languagesKey, onNewSuggestions, preferredLanguages]);

  useEffect(() => {
    if (mode !== 'discover') return;
    void fetchRecommendations(recSeed, recSeed > 0);
  }, [mode, recSeed, fetchRecommendations]);

  const firstName =
    user?.displayName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    localProfile?.displayName?.trim().split(/\s+/)[0] ||
    null;

  return (
    <div className="space-y-8 pb-8">
      {/* Personalized Greeting Banner (Discover Mode when signed in) */}
      {mode === 'discover' && firstName && !searchQuery.trim() && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1"
        >
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            {getTimeOfDayGreeting()}, <span className="text-[var(--accent)]">{firstName}</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Ready to pick up your listening session on AXIAR.
          </p>
        </motion.div>
      )}

      {/* Focal Hero Banner (Discover Mode when not actively searching) */}
      {mode === 'discover' && !searchQuery.trim() && (
        <motion.section
          aria-label="Featured Release and Creator Spotlight"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="grid grid-cols-1 lg:grid-cols-12 items-stretch rounded-2xl overflow-hidden nomus-surface border"
        >
          {/* Left: Active Featured Release or Instant Vibe Launch */}
          <div className="lg:col-span-7 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5">
            <div>
              <p className="text-xs font-medium text-[var(--accent)]">
                {activeHeroTrack
                  ? `Featured Release · ${activeHeroTrack.genre}`
                  : 'AXIAR Studio · Zero-Lag Audio Engine'}
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] leading-[1.12]">
                {activeHeroTrack ? activeHeroTrack.title : 'Pure Sound, Built for Speed'}
              </h2>
              {activeHeroTrack ? (
                <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-lg leading-relaxed">
                  {activeHeroTrack.artist}
                  <span aria-hidden="true" className="mx-2 text-[var(--text-muted)]">
                    ·
                  </span>
                  {activeHeroTrack.album}
                  <span aria-hidden="true" className="mx-2 text-[var(--text-muted)]">
                    ·
                  </span>
                  <span className="font-mono-tabular">{formatTime(activeHeroTrack.durationSec)}</span>
                </p>
              ) : (
                <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-lg leading-relaxed">
                  Connect Spotify, search any album in the world, or stream host drops with Dolby Atmos, 3D &amp; 8D spatial audio.
                </p>
              )}
              <p className="mt-3 text-xs sm:text-sm text-[var(--text-muted)] max-w-md leading-relaxed">
                Stream official AXIAR releases with adaptive Low-to-Peak sound quality, 8D spatial orbit, and silky 60/120 FPS motion across PC &amp; mobile.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {activeHeroTrack ? (
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.02 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() =>
                    onPlayTrack(
                      activeHeroTrack,
                      allTracks.length > 0 ? allTracks : recTracks.length > 0 ? recTracks : [activeHeroTrack]
                    )
                  }
                  className="axiar-press min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isFeaturedActive && isPlaying ? (
                    <>
                      <Pause size={16} fill="currentColor" aria-hidden="true" />
                      Pause Featured
                    </>
                  ) : (
                    <>
                      <Play size={16} fill="currentColor" aria-hidden="true" />
                      Play Now
                    </>
                  )}
                </motion.button>
              ) : (
                onOpenSpotifySync && (
                  <motion.button
                    type="button"
                    whileHover={{ y: -1, scale: 1.02 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={onOpenSpotifySync}
                    className="axiar-press min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Link2 size={16} aria-hidden="true" />
                    Connect Spotify Feed
                  </motion.button>
                )
              )}

              {isAdmin && (
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={onOpenUpload}
                  className="axiar-press min-h-[44px] px-4 sm:px-5 py-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload size={15} aria-hidden="true" />
                  Upload Song
                </motion.button>
              )}
            </div>
          </div>

          {/* Right: Creator & Host Spotlight Card — Pratyaksh Tyagi (NO NEED) */}
          <div className="lg:col-span-5 relative p-5 sm:p-7 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 overflow-hidden">
            {/* Subtle vector acoustic rings */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              className="pointer-events-none absolute -right-10 -bottom-10 w-64 h-44 text-[var(--accent)] opacity-[0.14]"
              fill="none"
            >
              <circle cx="220" cy="140" r="56" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="220" cy="140" r="92" stroke="currentColor" strokeWidth="1.2" strokeDasharray="5 6" />
              <circle cx="220" cy="140" r="128" stroke="currentColor" strokeWidth="1" />
            </svg>

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 flex items-center justify-center shrink-0">
                  <span className="font-display text-sm font-bold text-[var(--accent)] tracking-wider">
                    PT
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[var(--accent)]">
                    Creator &amp; Host · {CREATOR_LINKS.brandName}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">
                    {CREATOR_LINKS.creatorName}
                  </h3>
                </div>
              </div>

              <div className="w-20 h-12 rounded-xl overflow-hidden border border-[var(--border-strong)] bg-white shadow-md shrink-0">
                <img
                  src={CREATOR_LINKS.brandBannerPath}
                  alt="NO NEED official brand badge"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <p className="relative z-10 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Hey, I&apos;m <span className="font-semibold text-[var(--text-primary)]">{CREATOR_LINKS.creatorName} ({CREATOR_LINKS.brandName})</span> — builder, music nerd, and host behind AXIAR. Clean sound, instant Spotify sync, language-smart global albums, 145% clean boost, and real Dolby / 3D / 8D audio tuned for PC &amp; mobile.
            </p>

            <div className="relative z-10 space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <CreatorSocialBar compact onCopied={onToast} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                  <Headphones size={12} className="text-[var(--accent)]" aria-hidden="true" />
                  Dolby · 3D · 8D Engine
                </span>
                <span aria-hidden="true">·</span>
                <span>145% Limiter Boost</span>
              </div>
            </div>
          </div>
        </motion.section>
      )}

      {/* Bespoke Theme Artwork Showcase (zero bloat inline-SVG art matched to active skin) */}
      {mode === 'discover' && !searchQuery.trim() && (
        <ThemeArtworkBanner theme={theme} onOpenThemes={onOpenThemes} />
      )}

      {/* Host Releases Header */}
      {mode === 'community' && (
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-[var(--border-subtle)]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Host Releases
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Exclusive songs uploaded by the AXIAR host appear here in real time for everyone who installs the app.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--text-muted)] shrink-0">
            <span className="font-mono-tabular">
              {cloudTracks.length} {cloudTracks.length === 1 ? 'cloud track' : 'cloud tracks'}
            </span>
            {isAdmin && (
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={onOpenUpload}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload size={14} aria-hidden="true" />
                Upload Song
              </motion.button>
            )}
          </div>
        </section>
      )}

      {/* Your Auto-Imported Spotify Feed (Discover mode when not searching) */}
      {mode === 'discover' && !searchQuery.trim() && spotify && (
        hasSpotifyFeed && spotify.syncData ? (
          <section aria-labelledby="spotify-feed-heading" className="rounded-2xl nomus-surface border p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1.5">
                  <Sparkles size={13} aria-hidden="true" />
                  Spotify Account Feed · {spotify.profile?.displayName || 'Synced'}
                </p>
                <h3 id="spotify-feed-heading" className="font-display text-lg font-semibold text-[var(--text-primary)] mt-0.5">
                  Auto-Imported from Your Spotify
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {spotify.importedFeedTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayTrack(spotify.importedFeedTracks[0], spotify.importedFeedTracks)}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play size={13} fill="currentColor" aria-hidden="true" />
                    Play Spotify Feed
                  </button>
                )}
                <button
                  type="button"
                  disabled={spotify.syncing}
                  onClick={() =>
                    void (spotify.isDesktopApp && !spotify.oauthConfigured
                      ? spotify.openDesktopSpotifyWindow()
                      : spotify.syncSpotifyLibrary())
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw size={12} className={spotify.syncing ? 'animate-spin' : ''} aria-hidden="true" />
                  {spotify.syncing ? 'Syncing...' : 'Re-Sync'}
                </button>
              </div>
            </div>

            {/* Clean Segmented Sub-Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] pb-2">
              {[
                { id: 'liked' as const, label: 'Liked Songs', count: spotify.syncData.likedTracks?.length || 0 },
                { id: 'recent' as const, label: 'Recently Played', count: spotify.syncData.recentTracks?.length || 0 },
                { id: 'top' as const, label: 'Top Tracks', count: spotify.syncData.topTracks?.length || 0 },
                { id: 'albums' as const, label: 'Saved Albums', count: spotify.savedAlbums?.length || 0 },
                { id: 'playlists' as const, label: 'Playlists', count: spotify.importedPlaylists?.length || 0 },
              ].map((t) => {
                const active = spotifyFeedTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSpotifyFeedTab(t.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {t.label}{' '}
                    <span className="font-mono-tabular opacity-80">({t.count})</span>
                  </button>
                );
              })}
            </div>

            {spotifyFeedTab === 'albums' ? (
              (spotify.savedAlbums?.length || 0) === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-3">
                  No saved albums synced yet — click Re-Sync or browse all albums in the Albums tab.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  {(spotify.savedAlbums || []).slice(0, 6).map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      onClick={() => {
                        if (onOpenAlbum) onOpenAlbum(alb.title, alb.artist);
                        else if ((alb.tracks?.length || 0) > 0) onPlayTrack(alb.tracks[0], alb.tracks);
                      }}
                      className="group text-left rounded-xl p-2 bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                    >
                      <div className="aspect-square rounded-lg overflow-hidden bg-[var(--bg-surface)]">
                        <TrackCover src={alb.coverUrl} alt={alb.title} className="w-full h-full rounded-lg" iconSize={24} />
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[var(--text-primary)] truncate">{alb.title}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{alb.artist}</p>
                    </button>
                  ))}
                </div>
              )
            ) : spotifyFeedTab === 'playlists' ? (
              (spotify.importedPlaylists?.length || 0) === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-3">No Spotify playlists synced yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(spotify.importedPlaylists || []).slice(0, 6).map((pl) => {
                    const plTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
                    return (
                      <div
                        key={pl.id}
                        className="rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] p-3 flex items-center gap-3"
                      >
                        <TrackCover src={pl.coverUrl} alt={pl.title} className="w-12 h-12 rounded-lg shrink-0" iconSize={18} />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{pl.title}</p>
                          <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                            {plTracks.length} songs
                          </p>
                        </div>
                        {plTracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onPlayTrack(plTracks[0], plTracks)}
                            aria-label={`Play ${pl.title}`}
                            className="w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Play size={13} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              (() => {
                const list =
                  spotifyFeedTab === 'liked'
                    ? spotify.syncData.likedTracks || []
                    : spotifyFeedTab === 'recent'
                      ? spotify.syncData.recentTracks || []
                      : spotify.syncData.topTracks || [];
                if (list.length === 0) {
                  return (
                    <p className="text-xs text-[var(--text-muted)] py-3">
                      No tracks in this Spotify section yet — click Re-Sync to pull your latest feed.
                    </p>
                  );
                }
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                    {list.slice(0, 6).map((track) => {
                      const active = currentTrack?.id === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => onPlayTrack(track, list)}
                          className="group text-left rounded-xl p-2 bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] hover:border-emerald-400/60 transition-colors cursor-pointer"
                        >
                          <div className="relative aspect-square rounded-lg overflow-hidden bg-[var(--bg-surface)]">
                            <TrackCover src={track.coverUrl} alt={track.title} className="w-full h-full rounded-lg" iconSize={24} />
                            <span className="absolute right-1.5 bottom-1.5 w-8 h-8 rounded-full bg-emerald-500 text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-md">
                              {active && isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="translate-x-[1px]" />}
                            </span>
                          </div>
                          <p className={`mt-2 text-xs font-semibold truncate ${active ? 'text-emerald-400' : 'text-[var(--text-primary)]'}`}>
                            {track.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">{track.artist}</p>
                        </button>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </section>
        ) : (
          <section className="rounded-2xl nomus-surface border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-400">Spotify Account Auto-Feed</p>
              <p className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                Auto-import your Liked Songs, Top Tracks, Saved Albums &amp; Playlists into AXIAR
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (spotify.isDesktopApp && !spotify.oauthConfigured) {
                    void spotify.openDesktopSpotifyWindow();
                  } else if (spotify.oauthConfigured) {
                    void spotify.connectSpotify();
                  } else if (onOpenSpotifySync) {
                    onOpenSpotifySync();
                  }
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Link2 size={13} aria-hidden="true" />
                Connect Spotify
              </button>
              {onOpenAlbumsView && (
                <button
                  type="button"
                  onClick={onOpenAlbumsView}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Disc3 size={13} className="text-[var(--accent)]" aria-hidden="true" />
                  Browse Albums
                </button>
              )}
            </div>
          </section>
        )
      )}

      {/* Made For You — Smart Personalized Recommendations & Recommended World Albums */}
      {mode === 'discover' && !searchQuery.trim() && (recLoading || recTracks.length > 0) && (
        <section aria-labelledby="made-for-you-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)] inline-flex items-center gap-1.5">
                <Sparkles size={13} aria-hidden="true" />
                Made For You · Smart Recommendations
              </p>
              <h3 id="made-for-you-heading" className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] mt-0.5">
                Recommended For Your Vibe
              </h3>
              {recReason && (
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{recReason}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenLanguagePicker && (
                <button
                  type="button"
                  onClick={onOpenLanguagePicker}
                  className="axiar-press min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Globe size={13} className="text-[var(--accent)]" aria-hidden="true" />
                  <span>
                    {preferredLanguages.length > 0
                      ? formatLanguageNames(preferredLanguages)
                      : 'Pick Languages'}
                  </span>
                </button>
              )}
              {recTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(recTracks[0], recTracks)}
                  className="axiar-press min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play size={13} fill="currentColor" aria-hidden="true" />
                  Play Mix
                </button>
              )}
              <button
                type="button"
                disabled={recLoading}
                onClick={() => setRecSeed((s) => s + 1)}
                className="axiar-press min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw size={13} className={recLoading ? 'animate-spin' : ''} aria-hidden="true" />
                Refresh Mix
              </button>
            </div>
          </div>

          {recLoading && recTracks.length === 0 ? (
            <div className="rounded-2xl nomus-surface border p-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 size={15} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
              Building your personalized music feed...
            </div>
          ) : (
            <div className="space-y-5">
              {/* Recommended Tracks Shelf (CSS transitions for silky zero-lag hover/tap) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                {recTracks.slice(0, 12).map((track) => {
                  const active = currentTrack?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onPlayTrack(track, recTracks)}
                      className="axiar-card-hover group text-left rounded-xl p-2.5 nomus-surface border hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <div className="relative aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                        <TrackCover
                          src={track.coverUrl}
                          alt={track.title}
                          className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                          iconSize={26}
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute right-2 bottom-2 w-9 h-9 rounded-full flex items-center justify-center shadow-lg nomus-motion bg-[var(--accent)] text-[var(--accent-contrast)] ${
                            active
                              ? 'opacity-100 translate-y-0'
                              : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                          }`}
                        >
                          {active && isPlaying ? (
                            <Pause size={14} fill="currentColor" />
                          ) : (
                            <Play size={14} fill="currentColor" className="translate-x-[1px]" />
                          )}
                        </span>
                      </div>
                      <p className={`mt-2 text-xs sm:text-sm font-semibold truncate ${active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                        {track.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">{track.artist}</p>
                    </button>
                  );
                })}
              </div>

              {/* Recommended Albums Row (opens full Spotify-style Album View!) */}
              {recAlbums.length > 0 && onOpenAlbum && (
                <div className="space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      Recommended Albums
                    </h4>
                    {onOpenAlbumsView && (
                      <button
                        type="button"
                        onClick={onOpenAlbumsView}
                        className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Explore all world albums
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                    {recAlbums.slice(0, 6).map((alb) => (
                      <button
                        key={alb.id}
                        type="button"
                        onClick={() => onOpenAlbum(alb.title, alb.artist)}
                        className="axiar-card-hover group text-left rounded-xl p-2.5 nomus-surface border hover:border-[var(--accent)] cursor-pointer"
                      >
                        <div className="aspect-square rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                          <TrackCover
                            src={alb.coverUrl}
                            alt={alb.title}
                            className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                            iconSize={26}
                          />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-[var(--text-primary)] truncate">
                          {alb.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {alb.artist}{alb.releaseYear ? ` · ${alb.releaseYear}` : ''}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* AXIAR Curated Playlists — 15 Smart Recommendation & Mood Mixes */}
      {mode === 'discover' && !searchQuery.trim() && (
        <section aria-labelledby="curated-mixes-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)] inline-flex items-center gap-1.5">
                <ListMusic size={13} aria-hidden="true" />
                AXIAR Curated Mixes · {curatedPlaylists.length} Playlists
              </p>
              <h3
                id="curated-mixes-heading"
                className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] mt-0.5"
              >
                Daily Mixes, Discover Weekly &amp; Mood Playlists
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Auto-built from your preferred languages, Spotify taste, and trending Indian &amp; global hits.
              </p>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CURATED_CATEGORY_LABELS.map((cat) => {
                const selected = curatedCategory === cat.id;
                const count =
                  cat.id === 'all'
                    ? curatedPlaylists.length
                    : curatedPlaylists.filter((p) => p.category === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCuratedCategory(cat.id)}
                    className={`axiar-press min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {cat.label}{' '}
                    <span className="font-mono-tabular opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expanded Inline Curated Playlist Tracklist Panel */}
          {activeCurated && (
            <div className="rounded-2xl nomus-surface border border-[var(--border-strong)] overflow-hidden shadow-xl">
              <div
                className={`bg-gradient-to-r ${activeCurated.gradient} p-5 sm:p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4`}
              >
                <div className="space-y-1.5 max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-black/30 border border-white/20 text-[10px] font-bold uppercase tracking-widest">
                    <Sparkles size={10} aria-hidden="true" />
                    {activeCurated.badge}
                  </span>
                  <h4 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {activeCurated.title}
                  </h4>
                  <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                    {activeCurated.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={curatedLoading || curatedTracks.length === 0}
                    onClick={() => {
                      if (curatedTracks.length > 0) onPlayTrack(curatedTracks[0], curatedTracks);
                    }}
                    className="axiar-press min-h-[40px] px-4 py-2 rounded-full bg-white text-black hover:bg-white/90 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Play size={14} fill="currentColor" aria-hidden="true" />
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
                    className="axiar-press min-h-[40px] px-3.5 py-2 rounded-full bg-black/35 hover:bg-black/50 disabled:opacity-60 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle size={13} aria-hidden="true" />
                    Shuffle
                  </button>
                  {onSaveCuratedPlaylist && (
                    <button
                      type="button"
                      disabled={curatedLoading || curatedTracks.length === 0}
                      onClick={() => onSaveCuratedPlaylist(activeCurated, curatedTracks)}
                      className="axiar-press min-h-[40px] px-3.5 py-2 rounded-full bg-black/35 hover:bg-black/50 disabled:opacity-60 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus size={13} aria-hidden="true" />
                      Save to Library
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close curated playlist"
                    onClick={() => setActiveCurated(null)}
                    className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 border border-white/20 flex items-center justify-center text-white cursor-pointer"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="p-3 sm:p-4">
                {curatedLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                    Loading {activeCurated.title} songs...
                  </div>
                ) : curatedTracks.length > 0 ? (
                  <div className="space-y-0.5 max-h-[420px] overflow-y-auto pr-1">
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
                  <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                    No tracks loaded right now. Click the playlist card again to retry.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 15 Curated Playlist Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {visibleCuratedPlaylists.map((pl) => {
              const isSelected = activeCurated?.id === pl.id;
              const isStarting = playingCuratedId === pl.id;
              return (
                <div
                  key={pl.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => void handleOpenCurated(pl, false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpenCurated(pl, false);
                    }
                  }}
                  className={`axiar-card-hover group rounded-2xl nomus-surface border p-3 text-left space-y-2.5 cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className={`relative aspect-square rounded-xl bg-gradient-to-br ${pl.gradient} p-3.5 flex flex-col justify-between text-white overflow-hidden shadow-md`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-black/30 backdrop-blur-sm px-2 py-0.5 rounded">
                        {pl.badge}
                      </span>
                      {pl.personalized && (
                        <Sparkles size={13} className="text-white/85 shrink-0" aria-hidden="true" />
                      )}
                    </div>

                    <div className="pr-8">
                      <p className="font-display text-base font-extrabold leading-tight drop-shadow-sm line-clamp-2">
                        {pl.title}
                      </p>
                    </div>

                    <Disc3
                      size={66}
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-4 -top-4 text-white/15 group-hover:rotate-12 transition-transform duration-300"
                    />

                    <button
                      type="button"
                      aria-label={`Play ${pl.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleOpenCurated(pl, true);
                      }}
                      className="absolute right-2.5 bottom-2.5 w-9 h-9 rounded-full bg-white text-black hover:scale-105 flex items-center justify-center shadow-lg transition-transform cursor-pointer"
                    >
                      {isStarting ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Play size={14} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                      {pl.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                      {pl.subtitle}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Curated Release Shelf (Discover mode when not searching and real tracks exist) */}
      {mode === 'discover' && !searchQuery.trim() && shelfTracks.length > 0 && (
        <section aria-labelledby="shelf-heading">
          <div className="flex items-baseline justify-between mb-4">
            <h3 id="shelf-heading" className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Your Active Library &amp; Releases
            </h3>
            <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
              {allTracks.length} {allTracks.length === 1 ? 'track' : 'tracks'} ready
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {shelfTracks.map((track, idx) => {
              const active = currentTrack?.id === track.id;
              return (
                <motion.button
                  key={track.id}
                  type="button"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: Math.min(idx * 0.045, 0.25),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onPlayTrack(track, allTracks)}
                  className="group text-left rounded-xl p-2.5 nomus-surface border hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-[var(--bg-elevated)]">
                    <TrackCover
                      src={track.coverUrl}
                      alt={`${track.title} cover art`}
                      className="w-full h-full rounded-lg nomus-motion group-hover:scale-[1.04]"
                      iconSize={28}
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute right-2 bottom-2 w-9 h-9 rounded-full flex items-center justify-center shadow-lg nomus-motion bg-[var(--accent)] text-[var(--accent-contrast)] ${
                        active
                          ? 'opacity-100 translate-y-0 scale-100'
                          : 'opacity-0 translate-y-2 scale-90 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <Pause size={15} fill="currentColor" />
                      ) : (
                        <Play size={15} fill="currentColor" className="translate-x-[1px]" />
                      )}
                    </span>
                  </div>
                  <p
                    className={`mt-2.5 text-sm font-medium truncate ${
                      active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] truncate">
                    {track.artist} · {track.genre}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </section>
      )}

      {/* Host-Published Public Spotify & YouTube Music Playlists (Playable by Everyone!) */}
      {hostPlaylists.length > 0 && !searchQuery.trim() && (
        <section aria-labelledby="host-playlists-heading" className="space-y-4">
          <div className="flex items-baseline justify-between">
            <div className="flex items-center gap-2">
              <Globe size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="host-playlists-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Host Curated Spotify &amp; YT Playlists
              </h3>
            </div>
            <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
              {hostPlaylists.length} {hostPlaylists.length === 1 ? 'playlist' : 'playlists'} · Open to all
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {hostPlaylists.map((pl) => {
              const expanded = openedHostPlaylist?.id === pl.id;
              return (
                <div
                  key={pl.id}
                  className={`rounded-2xl nomus-surface border p-3.5 flex items-center gap-3.5 transition-colors ${
                    expanded ? 'border-[var(--accent)]' : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenedHostPlaylistId(expanded ? null : pl.id)}
                    className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <TrackCover
                      src={pl.coverUrl}
                      alt={pl.title}
                      className="w-14 h-14 rounded-xl shrink-0"
                      iconSize={22}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {pl.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {pl.source === 'spotify' ? 'Spotify' : 'YouTube Music'} · {pl.tracks.length}{' '}
                        {pl.tracks.length === 1 ? 'song' : 'songs'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {pl.tracks.length > 0 && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        onClick={() => onPlayTrack(pl.tracks[0], pl.tracks)}
                        aria-label={`Play ${pl.title}`}
                        className="w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center cursor-pointer"
                      >
                        <Play size={14} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                      </motion.button>
                    )}
                    {isAdmin && onDeleteHostPlaylist && (
                      <button
                        type="button"
                        onClick={() => onDeleteHostPlaylist(pl.id)}
                        aria-label={`Delete host playlist ${pl.title}`}
                        className="w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {openedHostPlaylist && (
            <div className="rounded-2xl nomus-surface border border-[var(--border-strong)] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--accent)]">
                    Host Published {openedHostPlaylist.source === 'spotify' ? 'Spotify' : 'YouTube Music'} Playlist
                  </p>
                  <h4 className="font-display text-lg font-bold text-[var(--text-primary)] truncate">
                    {openedHostPlaylist.title}
                  </h4>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {openedHostPlaylist.tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlayTrack(openedHostPlaylist.tracks[0], openedHostPlaylist.tracks)
                      }
                      className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play size={13} fill="currentColor" aria-hidden="true" />
                      Play All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenedHostPlaylistId(null)}
                    aria-label="Close playlist tracklist"
                    className="w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="space-y-0.5 max-h-96 overflow-y-auto">
                {openedHostPlaylist.tracks.map((track, idx) => (
                  <TrackRow
                    key={`${openedHostPlaylist.id}-${track.id}-${idx}`}
                    track={track}
                    index={idx}
                    isActive={currentTrack?.id === track.id}
                    isPlaying={isPlaying}
                    isLiked={likedIds.has(track.id)}
                    canDelete={false}
                    playlists={playlists}
                    onPlay={(t) => onPlayTrack(t, openedHostPlaylist.tracks)}
                    onToggleLike={onToggleLike}
                    onAddToQueue={onAddToQueue}
                    onAddToPlaylist={onAddToPlaylist}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Catalog Tracklist + Genre Filter */}
      <section aria-labelledby="catalog-heading">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-baseline gap-3">
            <h3 id="catalog-heading" className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {searchQuery.trim()
                ? `Search results for "${searchQuery.trim()}"`
                : mode === 'community'
                  ? 'Published Tracks'
                  : 'All Tracks'}
            </h3>
            <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
              {visibleList.length} {visibleList.length === 1 ? 'track' : 'tracks'}
            </span>
          </div>

          {/* Interactive Genre Segmented Filter Bar */}
          <div
            role="tablist"
            aria-label="Filter tracks by genre"
            className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0"
          >
            {FILTER_GENRES.filter((g) => g === 'All' || GENRES.includes(g)).map((genre) => {
              const active = selectedGenre === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectGenre(genre)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>
        </div>

        {/* Column Header (Desktop) */}
        <div className="hidden sm:flex items-center gap-4 px-4 py-2 text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
          <span className="w-9 text-center">#</span>
          <span className="flex-1">Title & Artist</span>
          <span className="hidden lg:block w-40">Album</span>
          <span className="hidden xl:block w-20 text-right">Plays</span>
          <span className="w-[140px] text-right pr-1">Duration</span>
        </div>

        {cloudLoading && mode === 'community' ? (
          <div className="space-y-2 py-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl nomus-surface border animate-pulse"
              />
            ))}
          </div>
        ) : visibleList.length === 0 ? (
          <div className="rounded-2xl nomus-surface border p-8 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {mode === 'community' && !searchQuery.trim() && selectedGenre === 'All'
                ? 'No host releases published yet'
                : 'No matching tracks found'}
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-muted)] max-w-md mx-auto">
              {mode === 'community' && !searchQuery.trim() && selectedGenre === 'All'
                ? isAdmin
                  ? 'Upload your first track from the Host Upload Studio to list it live for every AXIAR listener.'
                  : 'New songs published by the AXIAR host will appear here automatically.'
                : 'Try clearing your search or selecting another genre.'}
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-4 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Upload size={14} aria-hidden="true" />
                Upload First Song
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-0.5" data-testid="track-catalog-list">
            {visibleList.map((track, idx) => {
              // Strictly host-only delete from main music library
              const canDelete =
                track.audioType !== 'builtin' && track.audioType !== 'local' && isAdmin;

              return (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isActive={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLiked={likedIds.has(track.id)}
                  isDownloaded={offlineTrackIds.has(track.id)}
                  isDownloading={downloadingTrackIds.has(track.id)}
                  canDelete={canDelete}
                  playlists={playlists}
                  onPlay={(t) => onPlayTrack(t, visibleList)}
                  onToggleLike={onToggleLike}
                  onToggleDownload={onToggleDownload}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                  onDelete={onDeleteTrack}
                  onOpenAlbum={onOpenAlbum}
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
