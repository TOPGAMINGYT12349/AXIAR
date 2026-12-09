import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioWaveform,
  Car,
  CheckCircle2,
  ChevronDown,
  Download,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Maximize2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import type { LyricsState } from '../hooks/useLyrics';
import type { FpsTarget, QualityTier, RepeatMode, Track, UserPlaylist } from '../types/music';
import { isTrackDownloadable } from '../utils/offlineStorage';
import { formatTime } from '../utils/playerState';
import { AnimatedLyricsStage } from './AnimatedLyricsStage';
import { AudioVisualizerCanvas } from './AudioVisualizerCanvas';
import { NomusLogo } from './NomusLogo';
import { PrecisionScrubBar } from './PrecisionScrubBar';
import { TrackCover } from './TrackCover';

interface NowPlayingSheetProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  fpsTarget: FpsTarget;
  qualityTier?: QualityTier;
  analyser: AnalyserNode | null;
  isLiked: boolean;
  isDownloaded?: boolean;
  isDownloading?: boolean;
  playlists: UserPlaylist[];
  queue: Track[];
  queueIndex: number;
  lyrics: LyricsState;
  playbackError: string | null;
  soundActive?: boolean;
  soundLabel?: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onChangeFpsTarget: (fps: FpsTarget) => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload?: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
  onPlayFromQueue: (track: Track) => void;
  onOpenLyrics: () => void;
  onOpenSoundEnhancer?: () => void;
  onOpenCarMode?: () => void;
  onOpenAlbum?: (albumTitle: string, artist?: string) => void;
}

