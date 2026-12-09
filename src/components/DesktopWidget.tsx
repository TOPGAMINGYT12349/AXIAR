import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  GripHorizontal,
  Heart,
  Maximize2,
  Mic2,
  Pause,
  Pin,
  PinOff,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { FpsTarget, ThemeId, Track, WidgetMode } from '../types/music';
import { formatTime } from '../utils/playerState';
import { AudioVisualizerCanvas } from './AudioVisualizerCanvas';
import { NomusLogo } from './NomusLogo';
import { TrackCover } from './TrackCover';

export interface DesktopWidgetContentProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  theme: ThemeId;
  mode: WidgetMode;
  transparent: boolean;
  alwaysOnTop: boolean;
  isStandaloneWindow?: boolean;
  canPopOutPiP?: boolean;
  analyser?: AnalyserNode | null;
  fpsTarget?: FpsTarget;
  isLiked?: boolean;
  volume?: number;
  isMuted?: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onToggleMode: () => void;
  onToggleTransparent: () => void;
  onToggleAlwaysOnTop: () => void;
  onToggleLike?: (track: Track) => void;
  onVolumeChange?: (vol: number) => void;
  onToggleMute?: () => void;
  onOpenLyrics?: () => void;
  onOpenFullScreen?: () => void;
  onPopOutOSWidget?: () => void;
  onClose?: () => void;
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement>;
}

/**
 * Shared Desktop Widget UI rendered inside:
 * 1. Native Windows Document Picture-in-Picture Always-on-Top OS window (works while AXIAR is minimized)
 * 2. Standalone Windows Widget window (/?widget=1 synced via BroadcastChannel)
 * 3. Movable, resizable, glassmorphic floating in-app desktop widget
 */
