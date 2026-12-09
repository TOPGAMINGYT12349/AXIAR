import React, { useEffect, useRef } from 'react';
import type { FpsTarget, QualityTier } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { getQualityProfile } from '../utils/qualityConfig';
import { shouldRenderFrame, smoothAmplitude } from '../utils/playerState';

interface AudioVisualizerCanvasProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  fpsTarget: FpsTarget;
  qualityTier?: QualityTier;
  beatFxEnabled?: boolean;
  emitGlobalBeat?: boolean;
  variant?: 'compact' | 'expanded';
  className?: string;
}

/**
 * Zero-lag Canvas 2D Audio Spectrum visualizer:
 * - Caches --visualizer-rgb via MutationObserver (NEVER calls getComputedStyle inside rAF!)
 * - Respects Low / Medium / High / Peak quality FPS caps
 * - Stops the rAF loop completely when paused & bars settle (0% idle GPU/CPU)
 * - Optionally updates CSS custom properties (--axiar-beat-scale, --axiar-beat-glow) for beat-reactive UI
 */
export const AudioVisualizerCanvas: React.FC<AudioVisualizerCanvasProps> = ({
  analyser,
  isPlaying,
  fpsTarget,
  qualityTier = 'high',
  beatFxEnabled = true,
  emitGlobalBeat = false,
  variant = 'compact',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(analyser);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const fpsTargetRef = useRef<FpsTarget>(fpsTarget);
  const qualityTierRef = useRef<QualityTier>(qualityTier);
  const beatFxRef = useRef<boolean>(beatFxEnabled);
  const emitGlobalBeatRef = useRef<boolean>(emitGlobalBeat);

  analyserRef.current = analyser;
  isPlayingRef.current = isPlaying;
  fpsTargetRef.current = fpsTarget;
  qualityTierRef.current = qualityTier;
  beatFxRef.current = beatFxEnabled;
  emitGlobalBeatRef.current = emitGlobalBeat;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = variant === 'expanded' ? 44 : 22;
    const levels = new Float32Array(barCount);
    const freqBuffer = new Uint8Array(128);
    let rafId = 0;
    let lastRenderTs = performance.now();
    let phase = 0;
    let idleFrames = 0;
    let lastBeatCssTs = 0;

    // Cache theme visualizer RGB color (avoids layout thrashing from getComputedStyle in rAF!)
    let cachedRgb = '245, 158, 11';
    const refreshCachedRgb = () => {
      try {
        cachedRgb =
          getComputedStyle(document.documentElement)
            .getPropertyValue('--visualizer-rgb')
            .trim() || '245, 158, 11';
      } catch {
        cachedRgb = '245, 158, 11';
      }
    };
    refreshCachedRgb();

    const themeObserver = new MutationObserver(refreshCachedRgb);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, qualityTierRef.current === 'low' ? 1 : 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    let resizeRafId = 0;
    const scheduleCanvasResize = () => {
      if (resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        syncCanvasSize();
      });
    };

    syncCanvasSize();
    const resizeObserver = new ResizeObserver(scheduleCanvasResize);
    resizeObserver.observe(canvas);

    const resetGlobalBeat = () => {
      if (!emitGlobalBeatRef.current) return;
      document.documentElement.style.setProperty('--axiar-beat-scale', '1');
      document.documentElement.style.setProperty('--axiar-beat-glow', '0');
    };

    const draw = (now: number) => {
      const profile = getQualityProfile(qualityTierRef.current);
      const effectiveFps = Math.min(fpsTargetRef.current, profile.fpsCap);
      const elapsed = now - lastRenderTs;
      const minIntervalMs = 1000 / Math.max(15, effectiveFps);

      if (elapsed < minIntervalMs * 0.92) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }
      lastRenderTs = now;

      const width = canvas.width;
      const height = canvas.height;
      if (width === 0 || height === 0) {
        if (isPlayingRef.current) rafId = window.requestAnimationFrame(draw);
        return;
      }

      const activeAnalyser = analyserRef.current;
      const playing = isPlayingRef.current;
      let hasLiveSignal = false;
      let bassEnergy = 0;

      if (activeAnalyser && playing) {
        activeAnalyser.getByteFrequencyData(freqBuffer);
        for (let i = 0; i < 40; i++) {
          if (freqBuffer[i] > 2) {
            hasLiveSignal = true;
            break;
          }
        }
        if (hasLiveSignal) {
          let sum = 0;
          for (let b = 0; b < 8; b++) sum += freqBuffer[b];
          bassEnergy = sum / (8 * 255);
        }
      }

      if (playing) {
        idleFrames = 0;
        phase += elapsed * 0.0045;
        if (!hasLiveSignal) {
          bassEnergy = Math.max(0, Math.min(1, 0.42 + 0.36 * Math.sin(phase * 2.1)));
        }
      } else {
        idleFrames += 1;
      }

      // Emit smooth GPU-only beat-reactive CSS vars without React re-renders
      if (emitGlobalBeatRef.current && now - lastBeatCssTs > 42) {
        lastBeatCssTs = now;
        if (playing && beatFxRef.current && profile.beatReactive) {
          const boost = qualityTierRef.current === 'peak' ? 1.35 : 0.9;
          const scale = (1 + bassEnergy * 0.055 * boost).toFixed(3);
          const glow = Math.min(1, bassEnergy * boost).toFixed(2);
          document.documentElement.style.setProperty('--axiar-beat-scale', scale);
          document.documentElement.style.setProperty('--axiar-beat-glow', glow);
          if (bassEnergy > 0.78 && qualityTierRef.current === 'peak') {
            triggerHaptic('beat');
          }
        } else {
          resetGlobalBeat();
        }
      }

      ctx.clearRect(0, 0, width, height);

      const gap = Math.max(2, Math.floor(width / (barCount * 3.4)));
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
      const maxBarH = height * (variant === 'expanded' ? 0.88 : 0.92);

      for (let i = 0; i < barCount; i++) {
        let targetVal = 0.06;
        if (playing) {
          if (hasLiveSignal) {
            const bin = Math.min(freqBuffer.length - 1, Math.floor((i / barCount) * 56) + 1);
            targetVal = Math.max(0.08, freqBuffer[bin] / 255);
          } else {
            const wave =
              0.42 +
              0.28 * Math.sin(phase * 1.4 + i * 0.35) +
              0.2 * Math.cos(phase * 2.1 - i * 0.22);
            const bell = 1 - Math.abs(i / (barCount - 1) - 0.45) * 0.65;
            targetVal = Math.max(0.1, Math.min(0.95, wave * bell));
          }
        }

        levels[i] = smoothAmplitude(levels[i], targetVal, elapsed);
        const h = Math.max(3, levels[i] * maxBarH);
        const x = i * (barWidth + gap);
        const y = variant === 'expanded' ? (height - h) * 0.5 : height - h;

        const alpha = playing ? 0.55 + levels[i] * 0.45 : 0.24;
        ctx.fillStyle = playing
          ? `rgba(${cachedRgb}, ${alpha.toFixed(2)})`
          : `rgba(148, 163, 184, ${alpha.toFixed(2)})`;

        const radius = Math.min(barWidth / 2, 4);
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, radius);
        ctx.fill();
      }

      // Stop rAF when paused & settled so idle playback uses 0% GPU!
      if (playing || idleFrames < 18) {
        rafId = window.requestAnimationFrame(draw);
      } else {
        rafId = 0;
        resetGlobalBeat();
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      resetGlobalBeat();
    };
  }, [variant, isPlaying, qualityTier]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={variant === 'expanded' ? 'expanded-visualizer-canvas' : 'dock-visualizer-canvas'}
      data-fps-target={fpsTarget}
      aria-hidden="true"
      className={className}
    />
  );
};
