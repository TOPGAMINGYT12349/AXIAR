import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Maximize2,
  Mic2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import type { LyricsState } from '../hooks/useLyrics';
import type { Track } from '../types/music';
import { formatTime } from '../utils/playerState';
import { AnimatedLyricsStage } from './AnimatedLyricsStage';
import { TrackCover } from './TrackCover';

interface LyricsModalProps {
  open: boolean;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
  onClose: () => void;
  track: Track | null;
  lyrics: LyricsState;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
}

export const LyricsModal: React.FC<LyricsModalProps> = ({
  open,
  fullScreen,
  onToggleFullScreen,
  onClose,
  track,
  lyrics,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const safeDuration = Math.max(1, duration || track?.durationSec || 1);

  const containerClass = fullScreen
    ? 'fixed top-[var(--axiar-titlebar-h,0px)] right-0 bottom-0 left-0 z-[65] bg-[var(--bg-canvas)] flex flex-col overflow-hidden'
    : 'fixed top-[var(--axiar-titlebar-h,0px)] bottom-0 right-0 z-[55] w-full sm:w-[440px] lg:w-[490px] nomus-sidebar border-l flex flex-col shadow-2xl overflow-hidden';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="lyrics-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className={
            fullScreen
              ? 'fixed top-[var(--axiar-titlebar-h,0px)] right-0 bottom-0 left-0 z-[65]'
              : 'fixed top-[var(--axiar-titlebar-h,0px)] right-0 bottom-0 left-0 z-[55] bg-black/50 backdrop-blur-[3px] flex justify-end'
          }
          onClick={fullScreen ? undefined : onClose}
        >
          <motion.section
            key={fullScreen ? 'lyrics-fullscreen' : 'lyrics-drawer'}
            role="dialog"
            aria-modal="true"
            aria-label={track ? `Lyrics for ${track.title}` : 'Lyrics'}
            initial={fullScreen ? { opacity: 0, scale: 0.97 } : { x: '100%' }}
            animate={fullScreen ? { opacity: 1, scale: 1 } : { x: 0 }}
            exit={fullScreen ? { opacity: 0, scale: 0.98 } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 340, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className={containerClass}
          >
            {/* Ambient animated blurred artwork backdrop */}
            {track?.coverUrl && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
                <motion.img
                  src={track.coverUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  animate={isPlaying ? { scale: [1.14, 1.24, 1.14] } : { scale: 1.14 }}
                  transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-full h-full object-cover blur-3xl"
                />
                <div className="absolute inset-0 bg-[var(--bg-canvas)]/72" />
              </div>
            )}

            {/* Header */}
            <header className="relative z-10 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {track ? (
                  <>
                    <TrackCover
                      src={track.coverUrl}
                      alt={`${track.title} artwork`}
                      className="w-10 h-10 rounded-lg border border-[var(--border-subtle)]"
                      iconSize={16}
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                        {track.title}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {track.artist}
                        <span aria-hidden="true" className="mx-1.5 opacity-50">
                          ·
                        </span>
                        <span className="text-[var(--accent)]">
                          {lyrics.syncedLines.length > 0
                            ? 'Karaoke Sync'
                            : lyrics.plainLines.length > 0
                              ? 'Lyrics'
                              : lyrics.source}
                        </span>
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <Mic2 size={18} className="text-[var(--accent)]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Lyrics
                    </h2>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleFullScreen}
                  aria-label={fullScreen ? 'Exit full-screen lyrics mode' : 'Enter full-screen lyrics mode'}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                >
                  {fullScreen ? (
                    <Minimize2 size={16} aria-hidden="true" />
                  ) : (
                    <Maximize2 size={16} aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close lyrics"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Word-by-Word Animated Karaoke Body */}
            <div className="relative z-10 flex-1 min-h-0">
              <div className={`h-full ${fullScreen ? 'max-w-4xl mx-auto' : 'max-w-xl mx-auto'}`}>
                <AnimatedLyricsStage
                  track={track}
                  lyrics={lyrics}
                  currentTime={currentTime}
                  duration={duration}
                  isPlaying={isPlaying}
                  onSeek={onSeek}
                  size={fullScreen ? 'fullscreen' : 'drawer'}
                />
              </div>
            </div>

            {/* Full-Screen Playback Transport Footer */}
            {fullScreen && track && (
              <footer className="relative z-10 px-6 sm:px-10 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] shrink-0">
                <div className="max-w-2xl mx-auto space-y-2.5">
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)] w-10 text-right">
                      {formatTime(currentTime)}
                    </span>
                    <label htmlFor="lyrics-fullscreen-seek" className="sr-only">
                      Seek playback position
                    </label>
                    <input
                      id="lyrics-fullscreen-seek"
                      type="range"
                      min={0}
                      max={safeDuration}
                      step={0.1}
                      value={Math.min(currentTime, safeDuration)}
                      onChange={(e) => onSeek(Number(e.target.value))}
                      className="nomus-range flex-1 h-4"
                    />
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)] w-10">
                      {formatTime(safeDuration)}
                    </span>
                  </div>

                  <div className="flex items-center justify-center gap-5">
                    <button
                      type="button"
                      onClick={onPrev}
                      aria-label="Previous track"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                    >
                      <SkipBack size={20} fill="currentColor" aria-hidden="true" />
                    </button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.07 }}
                      whileTap={{ scale: 0.92 }}
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-12 h-12 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-lg cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause size={20} fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play size={20} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
                      )}
                    </motion.button>
                    <button
                      type="button"
                      onClick={onNext}
                      aria-label="Next track"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                    >
                      <SkipForward size={20} fill="currentColor" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </footer>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
