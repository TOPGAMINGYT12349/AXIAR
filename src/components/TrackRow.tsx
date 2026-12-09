import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderPlus,
  Heart,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import type { Track, UserPlaylist } from '../types/music';
import { useTrackMenu } from '../context/TrackMenuContext';
import { isTrackDownloadable } from '../utils/offlineStorage';
import { formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';

const EqualizerBars: React.FC = () => (
  <span className="inline-flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
    <span className="axiar-eq-bar w-[2.5px] h-full rounded-full bg-current" />
    <span className="axiar-eq-bar axiar-eq-bar-2 w-[2.5px] h-full rounded-full bg-current" />
    <span className="axiar-eq-bar axiar-eq-bar-3 w-[2.5px] h-full rounded-full bg-current" />
  </span>
);

interface TrackRowProps {
  track: Track;
  index: number;
  isActive: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  isDownloaded?: boolean;
  isDownloading?: boolean;
  canDelete: boolean;
  playlists?: UserPlaylist[];
  onPlay: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload?: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist?: (playlist: UserPlaylist, track: Track) => void;
  onDelete?: (track: Track) => void;
  removeLabel?: string;
  onRemoveFromPlaylist?: (track: Track) => void;
  onOpenAlbum?: (albumTitle: string, artist?: string) => void;
}

export const TrackRow: React.FC<TrackRowProps> = React.memo(
  ({
    track,
    index,
    isActive,
    isPlaying,
    isLiked,
    isDownloaded = false,
    isDownloading = false,
    canDelete,
    playlists = [],
    onPlay,
    onToggleLike,
    onToggleDownload,
    onAddToQueue,
    onAddToPlaylist,
    onDelete,
    removeLabel,
    onRemoveFromPlaylist,
    onOpenAlbum,
  }) => {
    const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
    const trackMenu = useTrackMenu();

    const handleOpenContextMenu = (x: number, y: number) => {
      if (!trackMenu) return;
      trackMenu.openTrackMenu(track, x, y, {
        onRemoveFromPlaylist: onRemoveFromPlaylist ? () => onRemoveFromPlaylist(track) : undefined,
        removeLabel,
      });
    };

    const sourceLabel =
      track.externalSource === 'spotify'
        ? 'Spotify'
        : track.externalSource === 'youtube'
          ? 'YouTube Music'
          : track.audioType === 'builtin'
            ? 'AXIAR Studio'
            : track.audioType === 'local'
              ? 'Local Device'
              : `Published by ${track.uploaderName}`;

    return (
      <div
        onContextMenu={(e) => {
          if (!trackMenu) return;
          e.preventDefault();
          handleOpenContextMenu(e.clientX, e.clientY);
        }}
        className={`axiar-row-hover group relative flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-2.5 rounded-xl border ${
          isActive
            ? 'axiar-row-active bg-[var(--bg-elevated)] border-[var(--border-strong)]'
            : 'bg-transparent border-transparent hover:bg-[var(--bg-surface)] hover:border-[var(--border-subtle)]'
        }`}
      >
        {/* Index / Play trigger / Live Equalizer */}
        <button
          type="button"
          onClick={() => onPlay(track)}
          aria-label={isActive && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className={`axiar-press min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
            isActive
              ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isActive && isPlaying ? (
            <>
              <span className="group-hover:hidden flex items-center justify-center">
                <EqualizerBars />
              </span>
              <Pause size={16} fill="currentColor" className="hidden group-hover:block" aria-hidden="true" />
            </>
          ) : isActive ? (
            <Play size={16} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
          ) : (
            <>
              <span className="font-mono-tabular text-xs group-hover:hidden">
                {String(index + 1).padStart(2, '0')}
              </span>
              <Play
                size={15}
                fill="currentColor"
                className="hidden group-hover:block translate-x-[1px] text-[var(--accent)]"
                aria-hidden="true"
              />
            </>
          )}
        </button>

      {/* Cover & Primary Title/Artist */}
      <button
        type="button"
        onClick={() => onPlay(track)}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
      >
        <TrackCover
          src={track.coverUrl}
          alt={`${track.title} album cover`}
          className="w-11 h-11 rounded-lg nomus-motion group-hover:scale-[1.03]"
          iconSize={18}
        />
        <div className="min-w-0 flex-1">
          <p
            className={`text-sm font-medium truncate ${
              isActive ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {track.title}
          </p>
          <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
            <span>{track.artist}</span>
            <span aria-hidden="true" className="mx-1.5 text-[var(--text-muted)]">
              ·
            </span>
            <span>{track.genre}</span>
            <span className="hidden md:inline">
              <span aria-hidden="true" className="mx-1.5 text-[var(--text-muted)]">
                ·
              </span>
              <span>{sourceLabel}</span>
            </span>
          </p>
        </div>
      </button>

      {/* Album (Desktop) */}
      <div className="hidden lg:block w-40 min-w-0 text-xs text-[var(--text-muted)] truncate">
        {onOpenAlbum && track.album ? (
          <button
            type="button"
            onClick={() => onOpenAlbum(track.album, track.artist)}
            title={`Open album: ${track.album}`}
            className="max-w-full truncate text-left hover:text-[var(--accent)] hover:underline transition-colors cursor-pointer"
          >
            {track.album}
          </button>
        ) : (
          track.album
        )}
      </div>

      {/* Play count (Desktop) */}
      <div className="hidden xl:block w-20 text-right font-mono-tabular text-xs text-[var(--text-muted)]">
        {track.playCount.toLocaleString()}
      </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0 relative">
          <button
            type="button"
            onClick={() => onToggleLike(track)}
            aria-label={isLiked ? `Remove ${track.title} from likes` : `Like ${track.title}`}
            aria-pressed={isLiked}
            className={`axiar-press min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              isLiked
                ? 'text-[var(--accent)] hover:bg-[var(--bg-elevated)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <Heart size={16} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>

          {onToggleDownload && isTrackDownloadable(track) && (
            <button
              type="button"
              disabled={isDownloading}
              onClick={() => onToggleDownload(track)}
              title={isDownloaded ? 'Available offline (click to remove)' : 'Download for offline playback'}
              aria-label={
                isDownloaded
                  ? `Remove offline download for ${track.title}`
                  : `Download ${track.title} for offline playback`
              }
              aria-pressed={isDownloaded}
              className={`axiar-press min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                isDownloaded
                  ? 'text-emerald-400 hover:bg-emerald-500/10'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {isDownloading ? (
                <Loader2 size={15} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
              ) : isDownloaded ? (
                <CheckCircle2 size={15} aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
            </button>
          )}

        {playlists.length > 0 && onAddToPlaylist && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setPlaylistMenuOpen((prev) => !prev)}
              aria-label={`Add ${track.title} to playlist`}
              className="hidden sm:flex min-w-[34px] min-h-[34px] items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              <FolderPlus size={15} aria-hidden="true" />
            </button>
            {playlistMenuOpen && (
              <div className="absolute right-0 top-10 z-30 w-48 rounded-xl nomus-surface border border-[var(--border-strong)] p-1.5 shadow-2xl">
                <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Add to playlist
                </p>
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddToPlaylist(pl, track);
                      setPlaylistMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] truncate cursor-pointer"
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => onAddToQueue(track)}
          aria-label={`Add ${track.title} to queue`}
          className="hidden sm:flex min-w-[34px] min-h-[34px] items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
        >
          <ListPlus size={16} aria-hidden="true" />
        </button>

        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={() => onRemoveFromPlaylist(track)}
            aria-label={removeLabel || `Remove ${track.title} from playlist`}
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}

        {canDelete && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(track)}
            aria-label={`Delete uploaded track ${track.title}`}
            className="min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}

          <span className="font-mono-tabular text-xs text-[var(--text-muted)] w-11 text-right">
            {formatTime(track.durationSec)}
          </span>

          {trackMenu && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                handleOpenContextMenu(rect.right - 240, rect.bottom + 6);
              }}
              aria-label={`More options for ${track.title}`}
              title="More options (or right-click)"
              className="axiar-press min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }
);
TrackRow.displayName = 'TrackRow';