export const NowPlayingSheet: React.FC<NowPlayingSheetProps> = ({
  open,
  track,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeat,
  fpsTarget,
  qualityTier = 'high',
  analyser,
  isLiked,
  isDownloaded = false,
  isDownloading = false,
  playlists,
  queue,
  queueIndex,
  lyrics,
  playbackError,
  soundActive = false,
  soundLabel = 'Dolby EQ',
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onChangeFpsTarget,
  onToggleLike,
  onToggleDownload,
  onAddToPlaylist,
  onPlayFromQueue,
  onOpenLyrics,
  onOpenSoundEnhancer,
  onOpenCarMode,
  onOpenAlbum,
}) => {
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'lyrics' | 'queue'>('lyrics');
  const [mobilePanel, setMobilePanel] = useState<'player' | 'lyrics' | 'queue'>('player');
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleArtTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleArtTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      triggerHaptic('tap');
      if (dx < 0) onNext();
      else onPrev();
    } else if (dy > 84 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      triggerHaptic('tap');
      onClose();
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const toggleNativeFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some iframes; stage still fills 100% viewport.
    }
  };

  const safeDuration = Math.max(1, duration || track?.durationSec || 1);

  return (
    <AnimatePresence>
      {open && track && (
        <motion.div
          key="now-playing-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={`Full-Screen Player: ${track.title}`}
          data-testid="axiar-fullscreen-player"
          initial={{ y: '100%', opacity: 0.7 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0.7 }}
          transition={{ type: 'spring', stiffness: 300, damping: 32 }}
          className="fixed inset-0 z-50 bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col overflow-hidden"
        >
          {/* Ambient Artwork Background (lightweight static gradient in Low/Medium mode for zero lag) */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {qualityTier === 'high' || qualityTier === 'peak' ? (
              <>
                {track.coverUrl && (
                  <img
                    key={track.coverUrl}
                    src={track.coverUrl}
                    alt=""
                    className="w-full h-full object-cover scale-110 blur-[56px] opacity-28 saturate-150 transition-opacity duration-500"
                  />
                )}
                <div
                  className="absolute -top-28 -left-24 w-[440px] h-[440px] rounded-full blur-[96px] opacity-25"
                  style={{ background: 'rgba(var(--visualizer-rgb), 0.34)' }}
                />
                <div
                  className="absolute -bottom-32 -right-24 w-[460px] h-[460px] rounded-full blur-[100px] opacity-20"
                  style={{ background: 'rgba(var(--visualizer-rgb), 0.24)' }}
                />
              </>
            ) : (
              <div
                className="absolute inset-0 opacity-30"
                style={{
                  background:
                    'radial-gradient(circle at 25% 20%, rgba(var(--visualizer-rgb), 0.25), transparent 60%)',
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-[var(--bg-canvas)]/72 via-[var(--bg-canvas)]/82 to-[var(--bg-canvas)]/96" />
          </div>

          {/* Top Bar */}
          <header className="relative z-10 h-16 px-4 sm:px-8 flex items-center justify-between border-b border-[var(--border-subtle)]/80 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                onClick={onClose}
                aria-label="Close Full-Screen Player"
                className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronDown size={20} aria-hidden="true" />
              </motion.button>
              <div className="hidden sm:flex items-center gap-2.5 min-w-0">
                <NomusLogo variant="icon" size="sm" />
                <div className="min-w-0">
                  <p className="font-display text-xs font-bold tracking-[0.26em] text-[var(--text-primary)]">
                    AXIAR STAGE
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {onOpenAlbum && track.album ? (
                      <button
                        type="button"
                        onClick={() => onOpenAlbum(track.album, track.artist)}
                        className="hover:text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {track.album}
                      </button>
                    ) : (
                      track.album
                    )}{' '}
                    · {track.genre}
                  </p>
                </div>
              </div>
            </div>

            {/* Mobile Panel Switcher */}
            <div
              role="tablist"
              aria-label="Full-screen player panels"
              className="flex lg:hidden p-1 rounded-xl bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)]"
            >
              {(
                [
                  { id: 'player', label: 'Player' },
                  { id: 'lyrics', label: 'Lyrics' },
                  { id: 'queue', label: `Queue (${queue.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mobilePanel === tab.id}
                  onClick={() => setMobilePanel(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    mobilePanel === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {onOpenCarMode && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('confirm');
                    onClose();
                    onOpenCarMode();
                  }}
                  title="Launch Android Auto / Car Mode"
                  aria-label="Open Android Auto Car Mode"
                  className="min-w-[40px] min-h-[40px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Car size={15} aria-hidden="true" />
                  <span className="hidden md:inline">Car Mode</span>
                </button>
              )}

              {onOpenSoundEnhancer && (
                <button
                  type="button"
                  onClick={onOpenSoundEnhancer}
                  title={`Sound Enhancer: ${soundLabel}`}
                  aria-label={`Open Sound Enhancer (${soundLabel})`}
                  className={`min-w-[40px] min-h-[40px] px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    soundActive
                      ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50'
                  }`}
                >
                  <AudioWaveform size={15} aria-hidden="true" />
                  <span className="hidden md:inline">{soundActive ? soundLabel : 'Dolby EQ'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLyrics();
                }}
                title="Dedicated Karaoke Lyrics Screen"
                aria-label="Open dedicated full-screen lyrics"
                className="min-w-[40px] min-h-[40px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                <Mic2 size={15} aria-hidden="true" />
                <span className="hidden md:inline">Lyrics Focus</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleNativeFullscreen()}
                title={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                aria-label={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {isNativeFullscreen ? (
                  <Minimize2 size={16} aria-hidden="true" />
                ) : (
                  <Maximize2 size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          {/* Main 2-Column Immersive Stage */}
          <div className="relative z-10 flex-1 min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-8 py-5 lg:py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 overflow-y-auto lg:overflow-hidden">
            {/* LEFT COLUMN: Artwork + Spectrum + Controls + Volume */}
            <section
              aria-label="Playback Stage"
              className={`lg:col-span-5 xl:col-span-5 flex flex-col justify-between gap-5 min-h-0 ${
                mobilePanel !== 'player' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Artwork + Halo */}
              <div className="flex flex-col items-center justify-center gap-5 pt-1">
                <motion.div
                  onTouchStart={handleArtTouchStart}
                  onTouchEnd={handleArtTouchEnd}
                  animate={isPlaying ? { scale: [1, 1.025, 1] } : { scale: 0.98 }}
                  transition={
                    isPlaying
                      ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
                      : { duration: 0.3, ease: 'easeOut' }
                  }
                  className="relative group touch-pan-y"
                >
                  <div
                    className="pointer-events-none absolute -inset-4 rounded-[32px] blur-2xl opacity-55 transition-opacity duration-500"
                    style={{
                      background: isPlaying
                        ? 'radial-gradient(circle, rgba(var(--visualizer-rgb), 0.55) 0%, transparent 72%)'
                        : 'radial-gradient(circle, rgba(var(--visualizer-rgb), 0.22) 0%, transparent 72%)',
                    }}
                    aria-hidden="true"
                  />
                  <TrackCover
                    src={track.coverUrl}
                    alt={`${track.title} album cover`}
                    className="relative w-56 h-56 sm:w-68 sm:h-68 lg:w-72 lg:h-72 rounded-2xl border border-[var(--border-strong)] shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
                    iconSize={58}
                  />
                </motion.div>

                {/* Live Audio Spectrum Card */}
                <div className="w-full rounded-2xl nomus-surface border border-[var(--border-subtle)] px-4 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-medium text-[var(--text-muted)] tracking-wide">
                      Live Audio Spectrum
                    </span>
                    <div className="inline-flex rounded-lg bg-[var(--bg-canvas)]/90 p-0.5 border border-[var(--border-subtle)]">
                      {([60, 120] as const).map((fps) => (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => onChangeFpsTarget(fps)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono-tabular cursor-pointer transition-colors ${
                            fpsTarget === fps
                              ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {fps} FPS
                        </button>
                      ))}
                    </div>
                  </div>
                  <AudioVisualizerCanvas
                    analyser={analyser}
                    isPlaying={isPlaying}
                    fpsTarget={fpsTarget}
                    variant="expanded"
                    className="w-full h-16 block"
                  />
                </div>
              </div>

              {/* Song Info + Scrub + Transport + Volume */}
              <div className="space-y-4 pb-safe">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-2xl sm:text-[1.65rem] font-bold text-[var(--text-primary)] truncate leading-tight">
                      {track.title}
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5">
                      {track.artist}
                      {track.externalSource && (
                        <span className="text-[var(--accent)]">
                          {' '}
                          · {track.externalSource === 'spotify' ? 'Spotify Import' : 'YouTube Music'}
                        </span>
                      )}
                      {!track.externalSource &&
                        track.audioType !== 'builtin' &&
                        ` · Published by ${track.uploaderName}`}
                    </p>
                    {playbackError && (
                      <p role="alert" className="mt-1 text-xs text-rose-400">
                        {playbackError}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 relative">
                    {playlists.length > 0 && (
                      <>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => setPlaylistMenuOpen((p) => !p)}
                          aria-label={`Add ${track.title} to a playlist`}
                          className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <ListPlus size={18} aria-hidden="true" />
                        </motion.button>
                        {playlistMenuOpen && (
                          <div className="absolute right-12 bottom-12 z-30 w-52 rounded-xl nomus-surface border border-[var(--border-strong)] p-1.5 shadow-2xl">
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
                                className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] truncate cursor-pointer"
                              >
                                {pl.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {onToggleDownload && isTrackDownloadable(track) && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        disabled={isDownloading}
                        onClick={() => onToggleDownload(track)}
                        title={isDownloaded ? 'Saved offline (click to remove)' : 'Download for offline playback'}
                        aria-label={isDownloaded ? `Remove offline copy of ${track.title}` : `Download ${track.title} offline`}
                        aria-pressed={isDownloaded}
                        className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] cursor-pointer shrink-0 transition-colors ${
                          isDownloaded
                            ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/40'
                            : 'bg-[var(--bg-surface)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isDownloading ? (
                          <Loader2 size={18} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                        ) : isDownloaded ? (
                          <CheckCircle2 size={18} aria-hidden="true" />
                        ) : (
                          <Download size={18} aria-hidden="true" />
                        )}
                      </motion.button>
                    )}

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.88 }}
                      onClick={() => onToggleLike(track)}
                      aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
                      aria-pressed={isLiked}
                      className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] cursor-pointer shrink-0 transition-colors ${
                        isLiked
                          ? 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent)]/40'
                          : 'bg-[var(--bg-surface)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Heart size={19} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                    </motion.button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <PrecisionScrubBar
                    id="sheet-scrub-bar"
                    currentTime={currentTime}
                    duration={safeDuration}
                    onSeek={onSeek}
                    ariaLabel="Seek position"
                    size="large"
                    className="w-full"
                  />
                  <div className="flex items-center justify-between font-mono-tabular text-xs text-[var(--text-muted)]">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(safeDuration)}</span>
                  </div>
                </div>

                {/* Main Transport Controls */}
                <div className="flex items-center justify-between max-w-sm mx-auto">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={onToggleShuffle}
                    aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                    aria-pressed={shuffle}
                    className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-full cursor-pointer transition-colors ${
                      shuffle ? 'text-[var(--accent)] bg-[var(--accent-soft)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Shuffle size={18} aria-hidden="true" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={onPrev}
                    aria-label="Previous track"
                    className="min-w-[46px] min-h-[46px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <SkipBack size={23} fill="currentColor" aria-hidden="true" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.07 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={onTogglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="w-15 h-15 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-[0_8px_28px_rgba(var(--visualizer-rgb),0.4)] transition-colors cursor-pointer"
                  >
                    {isBuffering ? (
                      <Loader2 size={24} className="animate-spin" aria-hidden="true" />
                    ) : isPlaying ? (
                      <Pause size={24} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play size={24} fill="currentColor" className="translate-x-[2px]" aria-hidden="true" />
                    )}
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={onNext}
                    aria-label="Next track"
                    className="min-w-[46px] min-h-[46px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <SkipForward size={23} fill="currentColor" aria-hidden="true" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={onCycleRepeat}
                    aria-label={`Repeat mode: ${repeat}`}
                    className={`min-w-[42px] min-h-[42px] flex items-center justify-center rounded-full cursor-pointer transition-colors ${
                      repeat !== 'off' ? 'text-[var(--accent)] bg-[var(--accent-soft)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 size={18} aria-hidden="true" />
                    ) : (
                      <Repeat size={18} aria-hidden="true" />
                    )}
                  </motion.button>
                </div>

                {/* Integrated Volume Slider (up to 145% Distortion-Free Boost) */}
                <div className="flex items-center gap-3 px-2 pt-1 max-w-sm mx-auto w-full">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                      !isMuted && volume > 1
                        ? 'text-amber-400 hover:text-amber-300'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX size={16} aria-hidden="true" />
                    ) : (
                      <Volume2 size={16} aria-hidden="true" />
                    )}
                  </button>
                  <label htmlFor="sheet-volume-slider" className="sr-only">
                    Full-screen player volume (up to 145% studio boost)
                  </label>
                  <input
                    id="sheet-volume-slider"
                    type="range"
                    min={0}
                    max={1.45}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="nomus-range flex-1 h-4"
                  />
                  <span
                    className={`font-mono-tabular text-[11px] w-11 text-right shrink-0 ${
                      !isMuted && volume > 1 ? 'text-amber-400 font-semibold' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {Math.round((isMuted ? 0 : volume) * 100)}%
                  </span>
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: Synchronized Karaoke Lyrics & Up Next Queue */}
            <section
              aria-label="Lyrics and Queue"
              className={`lg:col-span-7 xl:col-span-7 flex flex-col min-h-[420px] lg:min-h-0 rounded-3xl nomus-surface border border-[var(--border-subtle)] overflow-hidden ${
                mobilePanel === 'player' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Desktop Panel Tabs */}
              <div className="hidden lg:flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] shrink-0">
                <div className="inline-flex p-1 rounded-xl bg-[var(--bg-canvas)]/70 border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setRightTab('lyrics')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      rightTab === 'lyrics'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Mic2 size={13} aria-hidden="true" />
                    Live Lyrics
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('queue')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      rightTab === 'queue'
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <ListMusic size={13} aria-hidden="true" />
                    Up Next ({queue.length})
                  </button>
                </div>

                <span className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                  {rightTab === 'lyrics'
                    ? lyrics.syncedLines.length > 0
                      ? 'Word-Sync Karaoke'
                      : lyrics.plainLines.length > 0
                        ? 'Standard Lyrics'
                        : 'LRCLIB'
                    : `Track ${Math.max(1, queueIndex + 1)} of ${Math.max(1, queue.length)}`}
                </span>
              </div>

              {/* Lyrics Stage or Queue List */}
              <div className="flex-1 min-h-0 overflow-hidden">
                {(mobilePanel === 'lyrics' || (mobilePanel === 'player' && rightTab === 'lyrics')) && (
                  <AnimatedLyricsStage
                    track={track}
                    lyrics={lyrics}
                    currentTime={currentTime}
                    duration={duration}
                    isPlaying={isPlaying}
                    onSeek={onSeek}
                    size="stage"
                  />
                )}

                {(mobilePanel === 'queue' || (mobilePanel === 'player' && rightTab === 'queue')) && (
                  <div className="h-full overflow-y-auto p-4 sm:p-5 space-y-1.5">
                    {queue.length === 0 ? (
                      <div className="py-20 text-center text-xs text-[var(--text-muted)]">
                        Queue is empty. Play any track or playlist to build Up Next.
                      </div>
                    ) : (
                      queue.map((item, idx) => {
                        const active = idx === queueIndex || item.id === track.id;
                        return (
                          <button
                            key={`${item.id}-${idx}`}
                            type="button"
                            onClick={() => onPlayFromQueue(item)}
                            className={`w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-[var(--accent-soft)] border border-[var(--accent)]/40'
                                : 'hover:bg-[var(--bg-surface-hover)] border border-transparent'
                            }`}
                          >
                            <div className="relative shrink-0">
                              <TrackCover
                                src={item.coverUrl}
                                alt={item.title}
                                className="w-11 h-11 rounded-lg"
                                iconSize={16}
                              />
                              {active && isPlaying && (
                                <span
                                  className="absolute inset-0 rounded-lg bg-black/45 flex items-end justify-center gap-[2px] pb-2"
                                  aria-hidden="true"
                                >
                                  <span className="w-[3px] h-3.5 rounded-full bg-[var(--accent)] axiar-eq-bar" />
                                  <span className="w-[3px] h-3.5 rounded-full bg-[var(--accent)] axiar-eq-bar" />
                                  <span className="w-[3px] h-3.5 rounded-full bg-[var(--accent)] axiar-eq-bar" />
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm font-medium truncate ${
                                  active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {item.title}
                              </p>
                              <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                                {item.artist}
                              </p>
                            </div>
                            <span className="font-mono-tabular text-xs text-[var(--text-muted)] shrink-0">
                              {formatTime(item.durationSec)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
