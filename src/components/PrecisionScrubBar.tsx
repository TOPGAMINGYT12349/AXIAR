import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from '../utils/playerState';

interface PrecisionScrubBarProps {
  id: string;
  currentTime: number;
  duration: number;
  onSeek: (sec: number) => void;
  ariaLabel?: string;
  size?: 'compact' | 'large';
  className?: string;
}

/**
 * Ultra-low-latency GPU-composited audio progress & scrub bar.
 * - Zero audio stutter during drag: tracks pointer locally at 120Hz via Pointer Capture
 *   and commits seek cleanly on click or pointer release.
 * - Live accent progress fill via GPU transform: scaleX() + subtle glow on hover/drag.
 * - Instant hover/drag timestamp preview tooltip.
 */
export const PrecisionScrubBar: React.FC<PrecisionScrubBarProps> = ({
  id,
  currentTime,
  duration,
  onSeek,
  ariaLabel = 'Seek audio timeline',
  size = 'compact',
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const dragValueRef = useRef<number | null>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ ratio: number; sec: number } | null>(null);

  const safeDuration = Math.max(1, Number.isFinite(duration) && duration > 0 ? duration : 1);
  const displayedTime = dragValue !== null ? dragValue : Math.min(Math.max(0, currentTime), safeDuration);
  const ratio = Math.min(1, Math.max(0, displayedTime / safeDuration));

  // Clear local drag preview if track duration resets dramatically while not dragging
  useEffect(() => {
    if (!draggingRef.current && dragValue !== null) {
      setDragValue(null);
      dragValueRef.current = null;
    }
  }, [duration, dragValue]);

  const computeFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return { ratio: 0, sec: 0 };
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return { ratio: 0, sec: 0 };
      const r = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      return { ratio: r, sec: r * safeDuration };
    },
    [safeDuration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const el = trackRef.current;
    if (el) {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture errors on synthetic events
      }
    }
    draggingRef.current = true;
    const next = computeFromClientX(e.clientX);
    dragValueRef.current = next.sec;
    setDragValue(next.sec);
    setHoverInfo(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const next = computeFromClientX(e.clientX);
    setHoverInfo(next);
    if (draggingRef.current) {
      dragValueRef.current = next.sec;
      setDragValue(next.sec);
    }
  };

  const commitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const finalVal =
      dragValueRef.current !== null ? dragValueRef.current : computeFromClientX(e.clientX).sec;
    dragValueRef.current = null;
    setDragValue(null);
    const el = trackRef.current;
    if (el) {
      try {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    onSeek(finalVal);
  };

  const handlePointerLeave = () => {
    if (!draggingRef.current) {
      setHoverInfo(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let nextSec: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      nextSec = Math.min(safeDuration, displayedTime + 5);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      nextSec = Math.max(0, displayedTime - 5);
    } else if (e.key === 'Home') {
      nextSec = 0;
    } else if (e.key === 'End') {
      nextSec = safeDuration;
    }
    if (nextSec !== null) {
      e.preventDefault();
      onSeek(nextSec);
    }
  };

  const isDragging = dragValue !== null;
  const hitHeight = size === 'large' ? 'h-7' : 'h-5';
  const railHeight = isDragging
    ? 'h-[6px]'
    : size === 'large'
      ? 'h-[5px] group-hover:h-[6px]'
      : 'h-[4px] group-hover:h-[6px]';

  return (
    <div
      id={id}
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDuration)}
      aria-valuenow={Math.round(displayedTime)}
      aria-valuetext={`${formatTime(displayedTime)} of ${formatTime(safeDuration)}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={commitDrag}
      onPointerCancel={commitDrag}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      className={`group relative flex items-center select-none touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 rounded-full ${hitHeight} ${className}`}
    >
      {/* Floating Hover / Scrub Timestamp Preview */}
      {hoverInfo && (
        <span
          aria-hidden="true"
          style={{
            left: `${Math.min(96, Math.max(4, hoverInfo.ratio * 100))}%`,
          }}
          className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-lg font-mono-tabular text-[10px] font-semibold text-[var(--text-primary)] whitespace-nowrap z-20"
        >
          {formatTime(hoverInfo.sec)}
        </span>
      )}

      {/* Background Rail */}
      <div
        className={`relative w-full rounded-full bg-[var(--range-track)] overflow-hidden transition-[height] duration-150 ${railHeight}`}
      >
        {/* Subtle hover preview ghost bar */}
        {hoverInfo && !isDragging && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-full bg-white/15 origin-left pointer-events-none"
            style={{ transform: `scaleX(${hoverInfo.ratio})` }}
          />
        )}

        {/* Active GPU-scaled Accent Fill Bar */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-full rounded-full bg-[var(--accent)] origin-left pointer-events-none will-change-transform"
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>

      {/* Tactile Precision Thumb */}
      <span
        aria-hidden="true"
        style={{ left: `${ratio * 100}%` }}
        className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] border-2 border-[var(--bg-canvas)] shadow-[0_0_12px_rgba(var(--visualizer-rgb,216,179,94),0.55)] transition-transform duration-150 will-change-transform ${
          size === 'large' ? 'w-4 h-4' : 'w-3.5 h-3.5'
        } ${
          isDragging
            ? 'scale-125'
            : 'scale-90 group-hover:scale-115 group-focus-visible:scale-115'
        }`}
      />
    </div>
  );
};
