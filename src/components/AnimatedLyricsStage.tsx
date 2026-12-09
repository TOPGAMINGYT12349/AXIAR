import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, Mic2, RefreshCw, Search } from 'lucide-react';
import type { LyricsState } from '../hooks/useLyrics';
import type { Track } from '../types/music';

interface AnimatedLyricsStageProps {
  track: Track | null;
  lyrics: LyricsState;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onSeek: (sec: number) => void;
  size?: 'drawer' | 'stage' | 'fullscreen';
  allowSearch?: boolean;
}

interface WordSpan {
  word: string;
  startSec: number;
  endSec: number;
}

function buildLineWords(text: string, lineStart: number, lineEnd: number): WordSpan[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const totalDur = Math.max(0.4, lineEnd - lineStart);
  const totalWeight = tokens.reduce((acc, w) => acc + Math.max(2, w.length), 0);
  let cursor = lineStart;
  return tokens.map((word) => {
    const share = (Math.max(2, word.length) / totalWeight) * totalDur;
    const startSec = cursor;
    const endSec = cursor + share;
    cursor = endSec;
    return { word, startSec, endSec };
  });
}

interface InactiveLyricRowProps {
  idx: number;
  text: string;
  timeSec: number;
  isPast: boolean;
  opacity: number;
  textSizeClass: string;
  onSeekLine: (timeSec: number) => void;
  setRowRef: (idx: number, el: HTMLButtonElement | null) => void;
}

const InactiveLyricRow = React.memo<InactiveLyricRowProps>(
  ({ idx, text, timeSec, isPast, opacity, textSizeClass, onSeekLine, setRowRef }) => (
    <button
      ref={(el) => setRowRef(idx, el)}
      type="button"
      onClick={() => onSeekLine(timeSec)}
      style={{ opacity }}
      className={`block w-full text-left origin-left cursor-pointer transition-[transform,opacity] duration-200 ease-out hover:!opacity-95 ${textSizeClass} font-display font-semibold`}
    >
      <span className={isPast ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}>
        {text}
      </span>
    </button>
  )
);

/**
 * Zero-lag word-by-word karaoke synchronized lyrics stage with lookahead sync compensation,
 * GPU-composited transitions, click-to-seek, live sync offset nudge, and smooth container centering.
 */
