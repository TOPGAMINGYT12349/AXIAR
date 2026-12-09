import React from 'react';
import { motion } from 'motion/react';
import {
  AppWindow,
  AudioWaveform,
  BarChart3,
  Car,
  CheckCircle2,
  Compass,
  Download,
  Heart,
  Library,
  ListMusic,
  Loader2,
  Maximize2,
  MessageCircle,
  Mic2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppView, FpsTarget, QualityTier, RepeatMode, Track } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { formatTime } from '../utils/playerState';
import { AudioVisualizerCanvas } from './AudioVisualizerCanvas';
import { NomusLogo } from './NomusLogo';
import { PrecisionScrubBar } from './PrecisionScrubBar';
import { TrackCover } from './TrackCover';

interface PlayerDockProps {
  currentTrack: Track | null;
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
  beatFxEnabled?: boolean;
  analyser: AnalyserNode | null;
  isLiked: boolean;
  isDownloaded?: boolean;
  isDownloading?: boolean;
  isHost: boolean;
  activeView: AppView;
  queueOpen: boolean;
  lyricsOpen: boolean;
  widgetOpen: boolean;
  soundActive?: boolean;
  soundLabel?: string;
  playbackError: string | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFps: () => void;
  onToggleLike: (track: Track) => void;
  onToggleDownload?: (track: Track) => void;
  onToggleQueue: () => void;
  onToggleLyrics: () => void;
  onToggleWidget: () => void;
  onOpenSoundEnhancer?: () => void;
  onOpenCarMode?: () => void;
  onOpenNowPlaying: () => void;
  onNavigate: (view: AppView) => void;
  guestRemainingLabel?: string | null;
  onOpenLogin?: () => void;
  sleepTimerLabel?: string | null;
}

