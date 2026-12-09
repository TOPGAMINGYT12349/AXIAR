import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  ChevronRight,
  Copy,
  Disc3,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Moon,
  Plus,
  Radio,
  Share2,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { useTrackMenu, type SleepTimerOption } from '../context/TrackMenuContext';
import { formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';

type ActiveSubmenu = 'playlist' | 'sleep' | 'share' | null;

const SLEEP_OPTIONS: Array<{ label: string; option: SleepTimerOption }> = [
  { label: '5 minutes', option: { type: 'minutes', minutes: 5 } },
  { label: '10 minutes', option: { type: 'minutes', minutes: 10 } },
  { label: '15 minutes', option: { type: 'minutes', minutes: 15 } },
  { label: '30 minutes', option: { type: 'minutes', minutes: 30 } },
  { label: '45 minutes', option: { type: 'minutes', minutes: 45 } },
  { label: '60 minutes', option: { type: 'minutes', minutes: 60 } },
  { label: 'End of track', option: { type: 'end-of-track' } },
];

export const TrackContextMenu: React.FC = () => {
  const ctx = useTrackMenu();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [submenu, setSubmenu] = useState<ActiveSubmenu>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const menuState = ctx?.menuState ?? null;
  const creditsTrack = ctx?.creditsTrack ?? null;
  const handlers = ctx?.handlers;

  useEffect(() => {
    setSubmenu(null);
    setNewPlaylistName('');
  }, [menuState?.track.id, menuState?.x, menuState?.y]);

  // Close on outside click, scroll, or keyboard shortcut
  useEffect(() => {
    if (!menuState || !ctx || !handlers) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        ctx.closeTrackMenu();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') ctx.closeTrackMenu();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        ctx.closeTrackMenu();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'l' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onToggleLike(menuState.track);
        ctx.closeTrackMenu();
      } else if (key === 'q' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onAddToQueue(menuState.track);
        ctx.closeTrackMenu();
      } else if (key === 'r' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onGoToSongRadio(menuState.track);
        ctx.closeTrackMenu();
      } else if (key === 'a' && e.altKey) {
        e.preventDefault();
        handlers.onGoToArtist(menuState.track);
        ctx.closeTrackMenu();
      } else if (key === 'a' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onGoToAlbum(menuState.track);
        ctx.closeTrackMenu();
      } else if (key === 's' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onCopyShareLink(menuState.track, 'song');
        ctx.closeTrackMenu();
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuState, ctx, handlers]);

  const position = useMemo(() => {
    if (!menuState) return { left: 0, top: 0, openSubmenuLeft: false };
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const menuWidth = 268;
    const menuHeight = menuState.onRemoveFromPlaylist ? 540 : 504;
    const left = Math.max(12, Math.min(menuState.x, vw - menuWidth - 12));
    const top = Math.max(12, Math.min(menuState.y, vh - menuHeight - 16));
    const openSubmenuLeft = left + menuWidth + 225 > vw;
    return { left, top, openSubmenuLeft };
  }, [menuState]);

  if (!ctx || !handlers) return null;

  const isLiked = menuState ? handlers.likedTrackIds.has(menuState.track.id) : false;
  const isExcluded = menuState ? handlers.excludedTasteIds.has(menuState.track.id) : false;

  const subPosClass = position.openSubmenuLeft
    ? 'right-[calc(100%+6px)]'
    : 'left-[calc(100%+6px)]';

  return (
    <>
      {menuState && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Track options for ${menuState.track.title}`}
          style={{ left: position.left, top: position.top }}
          className="fixed z-[95] w-[268px] rounded-xl border border-white/15 bg-[#121622]/95 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-1.5 text-[13px] text-[var(--text-primary)] select-none animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Compact header preview */}
          <div className="flex items-center gap-2.5 px-2.5 py-2 mb-1 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            <TrackCover
              src={menuState.track.coverUrl}
              alt={menuState.track.title}
              className="w-8 h-8 rounded-md shrink-0"
              iconSize={14}
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate text-white">{menuState.track.title}</p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">{menuState.track.artist}</p>
            </div>
          </div>

          {/* Add to playlist */}
          <div
            className="relative"
            onMouseEnter={() => setSubmenu('playlist')}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => setSubmenu((prev) => (prev === 'playlist' ? null : 'playlist'))}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Plus size={15} className="text-[var(--text-secondary)] shrink-0" />
                <span className="truncate">Add to playlist</span>
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
                <kbd className="font-mono">P</kbd>
                <ChevronRight size={13} />
              </span>
            </button>

            {submenu === 'playlist' && (
              <div
                className={`absolute top-0 ${subPosClass} w-[224px] max-h-[300px] overflow-y-auto rounded-xl border border-white/15 bg-[#121622]/98 backdrop-blur-2xl shadow-2xl p-1.5 z-[96]`}
              >
                {handlers.onCreatePlaylistWithTrack && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = newPlaylistName.trim();
                      if (!clean) return;
                      handlers.onCreatePlaylistWithTrack?.(clean, menuState.track);
                      ctx.closeTrackMenu();
                    }}
                    className="flex items-center gap-1.5 p-1 mb-1 border-b border-white/10 pb-2"
                  >
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="New playlist name..."
                      className="flex-1 min-w-0 rounded-lg bg-white/[0.07] border border-white/10 px-2 py-1 text-xs text-white placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="submit"
                      className="px-2 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Add
                    </button>
                  </form>
                )}
                {handlers.playlists.length === 0 ? (
                  <p className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                    No playlists yet. Create one above!
                  </p>
                ) : (
                  handlers.playlists.map((pl) => {
                    const alreadyIn = pl.trackIds.includes(menuState.track.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          handlers.onAddToPlaylist(pl, menuState.track);
                          ctx.closeTrackMenu();
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left hover:bg-white/[0.1] transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <ListMusic size={13} className="text-[var(--text-muted)] shrink-0" />
                          <span className="truncate">{pl.name}</span>
                        </span>
                        {alreadyIn && <Check size={13} className="text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Remove from this playlist (when inside a playlist) */}
          {menuState.onRemoveFromPlaylist && (
            <button
              type="button"
              role="menuitem"
              onMouseEnter={() => setSubmenu(null)}
              onClick={() => {
                menuState.onRemoveFromPlaylist?.();
                ctx.closeTrackMenu();
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-300 transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Trash2 size={15} className="shrink-0" />
                <span className="truncate">{menuState.removeLabel || 'Remove from this playlist'}</span>
              </span>
            </button>
          )}

          {/* Save to / Remove from Liked Songs */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onToggleLike(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Heart
                size={15}
                fill={isLiked ? 'currentColor' : 'none'}
                className={isLiked ? 'text-[var(--accent)] shrink-0' : 'text-indigo-400 shrink-0'}
              />
              <span className="truncate">
                {isLiked ? 'Remove from your Liked Songs' : 'Save to your Liked Songs'}
              </span>
            </span>
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">L</kbd>
          </button>

          {/* Add to queue */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onAddToQueue(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ListPlus size={15} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">Add to queue</span>
            </span>
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">Q</kbd>
          </button>

          {/* Exclude from your taste profile */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onExcludeFromTaste(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Ban size={15} className={isExcluded ? 'text-amber-400 shrink-0' : 'text-[var(--text-secondary)] shrink-0'} />
              <span className="truncate">
                {isExcluded ? 'Include in your taste profile' : 'Exclude from your taste profile'}
              </span>
            </span>
          </button>

          {/* Sleep timer */}
          <div
            className="relative"
            onMouseEnter={() => setSubmenu('sleep')}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => setSubmenu((prev) => (prev === 'sleep' ? null : 'sleep'))}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Moon size={15} className={handlers.sleepTimerLabel ? 'text-[var(--accent)] shrink-0' : 'text-[var(--text-secondary)] shrink-0'} />
                <span className="truncate">
                  {handlers.sleepTimerLabel ? `Sleep timer (${handlers.sleepTimerLabel})` : 'Sleep timer'}
                </span>
              </span>
              <ChevronRight size={13} className="text-[var(--text-muted)] shrink-0" />
            </button>

            {submenu === 'sleep' && (
              <div
                className={`absolute top-0 ${subPosClass} w-[184px] rounded-xl border border-white/15 bg-[#121622]/98 backdrop-blur-2xl shadow-2xl p-1.5 z-[96]`}
              >
                {SLEEP_OPTIONS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      handlers.onSetSleepTimer(item.option);
                      ctx.closeTrackMenu();
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-white/[0.1] transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
                {handlers.sleepTimerLabel && (
                  <>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        handlers.onSetSleepTimer({ type: 'off' });
                        ctx.closeTrackMenu();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      Turn off timer
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="my-1.5 border-t border-white/10" />

          {/* Go to song radio */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onGoToSongRadio(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Radio size={15} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">Go to song radio</span>
            </span>
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">R</kbd>
          </button>

          {/* Go to artist */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onGoToArtist(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <User size={15} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">Go to artist</span>
            </span>
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">Alt A</kbd>
          </button>

          {/* Go to album */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              handlers.onGoToAlbum(menuState.track);
              ctx.closeTrackMenu();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Disc3 size={15} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">Go to album</span>
            </span>
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">A</kbd>
          </button>

          {/* View credits */}
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => {
              ctx.openCreditsModal(menuState.track);
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Info size={15} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">View credits</span>
            </span>
          </button>

          <div className="my-1.5 border-t border-white/10" />

          {/* Share */}
          <div
            className="relative"
            onMouseEnter={() => setSubmenu('share')}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => setSubmenu((prev) => (prev === 'share' ? null : 'share'))}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Share2 size={15} className="text-[var(--text-secondary)] shrink-0" />
                <span className="truncate">Share</span>
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
                <kbd className="font-mono">S</kbd>
                <ChevronRight size={13} />
              </span>
            </button>

            {submenu === 'share' && (
              <div
                className={`absolute bottom-0 ${subPosClass} w-[210px] rounded-xl border border-white/15 bg-[#121622]/98 backdrop-blur-2xl shadow-2xl p-1.5 z-[96]`}
              >
                <button
                  type="button"
                  onClick={() => {
                    handlers.onCopyShareLink(menuState.track, 'song');
                    ctx.closeTrackMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Copy size={13} className="text-[var(--text-muted)] shrink-0" />
                  <span>Copy Song Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handlers.onCopyShareLink(menuState.track, 'listen-along');
                    ctx.closeTrackMenu();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Users size={13} className="text-emerald-400 shrink-0" />
                  <span>Copy Listen Along Link</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Song Credits Modal */}
      {creditsTrack && (
        <div
          className="fixed inset-0 z-[98] bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
          onClick={ctx.closeCreditsModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Credits for ${creditsTrack.title}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0e1320]/95 backdrop-blur-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h3 className="text-base font-semibold text-white">Track Credits</h3>
              <button
                type="button"
                onClick={ctx.closeCreditsModal}
                aria-label="Close credits"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3.5">
                <TrackCover
                  src={creditsTrack.coverUrl}
                  alt={creditsTrack.title}
                  className="w-16 h-16 rounded-xl shrink-0"
                  iconSize={24}
                />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-white truncate">{creditsTrack.title}</p>
                  <p className="text-sm text-[var(--text-secondary)] truncate">{creditsTrack.artist}</p>
                </div>
              </div>
              <div className="space-y-3 rounded-xl bg-white/[0.04] border border-white/10 p-4 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Performed by</span>
                  <span className="text-white font-medium text-right">{creditsTrack.artist}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Album / Release</span>
                  <span className="text-white font-medium text-right truncate max-w-[220px]">
                    {creditsTrack.album || 'Single'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Genre</span>
                  <span className="text-white font-medium">{creditsTrack.genre}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Duration</span>
                  <span className="text-white font-mono-tabular">{formatTime(creditsTrack.durationSec)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Catalog Source</span>
                  <span className="text-white font-medium">
                    {creditsTrack.externalSource === 'spotify'
                      ? 'Spotify / AXIAR Global'
                      : creditsTrack.externalSource === 'youtube'
                        ? 'YT Music / AXIAR Global'
                        : creditsTrack.uploaderName || 'AXIAR Studio'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-muted)]">Audio Engine</span>
                  <span className="text-[var(--accent)] font-medium">AXIAR 48 kHz 32-bit DSP</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