export const AnimatedLyricsStage: React.FC<AnimatedLyricsStageProps> = ({
  track,
  lyrics,
  currentTime,
  duration,
  isPlaying,
  onSeek,
  size = 'stage',
  allowSearch = true,
}) => {
  const [autoScroll, setAutoScroll] = useState(true);
  const [manualSearchOpen, setManualSearchOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customArtist, setCustomArtist] = useState('');

  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollRef = useRef(false);

  const setRowRef = useMemo(
    () => (idx: number, el: HTMLButtonElement | null) => {
      if (el) lineRefs.current.set(idx, el);
      else lineRefs.current.delete(idx);
    },
    []
  );

  const handleSeekLine = useMemo(
    () => (timeSec: number) => {
      onSeek(timeSec);
      setAutoScroll(true);
    },
    [onSeek]
  );

  useEffect(() => {
    if (track) {
      setCustomTitle(track.title);
      setCustomArtist(track.artist);
      setAutoScroll(true);
      setManualSearchOpen(false);
    }
  }, [track?.id]);

  // Smoothly center the active line inside the lyrics scroll container (without layout-thrashing scrollIntoView!)
  useEffect(() => {
    if (!autoScroll || lyrics.activeLineIndex < 0) return;
    const target = lineRefs.current.get(lyrics.activeLineIndex);
    const container = containerRef.current;
    if (!target || !container) return;

    programmaticScrollRef.current = true;
    const targetTop = Math.max(
      0,
      target.offsetTop - container.clientHeight / 2 + target.clientHeight / 2
    );
    container.scrollTo({ top: targetTop, behavior: 'smooth' });
    const t = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 360);
    return () => window.clearTimeout(t);
  }, [autoScroll, lyrics.activeLineIndex, size]);

  const handleUserScroll = () => {
    if (!programmaticScrollRef.current && lyrics.syncedLines.length > 0) {
      setAutoScroll(false);
    }
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    void lyrics.searchLyrics(customTitle.trim(), customArtist.trim());
    setManualSearchOpen(false);
    setAutoScroll(true);
  };

  const safeDuration = Math.max(1, duration || track?.durationSec || 1);
  const effectiveTime = Math.max(0, currentTime + (lyrics.syncOffsetSec || 0));

  const lineWordSchedules = useMemo(() => {
    return lyrics.syncedLines.map((line, idx) => {
      const next = lyrics.syncedLines[idx + 1];
      const endSec = next
        ? Math.max(line.timeSec + 0.5, Math.min(next.timeSec, line.timeSec + 8))
        : Math.min(safeDuration, line.timeSec + 6);
      return buildLineWords(line.text, line.timeSec, endSec);
    });
  }, [lyrics.syncedLines, safeDuration]);

  const textSizeClass =
    size === 'fullscreen'
      ? 'text-2xl sm:text-4xl lg:text-[2.6rem] leading-[1.24]'
      : size === 'stage'
        ? 'text-xl sm:text-2xl xl:text-[1.85rem] leading-[1.3]'
        : 'text-lg sm:text-xl leading-[1.35]';

  const offsetLabel =
    lyrics.syncOffsetSec > 0
      ? `+${lyrics.syncOffsetSec.toFixed(2)}s`
      : `${lyrics.syncOffsetSec.toFixed(2)}s`;

  return (
    <div className="relative flex flex-col h-full min-h-0">
      {allowSearch && manualSearchOpen && (
        <form
          onSubmit={handleManualSearch}
          className="p-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur-xl flex flex-col sm:flex-row gap-2 shrink-0"
        >
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Song title"
            aria-label="Lyrics search song title"
            className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={customArtist}
            onChange={(e) => setCustomArtist(e.target.value)}
            placeholder="Artist name"
            aria-label="Lyrics search artist name"
            className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Find Lyrics
          </button>
        </form>
      )}

      <div
        ref={containerRef}
        onWheel={handleUserScroll}
        onTouchMove={handleUserScroll}
        className="relative flex-1 overflow-y-auto px-5 sm:px-8 py-12"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
        }}
      >
        {!track ? (
          <div className="py-16 text-center space-y-2">
            <Mic2 size={28} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--text-primary)]">No song playing</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Play any track in AXIAR to start animated karaoke lyrics.
            </p>
          </div>
        ) : lyrics.loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
            <Loader2 size={24} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
            <p className="text-sm">Syncing karaoke lyrics from LRCLIB...</p>
          </div>
        ) : lyrics.syncedLines.length > 0 ? (
          <div className="space-y-5 sm:space-y-6 py-10" data-testid="synced-lyrics-list">
            {lyrics.syncedLines.map((line, idx) => {
              const isActive = idx === lyrics.activeLineIndex;
              const distance =
                lyrics.activeLineIndex >= 0 ? Math.abs(idx - lyrics.activeLineIndex) : idx;
              const isPast = lyrics.activeLineIndex > idx;

              if (!isActive) {
                const targetOpacity = isPast
                  ? Math.max(0.26, 0.48 - distance * 0.06)
                  : Math.max(0.34, 0.72 - distance * 0.1);
                return (
                  <InactiveLyricRow
                    key={`${line.timeSec}-${idx}`}
                    idx={idx}
                    text={line.text}
                    timeSec={line.timeSec}
                    isPast={isPast}
                    opacity={targetOpacity}
                    textSizeClass={textSizeClass}
                    onSeekLine={handleSeekLine}
                    setRowRef={setRowRef}
                  />
                );
              }

              const words = lineWordSchedules[idx] ?? [];

              return (
                <button
                  key={`${line.timeSec}-${idx}`}
                  ref={(el) => setRowRef(idx, el)}
                  type="button"
                  onClick={() => handleSeekLine(line.timeSec)}
                  aria-current="true"
                  style={{ transform: 'translate3d(4px, 0, 0) scale(1.02)' }}
                  className={`block w-full text-left origin-left cursor-pointer transition-transform duration-200 ease-out will-change-transform ${textSizeClass} font-display font-bold`}
                >
                  {words.length > 0 ? (
                    <span className="inline-flex flex-wrap gap-x-[0.28em] gap-y-1">
                      {words.map((w, wIdx) => {
                        const progress =
                          effectiveTime <= w.startSec
                            ? 0
                            : effectiveTime >= w.endSec
                              ? 1
                              : (effectiveTime - w.startSec) / Math.max(0.05, w.endSec - w.startSec);
                        const isWordSung = progress >= 0.85;
                        const isWordActive = progress > 0 && progress < 0.85;

                        return (
                          <span
                            key={`${idx}-${wIdx}`}
                            className="inline-block transition-[transform,opacity] duration-100 ease-out will-change-transform"
                            style={{
                              color:
                                isWordSung || isWordActive
                                  ? 'var(--text-primary)'
                                  : 'var(--text-secondary)',
                              opacity: isWordSung ? 1 : isWordActive ? 0.98 : 0.48,
                              transform: isWordActive
                                ? 'translate3d(0, -1.5px, 0) scale(1.025)'
                                : 'translate3d(0, 0, 0)',
                              textShadow:
                                isWordActive || (isWordSung && isPlaying)
                                  ? '0 0 14px rgba(var(--visualizer-rgb), 0.5)'
                                  : 'none',
                            }}
                          >
                            {w.word}
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span className="text-[var(--text-primary)]">{line.text}</span>
                  )}
                </button>
              );
            })}

            <div className="pt-8 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
              <span>
                Synchronized karaoke lyrics · {lyrics.source}
                {lyrics.matchedTrack ? ` · ${lyrics.matchedTrack}` : ''}
              </span>

              <div className="flex items-center gap-2">
                <div
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-1.5 py-1"
                  aria-label="Lyrics timing sync offset controls"
                >
                  <button
                    type="button"
                    onClick={() => lyrics.adjustSyncOffset(-0.25)}
                    aria-label="Delay lyrics by 0.25 seconds"
                    className="px-1.5 py-0.5 rounded text-[11px] font-mono-tabular text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    -0.25s
                  </button>
                  <button
                    type="button"
                    onClick={() => lyrics.resetSyncOffset()}
                    title="Reset lyrics timing offset"
                    className="px-1.5 py-0.5 rounded text-[11px] font-mono-tabular text-[var(--accent)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    Sync {offsetLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => lyrics.adjustSyncOffset(0.25)}
                    aria-label="Advance lyrics by 0.25 seconds"
                    className="px-1.5 py-0.5 rounded text-[11px] font-mono-tabular text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    +0.25s
                  </button>
                </div>

                {allowSearch && (
                  <button
                    type="button"
                    onClick={() => setManualSearchOpen((p) => !p)}
                    className="text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                  >
                    Wrong lyrics?
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : lyrics.plainLines.length > 0 ? (
          <div className="space-y-3.5 py-6" data-testid="plain-lyrics-list">
            {lyrics.plainLines.map((line, idx) => (
              <motion.p
                key={idx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(idx * 0.02, 0.5) }}
                className={`${
                  size === 'fullscreen' ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                } text-[var(--text-primary)]/90 leading-relaxed ${line === '' ? 'h-3' : ''}`}
              >
                {line}
              </motion.p>
            ))}
            <p className="pt-6 text-xs text-[var(--text-muted)]">
              Lyrics provided by {lyrics.source} (unsynchronized text)
            </p>
          </div>
        ) : lyrics.instrumental ? (
          <div className="py-20 text-center space-y-3">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[var(--accent-soft)] flex items-center justify-center">
              <Mic2 size={24} className="text-[var(--accent)]" aria-hidden="true" />
            </div>
            <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Instrumental Track
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              This track is instrumental on {lyrics.source}. Enjoy the live spectrum and soundscape.
            </p>
          </div>
        ) : (
          <div className="py-16 text-center space-y-3" data-testid="lyrics-unavailable-state">
            <Mic2 size={28} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
            <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Lyrics aren&apos;t available yet
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              {lyrics.error ||
                `We couldn't match verified lyrics for "${track.title}" by ${track.artist}. You can refine the search title or artist below.`}
            </p>
            {allowSearch && (
              <button
                type="button"
                onClick={() => setManualSearchOpen(true)}
                className="mt-2 min-h-[38px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Search size={14} aria-hidden="true" />
                Search by Title &amp; Artist
              </button>
            )}
          </div>
        )}
      </div>

      {!autoScroll && lyrics.syncedLines.length > 0 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20">
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setAutoScroll(true)}
            className="px-4 py-2 rounded-full bg-[var(--bg-elevated)]/95 backdrop-blur-xl border border-[var(--accent)]/60 text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 shadow-2xl cursor-pointer"
          >
            <RefreshCw size={12} className="text-[var(--accent)]" aria-hidden="true" />
            Re-sync with playback
          </motion.button>
        </div>
      )}
    </div>
  );
};