export const PlayerDock: React.FC<PlayerDockProps> = ({
  currentTrack,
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
  beatFxEnabled = true,
  analyser,
  isLiked,
  isDownloaded = false,
  isDownloading = false,
  isHost: _isHost,
  activeView,
  queueOpen,
  lyricsOpen,
  widgetOpen,
  soundActive = false,
  soundLabel = 'Dolby EQ',
  playbackError,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFps,
  onToggleLike,
  onToggleDownload,
  onToggleQueue,
  onToggleLyrics,
  onToggleWidget,
  onOpenSoundEnhancer,
  onOpenCarMode,
  onOpenNowPlaying,
  onNavigate,
  guestRemainingLabel = null,
  onOpenLogin,
  sleepTimerLabel = null,
}) => {
  const safeDuration = Math.max(1, duration || currentTrack?.durationSec || 1);
  const progressRatio = Math.min(1, Math.max(0, currentTime / safeDuration));

  const mobileTabs: { id: AppView; label: string; icon: React.ReactNode }[] = [
    { id: 'discover', label: 'Discover', icon: <Compass size={18} aria-hidden="true" /> },
    { id: 'search', label: 'Search', icon: <Search size={18} aria-hidden="true" /> },
    { id: 'library', label: 'Library', icon: <Library size={18} aria-hidden="true" /> },
    { id: 'analytics', label: 'Stats', icon: <BarChart3 size={18} aria-hidden="true" /> },
    { id: 'connect', label: 'Chat', icon: <MessageCircle size={18} aria-hidden="true" /> },
  ];

  return (
    <>
      {/* Desktop Master Player Bar */}
      <footer
        aria-label="Audio player controls"
        className="hidden lg:flex h-[84px] shrink-0 nomus-sidebar border-t px-5 items-center justify-between gap-3 z-30"
      >
        {/* Left: AXIAR Emblem + Track Info + Like */}
        <div className="flex items-center gap-2.5 w-[24%] min-w-[190px] max-w-[310px]">
          {currentTrack ? (
            <>
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={onOpenNowPlaying}
                title="Open AXIAR Full-Screen Stage"
                aria-label={`Open full player for ${currentTrack.title}`}
                className={`shrink-0 rounded-lg overflow-hidden cursor-pointer ${
                  isPlaying && beatFxEnabled ? 'axiar-beat-react' : ''
                }`}
              >
                <TrackCover
                  src={currentTrack.coverUrl}
                  alt={`${currentTrack.title} artwork`}
                  className="w-12 h-12 rounded-lg border border-[var(--border-subtle)]"
                  iconSize={20}
                />
              </motion.button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onOpenNowPlaying}
                  className="block text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent)] truncate max-w-full text-left transition-colors cursor-pointer"
                >
                  {currentTrack.title}
                </button>
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {playbackError ? (
                    <span className="text-rose-400">{playbackError}</span>
                  ) : (
                    <>
                      {currentTrack.artist} · {currentTrack.genre}
                    </>
                  )}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.86 }}
                onClick={() => onToggleLike(currentTrack)}
                aria-label={isLiked ? `Unlike ${currentTrack.title}` : `Like ${currentTrack.title}`}
                aria-pressed={isLiked}
                className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
                  isLiked
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Heart size={16} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
              </motion.button>
              {onToggleDownload && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.86 }}
                  disabled={isDownloading}
                  onClick={() => onToggleDownload(currentTrack)}
                  title={
                    isDownloaded
                      ? 'Saved offline — plays without internet (click to remove)'
                      : 'Download song for offline playback'
                  }
                  aria-label={
                    isDownloaded
                      ? `Remove offline copy of ${currentTrack.title}`
                      : `Download ${currentTrack.title} for offline playback`
                  }
                  aria-pressed={isDownloaded}
                  className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                    isDownloaded
                      ? 'text-emerald-400 hover:bg-emerald-500/10'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isDownloading ? (
                    <Loader2 size={15} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                  ) : isDownloaded ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : (
                    <Download size={15} aria-hidden="true" />
                  )}
                </motion.button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <NomusLogo variant="icon" size="sm" className="w-8 h-8" />
              <p className="text-xs text-[var(--text-muted)] truncate">Select a track to begin listening</p>
            </div>
          )}
        </div>

        {/* Center: Transport & Scrubbing */}
        <div className="flex flex-col items-center justify-center flex-1 min-w-[260px] max-w-[460px] gap-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              aria-pressed={shuffle}
              className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                shuffle
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Shuffle size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onPrev();
              }}
              aria-label="Previous track"
              className="axiar-press min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <SkipBack size={18} fill="currentColor" aria-hidden="true" />
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                triggerHaptic('confirm');
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Pause playback' : 'Play current track'}
              className={`w-10 h-10 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center transition-colors cursor-pointer ${
                isPlaying ? (beatFxEnabled ? 'axiar-beat-react axiar-play-glow' : 'axiar-play-glow') : ''
              }`}
            >
              {isBuffering ? (
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" aria-hidden="true" />
              ) : (
                <Play size={18} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
              )}
            </motion.button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onNext();
              }}
              aria-label="Next track"
              className="axiar-press min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <SkipForward size={18} fill="currentColor" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={`Repeat mode: ${repeat}`}
              className={`min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                repeat !== 'off'
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {repeat === 'one' ? (
                <Repeat1 size={15} aria-hidden="true" />
              ) : (
                <Repeat size={15} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5">
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 text-right shrink-0">
              {formatTime(currentTime)}
            </span>
            <PrecisionScrubBar
              id="desktop-scrub-bar"
              currentTime={currentTime}
              duration={safeDuration}
              onSeek={onSeek}
              ariaLabel="Seek audio timeline"
              size="compact"
              className="flex-1"
            />
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 shrink-0">
              {formatTime(safeDuration)}
            </span>
          </div>
        </div>

        {/* Right: Guest Preview / Sleep Timer / Visualizer / Lyrics / Widget / FPS / Volume / Queue & Expand */}
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {guestRemainingLabel && onOpenLogin && (
            <button
              type="button"
              onClick={onOpenLogin}
              title="Sign in for unlimited ad-free listening"
              className="axiar-press hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-[10px] font-semibold font-mono-tabular whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={10} aria-hidden="true" />
              <span>{guestRemainingLabel}</span>
            </button>
          )}

          {sleepTimerLabel && (
            <span
              title={`Sleep timer active: ${sleepTimerLabel}`}
              className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-[var(--accent)] text-[10px] font-mono-tabular font-semibold whitespace-nowrap shrink-0"
            >
              <Moon size={10} aria-hidden="true" />
              <span>{sleepTimerLabel}</span>
            </span>
          )}

          <AudioVisualizerCanvas
            analyser={analyser}
            isPlaying={isPlaying}
            fpsTarget={fpsTarget}
            qualityTier={qualityTier}
            beatFxEnabled={beatFxEnabled}
            emitGlobalBeat={true}
            variant="compact"
            className="w-16 h-7 hidden 2xl:block"
          />

          {onOpenSoundEnhancer && (
            <button
              type="button"
              onClick={onOpenSoundEnhancer}
              aria-label={`Open Sound Enhancer (${soundLabel})`}
              aria-pressed={soundActive}
              title={`Sound Enhancer: ${soundLabel}`}
              className={`min-h-[34px] px-2 flex items-center gap-1 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                soundActive
                  ? 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent)]/40'
                  : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <AudioWaveform size={15} aria-hidden="true" />
              <span className="hidden 2xl:inline text-[11px] font-semibold whitespace-nowrap">
                {soundActive ? soundLabel : 'EQ'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLyrics}
            aria-label="Toggle synchronized lyrics"
            aria-pressed={lyricsOpen}
            title="Synchronized Lyrics"
            className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              lyricsOpen
                ? 'text-[var(--accent)] bg-[var(--bg-elevated)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Mic2 size={15} aria-hidden="true" />
          </button>

          {onOpenCarMode && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('confirm');
                onOpenCarMode();
              }}
              aria-label="Open Android Auto Car Mode"
              title="Android Auto / Car Mode"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <Car size={15} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleWidget}
            aria-label="Toggle AXIAR desktop widget"
            aria-pressed={widgetOpen}
            title="Desktop Mini Widget"
            className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              widgetOpen
                ? 'text-[var(--accent)] bg-[var(--bg-elevated)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <AppWindow size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleFps}
            aria-label={`Switch display cadence (currently ${fpsTarget} FPS)`}
            className="min-h-[30px] px-2 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] font-mono-tabular text-[10px] font-medium text-[var(--accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {fpsTarget} FPS
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className={`min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg cursor-pointer transition-colors ${
                !isMuted && volume > 1
                  ? 'text-amber-400 hover:text-amber-300'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isMuted || volume === 0 ? (
                <VolumeX size={15} aria-hidden="true" />
              ) : (
                <Volume2 size={15} aria-hidden="true" />
              )}
            </button>
            <label htmlFor="desktop-volume-slider" className="sr-only">
              Playback volume (up to 145% distortion-free boost)
            </label>
            <input
              id="desktop-volume-slider"
              type="range"
              min={0}
              max={1.45}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}% (Studio Limiter protects audio up to 145%)`}
              className="nomus-range w-16 h-4"
            />
            <span
              className={`hidden 2xl:inline-block font-mono-tabular text-[10px] w-8 text-right shrink-0 ${
                !isMuted && volume > 1 ? 'text-amber-400 font-semibold' : 'text-[var(--text-muted)]'
              }`}
            >
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleQueue}
            aria-label="Toggle playback queue"
            aria-pressed={queueOpen}
            className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              queueOpen
                ? 'text-[var(--accent)] bg-[var(--bg-elevated)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ListMusic size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenNowPlaying}
            aria-label="Expand Now Playing view"
            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Maximize2 size={14} aria-hidden="true" />
          </button>
        </div>
      </footer>

      {/* Mobile Compact Bottom Anchor (Mini-Player + 4/5-Tab Nav <= 15% of viewport height) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 nomus-header border-t pb-safe">
        {currentTrack && (
          <div className="relative h-12 px-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--border-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] origin-left"
                style={{ transform: `scaleX(${progressRatio})` }}
              />
            </div>

            <button
              type="button"
              onClick={onOpenNowPlaying}
              aria-label={`Expand Now Playing for ${currentTrack.title}`}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <TrackCover
                src={currentTrack.coverUrl}
                alt={`${currentTrack.title} cover`}
                className="w-8 h-8 rounded-md"
                iconSize={14}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate leading-tight">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate leading-tight mt-0.5">
                  {currentTrack.artist}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              {onOpenCarMode && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('confirm');
                    onOpenCarMode();
                  }}
                  aria-label="Launch Car Mode"
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <Car size={16} aria-hidden="true" />
                </button>
              )}
              {onOpenSoundEnhancer && (
                <button
                  type="button"
                  onClick={onOpenSoundEnhancer}
                  aria-label={`Open Sound Enhancer (${soundLabel})`}
                  className={`min-w-[38px] min-h-[44px] flex items-center justify-center cursor-pointer ${
                    soundActive ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <AudioWaveform size={16} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleLyrics}
                aria-label="Open lyrics"
                className={`min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer ${
                  lyricsOpen ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Mic2 size={16} aria-hidden="true" />
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="min-w-[42px] min-h-[42px] flex items-center justify-center text-[var(--accent)] cursor-pointer"
              >
                {isBuffering ? (
                  <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                ) : isPlaying ? (
                  <Pause size={18} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={18} fill="currentColor" aria-hidden="true" />
                )}
              </motion.button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next track"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
              >
                <SkipForward size={17} fill="currentColor" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <nav
          aria-label="Mobile navigation"
          className="grid grid-cols-5 h-14 items-center"
        >
          {mobileTabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
};
