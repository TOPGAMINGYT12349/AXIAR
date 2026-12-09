import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Download,
  Edit3,
  ExternalLink,
  Globe,
  HardDrive,
  Link2,
  ListMusic,
  Loader2,
  LogIn,
  Play,
  Plus,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SpotifySyncController } from '../hooks/useSpotifySync';
import type { ImportedExternalPlaylist, LocalProfile, Track, UserPlaylist } from '../types/music';
import { buildAxiarSharePlaylistLink, parseExternalPlaylistUrl } from '../utils/externalPlaylist';
import { getOfflineStorageBytes, type OfflineTrackEntry } from '../utils/offlineStorage';
import { formatFileSize } from '../utils/playerState';
import { SpotifySyncPanel } from './SpotifySyncPanel';
import { TrackCover } from './TrackCover';
import { TrackRow } from './TrackRow';

export type LibraryTabId = 'likes' | 'downloads' | 'uploads' | 'playlists' | 'external';

interface LibraryViewProps {
  user: User | null;
  localProfile?: LocalProfile | null;
  allTracks: Track[];
  likedIds: Set<string>;
  offlineEntries: OfflineTrackEntry[];
  offlineTrackIds: Set<string>;
  downloadingTrackIds: Set<string>;
  playlists: UserPlaylist[];
  hostPlaylists: ImportedExternalPlaylist[];
  externalPlaylists: ImportedExternalPlaylist[];
  selectedPlaylistId: string | null;
  preferredTab?: LibraryTabId | null;
  onConsumePreferredTab?: () => void;
  onSelectPlaylist: (id: string | null) => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  isAdmin: boolean;
  onSignIn: () => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload: (track: Track) => void;
  onRemoveOfflineTrack: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
  onRemoveFromPlaylist: (playlist: UserPlaylist, track: Track) => Promise<void>;
  onRenamePlaylist: (playlistId: string, newName: string) => Promise<void>;
  onDeleteTrack: (track: Track) => void;
  onCreatePlaylist: (name: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onImportExternalPlaylist: (url: string) => Promise<ImportedExternalPlaylist>;
  onRemoveExternalPlaylist: (playlistId: string) => void;
  onShareExternalPlaylist: (shareLink: string, title: string) => void;
  onOpenUpload: () => void;
  spotify?: SpotifySyncController;
}

function getOfficialEmbedUrl(sourceUrl: string): string | null {
  const parsed = parseExternalPlaylistUrl(sourceUrl);
  if (!parsed) return null;
  if (parsed.source === 'spotify' && parsed.spotifyType && parsed.spotifyId) {
    return `https://open.spotify.com/embed/${parsed.spotifyType}/${parsed.spotifyId}?utm_source=generator&theme=0`;
  }
  if (parsed.source === 'youtube') {
    if (parsed.playlistId) {
      return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(parsed.playlistId)}`;
    }
    if (parsed.videoId) {
      return `https://www.youtube.com/embed/${encodeURIComponent(parsed.videoId)}`;
    }
  }
  return null;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  user,
  localProfile = null,
  allTracks,
  likedIds,
  offlineEntries,
  offlineTrackIds,
  downloadingTrackIds,
  playlists,
  hostPlaylists,
  externalPlaylists,
  selectedPlaylistId,
  preferredTab = null,
  onConsumePreferredTab,
  onSelectPlaylist,
  currentTrack,
  isPlaying,
  isAdmin,
  onSignIn,
  onPlayTrack,
  onToggleLike,
  onToggleDownload,
  onRemoveOfflineTrack,
  onAddToQueue,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onRenamePlaylist,
  onDeleteTrack,
  onCreatePlaylist,
  onDeletePlaylist,
  onImportExternalPlaylist,
  onRemoveExternalPlaylist,
  onShareExternalPlaylist,
  onOpenUpload,
  spotify,
}) => {
  const [tab, setTab] = useState<LibraryTabId>(
    preferredTab ?? (selectedPlaylistId ? 'playlists' : 'likes')
  );
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // External YouTube Music / Spotify playlist import state
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const syncedPlaylists = spotify?.importedPlaylists ?? [];
  const combinedExternalPlaylists: Array<ImportedExternalPlaylist & { isHostCurated?: boolean }> = [
    ...hostPlaylists.map((pl) => ({ ...pl, isHostCurated: true })),
    ...syncedPlaylists.filter((pl) => !hostPlaylists.some((h) => h.id === pl.id)),
    ...externalPlaylists.filter(
      (pl) =>
        !hostPlaylists.some((h) => h.id === pl.id) &&
        !syncedPlaylists.some((s) => s.id === pl.id || s.sourceUrl === pl.sourceUrl)
    ),
  ];

  const [selectedExternalId, setSelectedExternalId] = useState<string | null>(
    combinedExternalPlaylists[0]?.id ?? null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showOfficialEmbed, setShowOfficialEmbed] = useState(false);

  useEffect(() => {
    if (preferredTab) {
      setTab(preferredTab);
      onConsumePreferredTab?.();
    }
  }, [preferredTab, onConsumePreferredTab]);

  useEffect(() => {
    if (
      combinedExternalPlaylists.length > 0 &&
      (!selectedExternalId || !combinedExternalPlaylists.some((p) => p.id === selectedExternalId))
    ) {
      setSelectedExternalId(combinedExternalPlaylists[0].id);
    }
  }, [hostPlaylists, externalPlaylists, selectedExternalId]);

  const likedTracks = allTracks.filter((t) => likedIds.has(t.id));
  const offlineTracks = offlineEntries.map((entry) => entry.track);
  const offlineStorageBytes = getOfflineStorageBytes(offlineEntries);
  const myUploads = allTracks.filter(
    (t) =>
      (user && t.uploaderUid === user.uid && t.audioType !== 'builtin') ||
      t.audioType === 'local'
  );
  const activePlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0] ?? null;
  const activePlaylistTracks = activePlaylist
    ? activePlaylist.trackIds
        .map((id) => allTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t))
    : [];

  const activeExternal =
    combinedExternalPlaylists.find((p) => p.id === selectedExternalId) ??
    combinedExternalPlaylists[0] ??
    null;
  const activeEmbedUrl = activeExternal ? getOfficialEmbedUrl(activeExternal.sourceUrl) : null;

  const handleCreatePlaylistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlaylistError(null);
    const trimmed = newPlaylistName.trim();
    if (!trimmed) {
      setPlaylistError('Please enter a playlist name.');
      return;
    }
    if (!user && !localProfile) {
      setPlaylistError('Sign in or create a quick local profile to save playlists.');
      return;
    }
    setCreating(true);
    try {
      await onCreatePlaylist(trimmed);
      setNewPlaylistName('');
    } catch (err) {
      setPlaylistError(err instanceof Error ? err.message : 'Could not create playlist.');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (playlistId: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    try {
      await onRenamePlaylist(playlistId, trimmed);
      setRenamingId(null);
      setRenameDraft('');
    } catch (err) {
      setPlaylistError(err instanceof Error ? err.message : 'Could not rename playlist.');
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const trimmed = importUrl.trim();
    if (!trimmed) {
      setImportError('Paste a public Spotify or YouTube Music playlist, album, or track link.');
      return;
    }
    if (!parseExternalPlaylistUrl(trimmed)) {
      setImportError(
        'Only public YouTube Music (music.youtube.com), YouTube (youtube.com / youtu.be), and Spotify (open.spotify.com) links are supported.'
      );
      return;
    }
    setImporting(true);
    try {
      const imported = await onImportExternalPlaylist(trimmed);
      setSelectedExternalId(imported.id);
      setImportUrl('');
      setShowOfficialEmbed(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not import that playlist link.');
    } finally {
      setImporting(false);
    }
  };

  const handleCopyShareLink = (playlist: ImportedExternalPlaylist) => {
    const shareLink = buildAxiarSharePlaylistLink(window.location.origin, playlist.sourceUrl);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareLink);
    }
    setCopiedId(playlist.id);
    onShareExternalPlaylist(shareLink, playlist.title);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === playlist.id ? null : prev));
    }, 2400);
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Your Library
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {isAdmin
              ? 'Liked songs, host uploads, personal playlists, and shared Spotify / YouTube Music links.'
              : 'Liked songs, personal playlists, and shared Spotify / YouTube Music playlists.'}
          </p>
        </div>

        {/* Segmented Library Tabs */}
        <div
          role="tablist"
          aria-label="Library sections"
          className="inline-flex flex-wrap p-1 rounded-xl nomus-surface border self-start gap-0.5"
        >
          {[
            { id: 'likes' as const, label: `Liked (${likedTracks.length})` },
            { id: 'downloads' as const, label: `Offline (${offlineTracks.length})` },
            ...(isAdmin ? [{ id: 'uploads' as const, label: `Host Uploads (${myUploads.length})` }] : []),
            { id: 'playlists' as const, label: `Playlists (${playlists.length})` },
            {
              id: 'external' as const,
              label: `YT Music / Spotify (${combinedExternalPlaylists.length})`,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liked Songs Tab */}
      {tab === 'likes' && (
        <section aria-label="Liked Songs">
          {likedTracks.length === 0 ? (
            <div className="rounded-2xl nomus-surface border p-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No liked songs yet</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Tap the heart icon on any track in Discover or Releases to build your favorites list.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {likedTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isActive={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLiked={true}
                  isDownloaded={offlineTrackIds.has(track.id)}
                  isDownloading={downloadingTrackIds.has(track.id)}
                  canDelete={Boolean(
                    track.audioType !== 'builtin' && track.audioType !== 'local' && isAdmin
                  )}
                  playlists={playlists}
                  onPlay={(t) => onPlayTrack(t, likedTracks)}
                  onToggleLike={onToggleLike}
                  onToggleDownload={onToggleDownload}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                  onDelete={onDeleteTrack}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Offline Downloads Tab */}
      {tab === 'downloads' && (
        <section aria-label="Offline Downloads" data-testid="offline-downloads-section" className="space-y-4">
          <div className="rounded-2xl nomus-surface border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)] shrink-0">
                <HardDrive size={18} aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Offline Playback Cache
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {offlineTracks.length} {offlineTracks.length === 1 ? 'track' : 'tracks'} saved on this device
                  {offlineStorageBytes > 0 ? ` · ${formatFileSize(offlineStorageBytes)}` : ''} · Plays with zero internet
                </p>
              </div>
            </div>
            {offlineTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(offlineTracks[0], offlineTracks)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play size={13} fill="currentColor" aria-hidden="true" />
                Play All Offline
              </button>
            )}
          </div>

          {offlineTracks.length === 0 ? (
            <div className="rounded-2xl nomus-surface border p-8 text-center space-y-2">
              <Download size={24} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">No offline songs downloaded yet</p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Tap the download icon on any track in Discover, Releases, or Now Playing to store the audio locally for instant offline playback.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {offlineTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isActive={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLiked={likedIds.has(track.id)}
                  isDownloaded={true}
                  isDownloading={false}
                  canDelete={false}
                  removeLabel={`Remove ${track.title} from offline downloads`}
                  onRemoveFromPlaylist={onRemoveOfflineTrack}
                  playlists={playlists}
                  onPlay={(t) => onPlayTrack(t, offlineTracks)}
                  onToggleLike={onToggleLike}
                  onToggleDownload={onToggleDownload}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Host Uploads Tab (Host Only) */}
      {tab === 'uploads' && isAdmin && (
        <section aria-label="Your Uploaded Songs">
          {myUploads.length === 0 ? (
            <div className="rounded-2xl nomus-surface border p-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                You haven&apos;t uploaded any tracks yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Upload a song to publish it globally to every listener using AXIAR.
              </p>
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-4 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Upload size={14} aria-hidden="true" />
                Upload a Song
              </button>
            </div>
          ) : (
            <div className="space-y-0.5">
              {myUploads.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isActive={currentTrack?.id === track.id}
                  isPlaying={isPlaying}
                  isLiked={likedIds.has(track.id)}
                  isDownloaded={offlineTrackIds.has(track.id)}
                  isDownloading={downloadingTrackIds.has(track.id)}
                  canDelete={track.audioType !== 'local' && isAdmin}
                  playlists={playlists}
                  onPlay={(t) => onPlayTrack(t, myUploads)}
                  onToggleLike={onToggleLike}
                  onToggleDownload={onToggleDownload}
                  onAddToQueue={onAddToQueue}
                  onAddToPlaylist={onAddToPlaylist}
                  onDelete={onDeleteTrack}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Personal Playlists Tab */}
      {tab === 'playlists' && (
        <section aria-label="Personal Playlists" className="space-y-6">
          {!user && !localProfile ? (
            <div className="rounded-2xl nomus-surface border p-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Sign in to create and edit personal playlists
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Create an instant local profile or sign in with Google to organize your favorite tracks.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-4 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <LogIn size={14} aria-hidden="true" />
                Sign in
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleCreatePlaylistSubmit} className="flex flex-col sm:flex-row gap-3">
                <label htmlFor="nomus-new-playlist" className="sr-only">
                  New playlist name
                </label>
                <input
                  id="nomus-new-playlist"
                  type="text"
                  maxLength={80}
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="New playlist name (e.g. Late Night Drive)"
                  className="flex-1 h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus size={15} aria-hidden="true" />
                  Create Playlist
                </button>
              </form>
              {playlistError && (
                <p role="alert" className="text-xs text-rose-400">
                  {playlistError}
                </p>
              )}

              {playlists.length === 0 ? (
                <div className="rounded-2xl nomus-surface border p-8 text-center">
                  <ListMusic size={24} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
                  <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                    No playlists created yet
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Create your first personal playlist above, then add any song from Discover or Now Playing.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-4 space-y-2">
                    {playlists.map((pl) => {
                      const active = activePlaylist?.id === pl.id;
                      const isRenaming = renamingId === pl.id;
                      return (
                        <div
                          key={pl.id}
                          className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-colors nomus-surface ${
                            active
                              ? 'border-[var(--accent)]'
                              : 'hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <input
                                type="text"
                                maxLength={80}
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                aria-label="Rename playlist"
                                className="flex-1 min-w-0 h-8 px-2 rounded bg-[var(--bg-input)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                              />
                              <button
                                type="button"
                                onClick={() => void handleRenameSubmit(pl.id)}
                                aria-label="Save playlist name"
                                className="w-7 h-7 flex items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-contrast)] cursor-pointer shrink-0"
                              >
                                <Check size={13} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                aria-label="Cancel rename"
                                className="w-7 h-7 flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                              >
                                <X size={13} aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onSelectPlaylist(pl.id)}
                                className="flex-1 min-w-0 text-left cursor-pointer"
                              >
                                <p
                                  className={`text-sm font-medium truncate ${
                                    active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {pl.name}
                                </p>
                                <p className="text-xs text-[var(--text-muted)] font-mono-tabular mt-0.5">
                                  {pl.trackIds.length} tracks
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(pl.id);
                                  setRenameDraft(pl.name);
                                }}
                                aria-label={`Rename playlist ${pl.name}`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                              >
                                <Edit3 size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeletePlaylist(pl.id)}
                                aria-label={`Delete playlist ${pl.name}`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-8">
                    {activePlaylist && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                            {activePlaylist.name}
                          </h3>
                          {activePlaylistTracks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onPlayTrack(activePlaylistTracks[0], activePlaylistTracks)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Play size={13} fill="currentColor" aria-hidden="true" />
                              Play Playlist
                            </button>
                          )}
                        </div>
                        {activePlaylistTracks.length === 0 ? (
                          <p className="text-xs text-[var(--text-muted)] py-6">
                            This playlist is empty. Use the folder-plus icon on any song in Discover or Now Playing to add tracks.
                          </p>
                        ) : (
                          activePlaylistTracks.map((track, idx) => (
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
                              removeLabel={`Remove ${track.title} from ${activePlaylist.name}`}
                              onRemoveFromPlaylist={(t) => void onRemoveFromPlaylist(activePlaylist, t)}
                              onPlay={(t) => onPlayTrack(t, activePlaylistTracks)}
                              onToggleLike={onToggleLike}
                              onToggleDownload={onToggleDownload}
                              onAddToQueue={onAddToQueue}
                            />
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* YouTube Music & Spotify Shared Playlists Tab */}
      {tab === 'external' && (
        <section
          aria-label="YouTube Music and Spotify Playlists"
          data-testid="external-playlists-section"
          className="space-y-6"
        >
          {spotify && <SpotifySyncPanel spotify={spotify} onPlayTrack={onPlayTrack} />}

          <div className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Import &amp; Share Spotify or YouTube Music Playlists
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  Paste any public Spotify or YouTube Music playlist, album, or track link. Play tracks directly inside AXIAR with live lyrics and share a one-click AXIAR link with friends — your host catalog remains untouched.
                </p>
              </div>
            </div>

            <form onSubmit={handleImportSubmit} className="flex flex-col sm:flex-row gap-3">
              <label htmlFor="axiar-external-playlist-url" className="sr-only">
                Spotify or YouTube Music playlist URL
              </label>
              <div className="relative flex-1">
                <Link2
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  id="axiar-external-playlist-url"
                  type="text"
                  inputMode="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://open.spotify.com/playlist/... or https://music.youtube.com/playlist?list=..."
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <motion.button
                type="submit"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                disabled={importing}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                {importing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Plus size={15} aria-hidden="true" />
                    Import Playlist
                  </>
                )}
              </motion.button>
            </form>

            {importError && (
              <p role="alert" className="text-xs text-rose-400">
                {importError}
              </p>
            )}
          </div>

          {combinedExternalPlaylists.length === 0 ? (
            <div className="rounded-2xl nomus-surface border p-8 text-center space-y-2">
              <Share2 size={24} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No Spotify or YouTube Music playlists imported yet
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Paste a public link above to load playlist artwork, tracks, official embed player, and instant playback inside AXIAR.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Saved & Host-Curated Playlists Sidebar */}
              <div className="lg:col-span-4 space-y-2.5">
                {combinedExternalPlaylists.map((pl) => {
                  const active = activeExternal?.id === pl.id;
                  return (
                    <div
                      key={pl.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition-colors nomus-surface ${
                        active ? 'border-[var(--accent)]' : 'hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedExternalId(pl.id);
                          setShowOfficialEmbed(false);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <TrackCover
                          src={pl.coverUrl}
                          alt={pl.title}
                          className="w-12 h-12 rounded-lg shrink-0"
                          iconSize={18}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p
                              className={`text-sm font-semibold truncate ${
                                active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {pl.title}
                            </p>
                            {pl.isHostCurated && (
                              <Globe
                                size={12}
                                className="text-[var(--accent)] shrink-0"
                                aria-label="Published by Host for everyone"
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {pl.isHostCurated ? 'Host Curated · ' : ''}
                            {pl.source === 'spotify' ? 'Spotify' : 'YouTube Music'} · {pl.tracks.length}{' '}
                            {pl.tracks.length === 1 ? 'track' : 'tracks'}
                          </p>
                        </div>
                      </button>

                      {!pl.isHostCurated && (
                        <button
                          type="button"
                          onClick={() => onRemoveExternalPlaylist(pl.id)}
                          aria-label={`Remove imported playlist ${pl.title}`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Active Imported Playlist Detail & Tracks */}
              <div className="lg:col-span-8 space-y-4">
                {activeExternal && (
                  <>
                    <div className="rounded-2xl nomus-surface border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                      <TrackCover
                        src={activeExternal.coverUrl}
                        alt={activeExternal.title}
                        className="w-24 h-24 rounded-xl border border-[var(--border-subtle)] shrink-0 shadow-lg"
                        iconSize={32}
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                          <span>
                            {activeExternal.isHostCurated
                              ? 'Host Curated · Playable by Everyone'
                              : activeExternal.source === 'spotify'
                              ? 'Spotify Playlist'
                              : 'YouTube Music Playlist'}
                          </span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono-tabular text-[var(--text-secondary)]">
                            {activeExternal.tracks.length}{' '}
                            {activeExternal.tracks.length === 1 ? 'track' : 'tracks'}
                          </span>
                        </div>
                        <h3 className="font-display text-xl font-bold text-[var(--text-primary)] truncate">
                          {activeExternal.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {activeExternal.tracks.length > 0 && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() =>
                                onPlayTrack(activeExternal.tracks[0], activeExternal.tracks)
                              }
                              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Play size={13} fill="currentColor" aria-hidden="true" />
                              Play in AXIAR
                            </motion.button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopyShareLink(activeExternal)}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedId === activeExternal.id ? (
                              <>
                                <Check size={13} className="text-emerald-400" aria-hidden="true" />
                                Share Link Copied
                              </>
                            ) : (
                              <>
                                <Share2 size={13} aria-hidden="true" />
                                Share AXIAR Link
                              </>
                            )}
                          </button>

                          {activeEmbedUrl && (
                            <button
                              type="button"
                              onClick={() => setShowOfficialEmbed((p) => !p)}
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                showOfficialEmbed
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <ExternalLink size={13} aria-hidden="true" />
                              {showOfficialEmbed ? 'Hide Official Embed' : 'Official Embed'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {showOfficialEmbed && activeEmbedUrl && (
                      <div className="rounded-2xl overflow-hidden border border-[var(--border-strong)] bg-black">
                        <iframe
                          title={`${activeExternal.title} official player`}
                          src={activeEmbedUrl}
                          width="100%"
                          height={activeExternal.source === 'spotify' ? '352' : '315'}
                          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                          loading="lazy"
                          className="block w-full border-0"
                        />
                      </div>
                    )}

                    <div className="space-y-0.5">
                      {activeExternal.tracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.id}-${idx}`}
                          track={track}
                          index={idx}
                          isActive={currentTrack?.id === track.id}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.id)}
                          canDelete={false}
                          onPlay={(t) => onPlayTrack(t, activeExternal.tracks)}
                          onToggleLike={onToggleLike}
                          onAddToQueue={onAddToQueue}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