export const DesktopWidgetSurface: React.FC<DesktopWidgetContentProps> = ({
  track,
  isPlaying,
  currentTime,
  duration,
  mode,
  transparent,
  alwaysOnTop,
  isStandaloneWindow = false,
  canPopOutPiP = false,
  analyser = null,
  fpsTarget = 60,
  isLiked = false,
  volume,
  isMuted = false,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onToggleMode,
  onToggleTransparent,
  onToggleAlwaysOnTop,
  onToggleLike,
  onVolumeChange,
  onToggleMute,
  onOpenLyrics,
  onOpenFullScreen,
  onPopOutOSWidget,
  onClose,
  dragHandleProps,
}) => {
  const safeDuration = Math.max(1, duration || track?.durationSec || 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  const surfaceBgClass = transparent
    ? 'bg-[var(--bg-surface)]/78 backdrop-blur-2xl'
    : 'bg-[var(--bg-surface)]';

  return (
    <div
      data-testid="nomus-desktop-widget"
      className={`relative w-full h-full flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-strong)] text-[var(--text-primary)] shadow-[0_24px_64px_rgba(0,0,0,0.5)] transition-all duration-200 ${surfaceBgClass}`}
    >
      {/* Premium Ambient Blurred Album Art Backdrop */}
      {track?.coverUrl && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src={track.coverUrl}
            alt=""
            className="w-full h-full object-cover scale-125 blur-3xl opacity-22 saturate-150 transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[var(--bg-surface)]/75 via-[var(--bg-surface)]/82 to-[var(--bg-canvas)]/92" />
        </div>
      )}

      {/* Subtle top sheen reflection */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
        aria-hidden="true"
      />

      {/* Top Drag / Control Bar */}
      <div
        {...dragHandleProps}
        className={`relative z-10 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)]/80 select-none ${
          dragHandleProps ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <NomusLogo variant="icon" size="sm" className="w-5 h-5" />
          <span className="font-display text-[11px] font-bold tracking-[0.24em] text-[var(--text-primary)] truncate">
            AXIAR
          </span>
          {isPlaying && (
            <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
              <span className="w-[2px] h-2.5 rounded-full bg-[var(--accent)] axiar-eq-bar" />
              <span className="w-[2px] h-3 rounded-full bg-[var(--accent)] axiar-eq-bar" />
              <span className="w-[2px] h-2 rounded-full bg-[var(--accent)] axiar-eq-bar" />
            </span>
          )}
          {dragHandleProps && (
            <GripHorizontal size={13} className="text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onOpenLyrics && (
            <button
              type="button"
              onClick={onOpenLyrics}
              title="Open synchronized lyrics"
              aria-label="Open lyrics from widget"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <Mic2 size={13} aria-hidden="true" />
            </button>
          )}

          {onOpenFullScreen && (
            <button
              type="button"
              onClick={onOpenFullScreen}
              title="Open Full-Screen Stage"
              aria-label="Open full-screen player from widget"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Maximize2 size={12} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTransparent}
            title={transparent ? 'Use solid widget background' : 'Use transparent glass background'}
            aria-label={transparent ? 'Disable transparent background' : 'Enable transparent background'}
            aria-pressed={transparent}
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              transparent
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {transparent ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={onToggleAlwaysOnTop}
            title={alwaysOnTop ? 'Always-on-top enabled' : 'Enable always-on-top'}
            aria-label={alwaysOnTop ? 'Disable always on top' : 'Enable always on top'}
            aria-pressed={alwaysOnTop}
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              alwaysOnTop
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {alwaysOnTop ? <Pin size={13} aria-hidden="true" /> : <PinOff size={13} aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={onToggleMode}
            title={mode === 'compact' ? 'Expand widget' : 'Switch to compact mode'}
            aria-label={mode === 'compact' ? 'Expand desktop widget' : 'Switch desktop widget to compact mode'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {mode === 'compact' ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronUp size={14} aria-hidden="true" />
            )}
          </button>

          {!isStandaloneWindow && canPopOutPiP && onPopOutOSWidget && (
            <button
              type="button"
              onClick={onPopOutOSWidget}
              title="Pop out as Always-on-Top Windows Desktop Widget (works while minimized)"
              aria-label="Pop out Windows always-on-top desktop widget"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <ExternalLink size={13} aria-hidden="true" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close desktop widget"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 transition-colors cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main Widget Body: Compact vs Expanded */}
      {mode === 'compact' ? (
        <div className="relative z-10 p-3 space-y-2.5 flex-1 flex flex-col justify-center">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <TrackCover
                src={track?.coverUrl ?? ''}
                alt={track ? `${track.title} artwork` : 'No track'}
                className="w-12 h-12 rounded-xl border border-[var(--border-subtle)] shadow-md"
                iconSize={18}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {track?.title ?? 'No track selected'}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                {track?.artist ?? 'AXIAR'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {track && onToggleLike && (
                <button
                  type="button"
                  onClick={() => onToggleLike(track)}
                  aria-label={isLiked ? 'Unlike current track' : 'Like current track'}
                  aria-pressed={isLiked}
                  className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    isLiked ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Heart size={13} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={onPrev}
                aria-label="Widget previous track"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipBack size={14} fill="currentColor" aria-hidden="true" />
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Widget pause' : 'Widget play'}
                className="w-8 h-8 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-md cursor-pointer"
              >
                {isPlaying ? (
                  <Pause size={14} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={14} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                )}
              </motion.button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Widget next track"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipForward size={14} fill="currentColor" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="space-y-1 pb-0.5">
            <label htmlFor="widget-compact-scrub" className="sr-only">
              Widget playback progress
            </label>
            <input
              id="widget-compact-scrub"
              type="range"
              min={0}
              max={safeDuration}
              step={0.5}
              value={Math.min(currentTime, safeDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="nomus-range w-full h-3"
            />
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[var(--text-muted)] pr-3">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(safeDuration)}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative z-10 p-4 flex-1 flex flex-col justify-between gap-3">
          {/* Header Row: Glowing Artwork + Track Meta + Like */}
          <div className="flex items-center gap-3.5 min-w-0">
            <motion.div
              animate={isPlaying ? { scale: [1, 1.03, 1] } : { scale: 1 }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              className="relative shrink-0"
            >
              <div
                className="pointer-events-none absolute -inset-1.5 rounded-2xl blur-lg opacity-50"
                style={{ background: 'rgba(var(--visualizer-rgb), 0.45)' }}
                aria-hidden="true"
              />
              <TrackCover
                src={track?.coverUrl ?? ''}
                alt={track ? `${track.title} album art` : 'No track'}
                className="relative w-20 h-20 rounded-xl border border-[var(--border-strong)] shadow-xl"
                iconSize={28}
              />
            </motion.div>

            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)] truncate">
                {track?.album || 'AXIAR STUDIO'}
              </p>
              <p className="mt-0.5 font-display text-base font-bold text-[var(--text-primary)] truncate">
                {track?.title ?? 'No track selected'}
              </p>
              <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                {track?.artist ?? 'Select a song to play'}
              </p>
            </div>

            {track && onToggleLike && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => onToggleLike(track)}
                aria-label={isLiked ? 'Unlike current track' : 'Like current track'}
                aria-pressed={isLiked}
                className={`w-9 h-9 rounded-xl border border-[var(--border-subtle)] flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  isLiked
                    ? 'text-[var(--accent)] bg-[var(--accent-soft)] border-[var(--accent)]/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Heart size={15} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
              </motion.button>
            )}
          </div>

          {/* Live Spectrum Visualizer */}
          <div className="rounded-xl bg-[var(--bg-canvas)]/55 border border-[var(--border-subtle)] px-3 py-1.5">
            {analyser ? (
              <AudioVisualizerCanvas
                analyser={analyser}
                isPlaying={isPlaying}
                fpsTarget={fpsTarget}
                variant="compact"
                className="w-full h-10 block"
              />
            ) : (
              <div className="h-10 flex items-end justify-between gap-1 px-1 py-1" aria-hidden="true">
                {Array.from({ length: 20 }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full bg-[var(--accent)]/80 ${
                      isPlaying ? 'axiar-eq-bar' : 'opacity-30'
                    }`}
                    style={{
                      height: isPlaying ? `${30 + ((idx * 29) % 68)}%` : '22%',
                      animationDelay: `${(idx % 5) * 0.14}s`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Smooth Progress Scrubber */}
          <div className="space-y-1">
            <label htmlFor="widget-expanded-scrub" className="sr-only">
              Seek track from desktop widget
            </label>
            <input
              id="widget-expanded-scrub"
              type="range"
              min={0}
              max={safeDuration}
              step={0.5}
              value={Math.min(currentTime, safeDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-valuetext={`${Math.round(progressPct)}%`}
              className="nomus-range w-full h-4"
            />
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[var(--text-muted)]">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(safeDuration)}</span>
            </div>
          </div>

          {/* Interactive Transport & Optional Volume */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onPrev}
                aria-label="Widget previous track"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <SkipBack size={17} fill="currentColor" aria-hidden="true" />
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.92 }}
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Widget pause' : 'Widget play'}
                className="w-11 h-11 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-[0_6px_20px_rgba(var(--visualizer-rgb),0.4)] cursor-pointer"
              >
                {isPlaying ? (
                  <Pause size={18} fill="currentColor" aria-hidden="true" />
                ) : (
                  <Play size={18} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                )}
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={onNext}
                aria-label="Widget next track"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <SkipForward size={17} fill="currentColor" aria-hidden="true" />
              </motion.button>
            </div>

            {typeof volume === 'number' && onVolumeChange && (
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'Unmute widget audio' : 'Mute widget audio'}
                  className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX size={14} aria-hidden="true" />
                  ) : (
                    <Volume2 size={14} aria-hidden="true" />
                  )}
                </button>
                <label htmlFor="widget-volume-slider" className="sr-only">
                  Widget volume
                </label>
                <input
                  id="widget-volume-slider"
                  type="range"
                  min={0}
                  max={1.45}
                  step={0.01}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="nomus-range w-16 h-3"
                />
                <span
                  className={`font-mono-tabular text-[10px] w-8 text-right shrink-0 ${
                    !isMuted && volume > 1 ? 'text-amber-400 font-semibold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface FloatingDesktopWidgetProps extends Omit<DesktopWidgetContentProps, 'dragHandleProps'> {
  open: boolean;
}

/**
 * Draggable, resizable, theme-synced floating desktop widget overlay.
 */
export const FloatingDesktopWidget: React.FC<FloatingDesktopWidgetProps> = (props) => {
  const { open, mode, alwaysOnTop } = props;
  const [pos, setPos] = useState(() => ({
    x: Math.max(16, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 392),
    y: Math.max(84, (typeof window !== 'undefined' ? window.innerHeight : 800) - 460),
  }));
  const [size, setSize] = useState({ width: 364, height: 172 });
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizingRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  useEffect(() => {
    setSize((prev) => ({
      width: Math.max(336, prev.width),
      height: mode === 'compact' ? 172 : Math.max(352, prev.height),
    }));
  }, [mode]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (draggingRef.current) {
        const dx = e.clientX - draggingRef.current.startX;
        const dy = e.clientY - draggingRef.current.startY;
        setPos({
          x: Math.max(8, Math.min(window.innerWidth - 180, draggingRef.current.origX + dx)),
          y: Math.max(8, Math.min(window.innerHeight - 100, draggingRef.current.origY + dy)),
        });
      } else if (resizingRef.current) {
        const dx = e.clientX - resizingRef.current.startX;
        const dy = e.clientY - resizingRef.current.startY;
        setSize({
          width: Math.max(300, Math.min(540, resizingRef.current.origW + dx)),
          height: Math.max(mode === 'compact' ? 150 : 280, Math.min(440, resizingRef.current.origH + dy)),
        });
      }
    };

    const onPointerUp = () => {
      draggingRef.current = null;
      resizingRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [mode]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="floating-desktop-widget"
          initial={{ opacity: 0, scale: 0.92, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 10 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          style={{
            left: `${pos.x}px`,
            top: `${pos.y}px`,
            width: `${size.width}px`,
            height: `${size.height}px`,
          }}
          className={`fixed ${alwaysOnTop ? 'z-[60]' : 'z-30'}`}
        >
          <DesktopWidgetSurface
            {...props}
            dragHandleProps={{
              onPointerDown: (e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                draggingRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pos.x,
                  origY: pos.y,
                };
              },
            }}
          />

          {/* Resize corner handle */}
          <div
            role="separator"
            aria-label="Resize desktop widget"
            onPointerDown={(e) => {
              e.stopPropagation();
              resizingRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origW: size.width,
                origH: size.height,
              };
            }}
            className="absolute bottom-1 right-1 z-20 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-[var(--text-muted)] hover:text-[var(--accent)]"
          >
            <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" aria-hidden="true">
              <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
