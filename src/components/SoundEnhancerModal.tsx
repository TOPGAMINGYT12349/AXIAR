import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AudioWaveform, Headphones, Orbit, RotateCcw, Sliders, Sparkles, Volume2, X } from 'lucide-react';
import type { SoundEnhancementSettings, SoundPresetId } from '../types/music';
import { EQ_FREQUENCIES, EQ_LABELS, getActivePresetLabel, SOUND_PRESETS } from '../utils/audioDsp';
import { triggerHaptic } from '../utils/haptics';

interface SoundEnhancerModalProps {
  open: boolean;
  settings: SoundEnhancementSettings;
  dspLiveActive: boolean;
  isYoutubeStream: boolean;
  onClose: () => void;
  onChangeSettings: (next: SoundEnhancementSettings) => void;
  onApplyPreset: (presetId: Exclude<SoundPresetId, 'custom'>) => void;
  onReset: () => void;
}

export const SoundEnhancerModal: React.FC<SoundEnhancerModalProps> = ({
  open,
  settings,
  dspLiveActive,
  isYoutubeStream,
  onClose,
  onChangeSettings,
  onApplyPreset,
  onReset,
}) => {
  const activeLabel = getActivePresetLabel(settings);

  const updatePartial = (patch: Partial<SoundEnhancementSettings>, markCustom = true) => {
    onChangeSettings({
      ...settings,
      ...patch,
      preset: markCustom ? 'custom' : patch.preset ?? settings.preset,
    });
  };

  const handleBandChange = (idx: number, val: number) => {
    const nextBands = [...settings.eqBands];
    nextBands[idx] = val;
    updatePartial({ enabled: true, eqBands: nextBands }, true);
  };

  // Build SVG smooth frequency response path for 10-band EQ
  const svgPoints = settings.eqBands.map((db, idx) => {
    const x = 14 + (idx / (EQ_FREQUENCIES.length - 1)) * 372;
    const clamped = settings.enabled ? Math.max(-12, Math.min(12, db)) : 0;
    const y = 44 - (clamped / 12) * 32;
    return { x, y };
  });

  const linePath = svgPoints
    .map((pt, i) => (i === 0 ? `M ${pt.x} ${pt.y}` : `L ${pt.x} ${pt.y}`))
    .join(' ');
  const areaPath = `${linePath} L 386 78 L 14 78 Z`;

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="AXIAR Dolby Atmos & Studio Sound Enhancer"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl nomus-surface border border-[var(--border-strong)] shadow-2xl"
          >
            {/* Header */}
            <div className="sticky top-0 z-10 px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <AudioWaveform size={15} aria-hidden="true" />
                  <span>AXIAR Spatial Audio Engine</span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="font-mono-tabular normal-case tracking-normal text-[var(--text-secondary)]">
                    {activeLabel}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-0.5">
                  Dolby Atmos, 3D Spatial, 8D Orbit &amp; 10-Band EQ
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.enabled}
                  onClick={() =>
                    onChangeSettings({
                      ...settings,
                      enabled: !settings.enabled,
                      preset: !settings.enabled && settings.preset === 'off' ? 'dolby-atmos' : settings.preset,
                    })
                  }
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    settings.enabled
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                  }`}
                >
                  {settings.enabled ? 'DSP Active' : 'Bypassed'}
                </button>

                <button
                  type="button"
                  onClick={onReset}
                  title="Reset to Dolby Atmos default"
                  aria-label="Reset sound settings"
                  className="w-9 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Sound Enhancer"
                  className="w-9 h-9 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-center cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {/* Honest DSP Runtime Status Line */}
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-secondary)] leading-relaxed">
                  {dspLiveActive
                    ? 'Real-time 48kHz Web Audio DSP active — Dolby Atmos, 8D/3D Spatial, Bass Boost, Vocal Clarity, 145% Limiter & 10-Band EQ are processing this track live.'
                    : isYoutubeStream
                      ? 'Your Dolby & EQ profile is armed! AXIAR routes global songs through its live 48kHz DSP engine automatically; this track is currently using backup stream mode.'
                      : 'DSP profile armed and ready — play any track to hear real-time Dolby Spatial 3D, 8D Audio & 10-Band EQ processing.'}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--accent)] shrink-0">
                  {settings.enabled ? (dspLiveActive ? 'LIVE 48kHz DSP' : 'PROFILE ARMED') : 'BYPASS'}
                </span>
              </div>

              {/* 1. Curated Sound Profiles (Dolby Atmos, Cinema, Spatial 3D, Bass Boost, etc.) */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Sparkles size={15} className="text-[var(--accent)]" aria-hidden="true" />
                    Sound Profiles
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)]">1-click acoustic tuning</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {SOUND_PRESETS.map((preset) => {
                    const active =
                      (preset.id === 'off' && !settings.enabled) ||
                      (settings.enabled && settings.preset === preset.id);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onApplyPreset(preset.id);
                        }}
                        className={`axiar-press text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)]/60 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {preset.name}
                          </span>
                          <span
                            className={`text-[10px] font-mono-tabular font-bold tracking-wider ${
                              active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {preset.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-snug">
                          {preset.tagline}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Dolby Spatial 3D, Bass Boost, Vocal Clarity & Loudness Normalizer */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                        <Headphones size={13} className="text-[var(--accent)]" aria-hidden="true" />
                        3D Spatial &amp; Dolby Stage
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">Wide 3D stereo depth + concert hall ambience</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.enabled && (settings.audio3D || settings.dolbySpatial)}
                      onClick={() => {
                        triggerHaptic('tap');
                        const nextOn = !(settings.audio3D || settings.dolbySpatial);
                        updatePartial(
                          { enabled: true, dolbySpatial: nextOn, audio3D: nextOn },
                          true
                        );
                      }}
                      className={`axiar-press px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        settings.enabled && (settings.audio3D || settings.dolbySpatial)
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {settings.enabled && (settings.audio3D || settings.dolbySpatial) ? 'On' : 'Off'}
                    </button>
                  </div>

                  {/* 8D Auto-Orbit Panning */}
                  <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <Orbit size={13} className="text-[var(--accent)]" aria-hidden="true" />
                          8D Audio Auto-Orbit
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Smooth 360° L↔R head-orbit rotation (best on headphones)
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.enabled && settings.audio8D}
                        onClick={() => {
                          triggerHaptic('confirm');
                          const next8D = !settings.audio8D;
                          updatePartial(
                            {
                              enabled: true,
                              audio8D: next8D,
                              audio3D: next8D ? true : settings.audio3D,
                              dolbySpatial: next8D ? true : settings.dolbySpatial,
                              spatialDepth: next8D ? Math.max(72, settings.spatialDepth) : settings.spatialDepth,
                            },
                            true
                          );
                        }}
                        className={`axiar-press px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          settings.enabled && settings.audio8D
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {settings.enabled && settings.audio8D ? '8D On' : 'Off'}
                      </button>
                    </div>

                    {settings.enabled && settings.audio8D && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">8D Orbit Speed</span>
                          <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                            {settings.audio8DSpeed.toFixed(2)} Hz
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.06}
                          max={0.44}
                          step={0.02}
                          value={settings.audio8DSpeed}
                          onChange={(e) =>
                            updatePartial({ enabled: true, audio8D: true, audio8DSpeed: Number(e.target.value) }, true)
                          }
                          aria-label="8D Audio Orbit Speed"
                          className="w-full accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Spatial Immersion Depth</span>
                      <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                        {settings.spatialDepth}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={settings.spatialDepth}
                      onChange={(e) =>
                        updatePartial(
                          {
                            enabled: true,
                            dolbySpatial: Number(e.target.value) > 0,
                            audio3D: Number(e.target.value) > 0,
                            spatialDepth: Number(e.target.value),
                          },
                          true
                        )
                      }
                      aria-label="Spatial Immersion Depth"
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">Studio Loudness Normalizer</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Dynamic range compressor &amp; limiter</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.enabled && settings.loudnessNorm}
                      onClick={() => {
                        triggerHaptic('tap');
                        updatePartial({ enabled: true, loudnessNorm: !settings.loudnessNorm }, true);
                      }}
                      className={`axiar-press px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        settings.enabled && settings.loudnessNorm
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {settings.enabled && settings.loudnessNorm ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] p-4 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                        <Volume2 size={13} className="text-[var(--accent)]" aria-hidden="true" />
                        Sub-Bass Boost (72 Hz)
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        +{settings.bassBoost.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      step={0.5}
                      value={settings.bassBoost}
                      onChange={(e) =>
                        updatePartial({ enabled: true, bassBoost: Number(e.target.value) }, true)
                      }
                      aria-label="Sub-Bass Boost"
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                        <Sliders size={13} className="text-[var(--accent)]" aria-hidden="true" />
                        Vocal Clarity &amp; Presence (3.1 kHz)
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        +{settings.vocalClarity.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={settings.vocalClarity}
                      onChange={(e) =>
                        updatePartial({ enabled: true, vocalClarity: Number(e.target.value) }, true)
                      }
                      aria-label="Vocal Clarity"
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                </div>
              </section>

              {/* 3. Interactive 10-Band Graphic Equalizer + Live Frequency Curve */}
              <section className="rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      10-Band Studio Graphic Equalizer
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Fine-tune frequency bands from 32 Hz sub-bass to 16 kHz studio air (-12 dB to +12 dB)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updatePartial({ enabled: true, eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, true)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Flatten EQ
                  </button>
                </div>

                {/* Live EQ Curve SVG */}
                <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-2 overflow-hidden">
                  <svg viewBox="0 0 400 84" className="w-full h-20" aria-hidden="true">
                    <line x1="14" y1="44" x2="386" y2="44" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="3 3" />
                    <path d={areaPath} fill="var(--accent)" fillOpacity="0.14" />
                    <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    {svgPoints.map((pt, i) => (
                      <circle key={i} cx={pt.x} cy={pt.y} r="3.2" fill="var(--accent)" />
                    ))}
                  </svg>
                </div>

                {/* 10 Vertical Band Controls */}
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {EQ_LABELS.map((label, idx) => {
                    const db = settings.eqBands[idx] || 0;
                    return (
                      <div key={label} className="flex flex-col items-center gap-1.5">
                        <span className="text-[10px] font-mono-tabular font-semibold text-[var(--text-primary)]">
                          {db > 0 ? `+${db}` : db}
                        </span>
                        <div className="h-24 flex items-center justify-center">
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={db}
                            onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                            aria-label={`${label} Hz equalizer band`}
                            className="w-20 -rotate-90 accent-[var(--accent)] cursor-pointer"
                          />
                        </div>
                        <span className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
