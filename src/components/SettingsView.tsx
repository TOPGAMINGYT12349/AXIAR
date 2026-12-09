import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AppWindow,
  AudioWaveform,
  Bell,
  Car,
  Check,
  CloudDownload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Gauge,
  Globe,
  HelpCircle,
  Info,
  Layers,
  Link2,
  Palette,
  Radio,
  RefreshCw,
  RotateCcw,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Unlink,
  Vibrate,
  X,
  Zap,
} from 'lucide-react';
import type { AxiarDesktopUpdateState } from '../hooks/useAudioEngine';
import type { DiscordPresenceState } from '../hooks/useDiscordPresence';
import type { SpotifySyncController } from '../hooks/useSpotifySync';
import type {
  FpsTarget,
  QualityTier,
  SoundEnhancementSettings,
  SoundPresetId,
  ThemeId,
  Track,
  WidgetMode,
} from '../types/music';
import { getActivePresetLabel, SOUND_PRESETS } from '../utils/audioDsp';
import { triggerHaptic } from '../utils/haptics';
import {
  formatLanguageNames,
  MUSIC_LANGUAGES,
  type MusicLanguageId,
} from '../utils/languageConfig';
import { formatTime } from '../utils/playerState';
import { QUALITY_PROFILES } from '../utils/qualityConfig';
import {
  CINEMA_THEME_OPTIONS,
  DC_THEME_OPTIONS,
  MARVEL_THEME_OPTIONS,
  STRANGER_THEME_OPTIONS,
  THEME_OPTIONS,
} from '../utils/themeConfig';
import {
  ACCENT_SWATCHES,
  DEFAULT_THEME_CUSTOMIZATION,
  FONT_PACK_OPTIONS,
  type BackdropIntensity,
  type GlassIntensity,
  type ThemeCustomization,
} from '../utils/themeCustomization';
import { AxiarEmblem, NomusLogo } from './NomusLogo';
import { TrackCover } from './TrackCover';

interface SettingsViewProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  fpsTarget: FpsTarget;
  onChangeFpsTarget: (fps: FpsTarget) => void;
  qualityTier: QualityTier;
  onChangeQualityTier: (tier: QualityTier) => void;
  hapticsEnabled: boolean;
  onToggleHaptics: (next: boolean) => void;
  beatFxEnabled: boolean;
  onToggleBeatFx: (next: boolean) => void;
  preferredLanguages?: MusicLanguageId[];
  onChangePreferredLanguages?: (langs: MusicLanguageId[]) => void;
  discord: DiscordPresenceState;
  spotify?: SpotifySyncController;
  onClearSpotifyData?: () => Promise<void>;
  currentTrack: Track | null;
  currentTime: number;
  duration: number;
  widgetOpen: boolean;
  widgetMode: WidgetMode;
  widgetTransparent: boolean;
  widgetAlwaysOnTop: boolean;
  pipSupported: boolean;
  pipActive: boolean;
  onToggleWidgetOpen: () => void;
  onChangeWidgetMode: (mode: WidgetMode) => void;
  onToggleWidgetTransparent: () => void;
  onToggleWidgetAlwaysOnTop: () => void;
  onPopOutOSWidget: () => void;
  onOpenAbout: () => void;
  onOpenHelp?: () => void;
  desktopUpdate?: AxiarDesktopUpdateState | null;
  onCheckDesktopUpdates?: () => void;
  onApplyDesktopUpdate?: () => void;
  soundSettings?: SoundEnhancementSettings;
  onOpenSoundEnhancer?: () => void;
  onApplySoundPreset?: (presetId: Exclude<SoundPresetId, 'custom'>) => void;
  onOpenCarMode?: () => void;
  carWakeLockEnabled?: boolean;
  onToggleCarWakeLock?: (enabled: boolean) => void;
  pwaInstallable?: boolean;
  pwaInstalled?: boolean;
  pwaIsIOS?: boolean;
  onInstallPwa?: () => Promise<boolean>;
  offlineCount?: number;
  desktopNotifsEnabled?: boolean;
  onToggleDesktopNotifs?: (next: boolean) => void;
  onTestDesktopNotif?: () => void;
  themeCustomization?: ThemeCustomization;
  onChangeThemeCustomization?: (next: ThemeCustomization) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onChangeTheme,
  fpsTarget,
  onChangeFpsTarget,
  qualityTier,
  onChangeQualityTier,
  hapticsEnabled,
  onToggleHaptics,
  beatFxEnabled,
  onToggleBeatFx,
  preferredLanguages = [],
  onChangePreferredLanguages,
  discord,
  spotify,
  onClearSpotifyData,
  currentTrack,
  currentTime,
  duration,
  widgetOpen,
  widgetMode,
  widgetTransparent,
  widgetAlwaysOnTop,
  pipSupported,
  pipActive,
  onToggleWidgetOpen,
  onChangeWidgetMode,
  onToggleWidgetTransparent,
  onToggleWidgetAlwaysOnTop,
  onPopOutOSWidget,
  onOpenAbout,
  onOpenHelp,
  desktopUpdate,
  onCheckDesktopUpdates,
  onApplyDesktopUpdate,
  soundSettings,
  onOpenSoundEnhancer,
  onApplySoundPreset,
  onOpenCarMode,
  carWakeLockEnabled = true,
  onToggleCarWakeLock,
  pwaInstallable = false,
  pwaInstalled = false,
  pwaIsIOS = false,
  onInstallPwa,
  offlineCount = 0,
  desktopNotifsEnabled = true,
  onToggleDesktopNotifs,
  onTestDesktopNotif,
  themeCustomization = DEFAULT_THEME_CUSTOMIZATION,
  onChangeThemeCustomization,
}) => {
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [clearingSpotify, setClearingSpotify] = useState(false);

  const handleCopyCallback = async () => {
    if (!discord.callbackUrl) return;
    try {
      await navigator.clipboard.writeText(discord.callbackUrl);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 2200);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Settings
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Customize themes, Discord Rich Presence, the Windows desktop widget, and frame-rate cadence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenHelp && (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                triggerHaptic('tap');
                onOpenHelp();
              }}
              className="axiar-press min-h-[40px] px-4 py-2 rounded-lg nomus-surface border hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <HelpCircle size={14} className="text-[var(--accent)]" aria-hidden="true" />
              Help &amp; Video Guide
            </motion.button>
          )}
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              triggerHaptic('tap');
              onOpenAbout();
            }}
            className="axiar-press min-h-[40px] px-4 py-2 rounded-lg nomus-surface border hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Info size={14} className="text-[var(--accent)]" aria-hidden="true" />
            About AXIAR
          </motion.button>
        </div>
      </div>

      {/* 0. Performance & Audio Quality Tier (Low 128k / Medium / High / Peak) + Beat FX & Haptics */}
      <section
        aria-labelledby="settings-quality-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Zap size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-quality-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Audio Quality &amp; Smoothness Mode
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Pick <strong className="text-[var(--text-primary)]">Low (128 kbps)</strong> for ultra-fast zero-lag performance, or <strong className="text-[var(--text-primary)]">Peak</strong> for maximum Hi-Res sound headroom, Dolby/3D/8D clarity, and 120 FPS visuals.
            </p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Audio quality and performance mode"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {QUALITY_PROFILES.map((profile) => {
            const active = qualityTier === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  triggerHaptic('confirm');
                  onChangeQualityTier(profile.id);
                }}
                className={`axiar-press text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'bg-[var(--bg-elevated)]/70 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-bold text-[var(--text-primary)]">
                    {profile.name}
                  </span>
                  <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent)]">
                    {profile.bitrateLabel}
                  </span>
                </div>
                <p className="mt-1 text-[10px] font-mono-tabular text-[var(--text-muted)] tracking-wider">
                  {profile.badge}
                </p>
                <p className="mt-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {profile.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Beat Animations & Tactile Haptics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            role="switch"
            aria-checked={beatFxEnabled}
            onClick={() => {
              triggerHaptic('tap');
              onToggleBeatFx(!beatFxEnabled);
            }}
            className="axiar-press rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Sparkles size={13} className="text-[var(--accent)]" aria-hidden="true" />
                Beat-Reactive UI Animations
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Subtle bass-synced artwork &amp; play button pulse (auto-off in Low mode)
              </p>
            </div>
            <span className="text-xs font-semibold text-[var(--accent)] shrink-0">
              {beatFxEnabled ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={hapticsEnabled}
            onClick={() => {
              onToggleHaptics(!hapticsEnabled);
              if (!hapticsEnabled) triggerHaptic('confirm');
            }}
            className="axiar-press rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Vibrate size={13} className="text-[var(--accent)]" aria-hidden="true" />
                Tactile Click &amp; Beat Haptics
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Button press vibration &amp; Peak beat pulse on supported devices
              </p>
            </div>
            <span className="text-xs font-semibold text-[var(--accent)] shrink-0">
              {hapticsEnabled ? 'On' : 'Off'}
            </span>
          </button>
        </div>
      </section>

      {/* Preferred Music Languages for Smart Recommendations */}
      {onChangePreferredLanguages && (
        <section
          aria-labelledby="settings-languages-heading"
          className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Globe size={17} className="text-[var(--accent)]" aria-hidden="true" />
                <h3
                  id="settings-languages-heading"
                  className="font-display text-lg font-semibold text-[var(--text-primary)]"
                >
                  Preferred Music Languages
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Active taste: <strong className="text-[var(--text-primary)]">{formatLanguageNames(preferredLanguages)}</strong> — updates Discover recommendations and world album suggestions automatically.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {MUSIC_LANGUAGES.map((lang) => {
              const active = preferredLanguages.includes(lang.id);
              return (
                <button
                  key={lang.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic('tap');
                    const next = active
                      ? preferredLanguages.length > 1
                        ? preferredLanguages.filter((l) => l !== lang.id)
                        : preferredLanguages
                      : [...preferredLanguages, lang.id];
                    onChangePreferredLanguages(next);
                  }}
                  className={`axiar-press text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'bg-[var(--bg-elevated)]/70 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {lang.name}
                    </span>
                    {active && <Check size={13} className="text-[var(--accent)] shrink-0" aria-hidden="true" />}
                  </div>
                  <p className="text-[11px] text-[var(--accent)] truncate mt-0.5">{lang.nativeLabel}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Spotify Data Reset Management */}
      {spotify && onClearSpotifyData && (
        <section
          aria-labelledby="settings-spotify-data-heading"
          className="rounded-2xl nomus-surface border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 max-w-2xl">
            <h3
              id="settings-spotify-data-heading"
              className="font-display text-base font-semibold text-[var(--text-primary)]"
            >
              Spotify Synced Data &amp; Clean Reset
            </h3>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              {spotify.syncData || spotify.connected
                ? `Currently synced: ${spotify.importedFeedTracks.length} songs · ${spotify.importedPlaylists.length} playlists · ${spotify.savedAlbums.length} saved albums. Remove all synced Spotify data anytime to start fresh.`
                : 'No Spotify data stored locally right now. Connect Spotify from Library & Sync to auto-import your full feed.'}
            </p>
          </div>
          <button
            type="button"
            disabled={clearingSpotify || (!spotify.syncData && !spotify.connected)}
            onClick={async () => {
              triggerHaptic('warning');
              setClearingSpotify(true);
              try {
                await onClearSpotifyData();
              } finally {
                setClearingSpotify(false);
              }
            }}
            className="axiar-press min-h-[40px] px-4 py-2 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 disabled:opacity-45 border border-rose-500/40 text-rose-400 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-center"
          >
            <Trash2 size={14} aria-hidden="true" />
            {clearingSpotify ? 'Removing Spotify Data...' : 'Remove Spotify Data & Reset'}
          </button>
        </section>
      )}

      {/* 1. Four Themes Switcher */}
      <section aria-labelledby="settings-themes-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <Palette size={17} className="text-[var(--accent)]" aria-hidden="true" />
          <h3
            id="settings-themes-heading"
            className="font-display text-lg font-semibold text-[var(--text-primary)]"
          >
            Appearance & Themes
          </h3>
        </div>

        <div
          role="radiogroup"
          aria-label="AXIAR application theme"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
        >
          {THEME_OPTIONS.map((option, idx) => {
            const selected = theme === option.id;
            return (
              <motion.button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: idx * 0.04, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onChangeTheme(option.id)}
                className={`group text-left rounded-2xl p-4 border transition-colors cursor-pointer nomus-surface ${
                  selected
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'hover:border-[var(--border-strong)]'
                }`}
              >
                {/* Miniature visual swatch preview */}
                <div
                  className="relative h-20 rounded-xl p-2.5 flex flex-col justify-between border overflow-hidden"
                  style={{
                    backgroundColor: option.previewBg,
                    borderColor: option.previewBorder,
                  }}
                >
                  {option.id === 'clear-glass' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 20% 20%, rgba(125,211,252,0.5), transparent 55%), radial-gradient(circle at 82% 80%, rgba(196,181,253,0.42), transparent 55%)',
                      }}
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between">
                    <span
                      className="text-[10px] font-bold tracking-[0.2em]"
                      style={{ color: option.previewText }}
                    >
                      {option.badgeLabel || 'AXIAR'}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: option.previewAccent }}
                    />
                  </div>
                  <div
                    className="relative z-10 h-7 rounded-md border flex items-center justify-between px-2 backdrop-blur-md"
                    style={{
                      backgroundColor: option.previewSurface,
                      borderColor: option.previewBorder,
                    }}
                  >
                    <span
                      className="w-10 h-1.5 rounded-full opacity-80"
                      style={{ backgroundColor: option.previewText }}
                    />
                    <span
                      className="w-4 h-1.5 rounded-full"
                      style={{ backgroundColor: option.previewAccent }}
                    />
                  </div>
                </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {option.name}
                    </span>
                    {selected && (
                      <span className="text-[11px] font-medium text-[var(--accent)]">Active</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {option.tagline}
                  </p>
                  <p className="mt-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--text-muted)]">
                    Font · {option.fontLabel}
                  </p>
                </motion.button>
              );
            })}
        </div>

        {/* Marvel Multiverse Edition Themes */}
        <div className="pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h4 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Marvel Multiverse Collection
              </h4>
            </div>
            <span className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--text-muted)]">
              {MARVEL_THEME_OPTIONS.length} Hero Skins
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Marvel Multiverse themes"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {MARVEL_THEME_OPTIONS.map((option, idx) => {
              const selected = theme === option.id;
              return (
                <motion.button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: idx * 0.04, ease: [0.22, 1, 0.36, 1] }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onChangeTheme(option.id)}
                  className={`group relative overflow-hidden text-left rounded-2xl p-4 border transition-all cursor-pointer nomus-surface ${
                    selected
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  {/* Custom Marvel Hero Preview Swatch */}
                  <div
                    className="relative h-24 rounded-xl p-3 flex flex-col justify-between border overflow-hidden"
                    style={{
                      backgroundColor: option.previewBg,
                      borderColor: option.previewBorder,
                    }}
                  >
                    {option.id === 'thor-odinforce' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'radial-gradient(circle at 80% 20%, rgba(56,189,248,0.5), transparent 52%), radial-gradient(circle at 18% 85%, rgba(250,204,21,0.34), transparent 54%)',
                        }}
                      />
                    )}
                    {option.id === 'marvel-studios' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'radial-gradient(circle at 75% 22%, rgba(226,54,54,0.52), transparent 55%), linear-gradient(135deg, rgba(255,255,255,0.08), transparent 60%)',
                        }}
                      />
                    )}
                    {option.id === 'marvel-ironman' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-4 -top-4 w-20 h-20 rounded-full border-2 border-sky-400/50 bg-sky-400/20 blur-[1px] flex items-center justify-center axiar-arc-pulse"
                      >
                        <span className="w-8 h-8 rounded-full border border-sky-200/80 bg-sky-300/60 shadow-[0_0_16px_rgba(56,189,248,0.9)]" />
                      </div>
                    )}
                    {option.id === 'marvel-captain' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-4 -top-4 w-20 h-20 rounded-full border-4 border-rose-500/70 flex items-center justify-center"
                      >
                        <span className="w-12 h-12 rounded-full border-4 border-slate-100/75 bg-blue-600/70" />
                      </div>
                    )}
                    {option.id === 'marvel-strange' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-5 -top-5 w-24 h-24 rounded-full border border-dashed border-amber-400/80 flex items-center justify-center axiar-mandala-spin"
                      >
                        <span className="w-14 h-14 border border-amber-300/70 rotate-45 shadow-[0_0_18px_rgba(245,158,11,0.6)]" />
                      </div>
                    )}
                    {option.id === 'marvel-doom' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'radial-gradient(circle at 82% 22%, rgba(16,185,129,0.45), transparent 52%), linear-gradient(135deg, rgba(203,213,225,0.12), transparent 60%)',
                        }}
                      />
                    )}
                    {option.id === 'marvel-spiderman' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-75"
                        style={{
                          backgroundImage:
                            'radial-gradient(circle at 80% 25%, rgba(239,68,68,0.45), transparent 55%), repeating-linear-gradient(60deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 14px), repeating-linear-gradient(-60deg, rgba(59,130,246,0.14) 0 1px, transparent 1px 14px)',
                        }}
                      />
                    )}

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AxiarEmblem previewTheme={option.id} className="w-7 h-7 shrink-0" />
                        <span
                          className="text-[10px] font-mono-tabular font-bold tracking-[0.16em]"
                          style={{ color: option.previewText }}
                        >
                          {option.badgeLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: option.previewAccent }}
                        />
                        {option.previewSecondary && (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: option.previewSecondary }}
                          />
                        )}
                      </div>
                    </div>

                    <div
                      className="relative z-10 h-7 rounded-md border flex items-center justify-between px-2.5 backdrop-blur-md"
                      style={{
                        backgroundColor: option.previewSurface,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="text-[9px] font-semibold tracking-wider truncate"
                        style={{ color: option.previewText }}
                      >
                        {option.logoFxLabel}
                      </span>
                      <span
                        className="w-5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: option.previewAccent }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {option.name}
                    </span>
                    {selected && (
                      <span className="text-[11px] font-semibold text-[var(--accent)]">Active</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {option.tagline}
                  </p>
                  <p className="mt-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--text-muted)]">
                    Font · {option.fontLabel}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* DC & Gotham Universe Collection */}
        <div className="pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h4 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                DC &amp; Gotham Collection
              </h4>
            </div>
            <span className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--text-muted)]">
              {DC_THEME_OPTIONS.length} Legends
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="DC and Batman themes"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            {DC_THEME_OPTIONS.map((option, idx) => {
              const selected = theme === option.id;
              return (
                <motion.button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onChangeTheme(option.id)}
                  className={`group relative overflow-hidden text-left rounded-2xl p-4 border transition-all cursor-pointer nomus-surface ${
                    selected
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className="relative h-24 rounded-xl p-3 flex flex-col justify-between border overflow-hidden"
                    style={{
                      backgroundColor: option.previewBg,
                      borderColor: option.previewBorder,
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          option.id === 'batman'
                            ? 'radial-gradient(circle at 82% 22%, rgba(245,183,0,0.42), transparent 52%), linear-gradient(155deg, rgba(255,255,255,0.06), transparent 62%)'
                            : 'radial-gradient(circle at 80% 24%, rgba(59,130,246,0.45), transparent 52%), radial-gradient(circle at 20% 82%, rgba(239,68,68,0.28), transparent 54%)',
                      }}
                    />

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AxiarEmblem previewTheme={option.id} className="w-7 h-7 shrink-0" />
                        <span
                          className="text-[10px] font-mono-tabular font-bold tracking-[0.18em]"
                          style={{ color: option.previewText }}
                        >
                          {option.badgeLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: option.previewAccent }}
                        />
                        {option.previewSecondary && (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: option.previewSecondary }}
                          />
                        )}
                      </div>
                    </div>

                    <div
                      className="relative z-10 h-7 rounded-md border flex items-center justify-between px-2.5 backdrop-blur-md"
                      style={{
                        backgroundColor: option.previewSurface,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="text-[9px] font-semibold tracking-wider truncate"
                        style={{ color: option.previewText }}
                      >
                        {option.logoFxLabel}
                      </span>
                      <span
                        className="w-6 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: option.previewAccent }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {option.name}
                    </span>
                    {selected && (
                      <span className="text-[11px] font-semibold text-[var(--accent)]">Active</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {option.tagline}
                  </p>
                  <p className="mt-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--text-muted)]">
                    Font · {option.fontLabel}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Cinema & Series Icons (Wednesday, KING SRK, Dune) */}
        <div className="pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h4 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Cinema &amp; Series Icons
              </h4>
            </div>
            <span className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--text-muted)]">
              {CINEMA_THEME_OPTIONS.length} Signature Editions
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Cinema and series themes"
            className="grid grid-cols-1 sm:grid-cols-3 gap-4"
          >
            {CINEMA_THEME_OPTIONS.map((option, idx) => {
              const selected = theme === option.id;
              return (
                <motion.button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onChangeTheme(option.id)}
                  className={`group relative overflow-hidden text-left rounded-2xl p-4 border transition-all cursor-pointer nomus-surface ${
                    selected
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className="relative h-24 rounded-xl p-3 flex flex-col justify-between border overflow-hidden"
                    style={{
                      backgroundColor: option.previewBg,
                      borderColor: option.previewBorder,
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          option.id === 'wednesday'
                            ? 'radial-gradient(circle at 82% 20%, rgba(168,85,247,0.44), transparent 55%), repeating-linear-gradient(90deg, rgba(255,255,255,0.04) 0 1px, transparent 1px 16px)'
                            : option.id === 'king-srk'
                            ? 'radial-gradient(circle at 78% 18%, rgba(234,179,8,0.46), transparent 52%), radial-gradient(circle at 20% 88%, rgba(220,38,38,0.32), transparent 55%)'
                            : 'radial-gradient(circle at 76% 24%, rgba(217,119,6,0.48), transparent 54%), radial-gradient(circle at 22% 84%, rgba(56,189,248,0.3), transparent 54%)',
                      }}
                    />

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AxiarEmblem previewTheme={option.id} className="w-7 h-7 shrink-0" />
                        <span
                          className="text-[10px] font-mono-tabular font-bold tracking-[0.16em]"
                          style={{ color: option.previewText }}
                        >
                          {option.badgeLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: option.previewAccent }}
                        />
                        {option.previewSecondary && (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: option.previewSecondary }}
                          />
                        )}
                      </div>
                    </div>

                    <div
                      className="relative z-10 h-7 rounded-md border flex items-center justify-between px-2.5 backdrop-blur-md"
                      style={{
                        backgroundColor: option.previewSurface,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="text-[9px] font-semibold tracking-wider truncate"
                        style={{ color: option.previewText }}
                      >
                        {option.logoFxLabel}
                      </span>
                      <span
                        className="w-5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: option.previewAccent }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {option.name}
                    </span>
                    {selected && (
                      <span className="text-[11px] font-semibold text-[var(--accent)]">Active</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {option.tagline}
                  </p>
                  <p className="mt-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--text-muted)]">
                    Font · {option.fontLabel}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Stranger Things Dual-Dimension Collection */}
        <div className="pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h4 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                Stranger Things — Dual Dimensions
              </h4>
            </div>
            <span className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--text-muted)]">
              2 Dimensions
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Stranger Things themes"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            {STRANGER_THEME_OPTIONS.map((option, idx) => {
              const selected = theme === option.id;
              return (
                <motion.button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  whileHover={{ y: -4, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onChangeTheme(option.id)}
                  className={`group relative overflow-hidden text-left rounded-2xl p-4 border transition-all cursor-pointer nomus-surface ${
                    selected
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div
                    className="relative h-24 rounded-xl p-3 flex flex-col justify-between border overflow-hidden"
                    style={{
                      backgroundColor: option.previewBg,
                      borderColor: option.previewBorder,
                    }}
                  >
                    {option.id === 'stranger-hawkins' ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          backgroundImage:
                            'radial-gradient(circle at 22% 24%, rgba(244,63,94,0.45), transparent 56%), linear-gradient(to top, rgba(244,63,94,0.3) 1px, transparent 1px), linear-gradient(to right, rgba(56,189,248,0.22) 1px, transparent 1px)',
                          backgroundSize: '100% 100%, 20px 14px, 20px 14px',
                        }}
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'radial-gradient(circle at 80% 25%, rgba(220,38,38,0.48), transparent 52%), radial-gradient(circle at 20% 80%, rgba(100,116,139,0.35), transparent 55%)',
                        }}
                      />
                    )}

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AxiarEmblem previewTheme={option.id} className="w-7 h-7 shrink-0" />
                        <span
                          className="text-[10px] font-mono-tabular font-bold tracking-[0.22em]"
                          style={{ color: option.previewText }}
                        >
                          {option.badgeLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: option.previewAccent }}
                        />
                        {option.previewSecondary && (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: option.previewSecondary }}
                          />
                        )}
                      </div>
                    </div>

                    <div
                      className="relative z-10 h-7 rounded-md border flex items-center justify-between px-2.5 backdrop-blur-md"
                      style={{
                        backgroundColor: option.previewSurface,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="text-[9px] font-semibold tracking-wider truncate"
                        style={{ color: option.previewText }}
                      >
                        {option.logoFxLabel}
                      </span>
                      <span
                        className="w-6 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: option.previewAccent }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {option.name}
                    </span>
                    {selected && (
                      <span className="text-[11px] font-semibold text-[var(--accent)]">Active</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {option.tagline}
                  </p>
                  <p className="mt-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--text-muted)]">
                    Font · {option.fontLabel}
                  </p>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* AXIAR Visual Customization Studio */}
        {onChangeThemeCustomization && (
          <div className="pt-5 border-t border-[var(--border-subtle)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sliders size={16} className="text-[var(--accent)]" aria-hidden="true" />
                  <h4 className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]">
                    Visual Customization Studio
                  </h4>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Fine-tune typography, custom accent highlights, reactive AXIAR Logo FX, subtle character backdrops, and glass depth.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeThemeCustomization({ ...DEFAULT_THEME_CUSTOMIZATION })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset Studio
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Font Pack Selector */}
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Type size={14} className="text-[var(--accent)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Typography &amp; Font Style
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {FONT_PACK_OPTIONS.map((pack) => {
                    const active = themeCustomization.fontPack === pack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() =>
                          onChangeThemeCustomization({
                            ...themeCustomization,
                            fontPack: pack.id,
                          })
                        }
                        className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div
                          className="text-xs font-semibold truncate"
                          style={pack.displayFont ? { fontFamily: pack.displayFont } : undefined}
                        >
                          {pack.label}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                          {pack.sample}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color, Logo FX, Character Backdrop & Glass Controls */}
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-4">
                {/* Custom Accent Swatches */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Accent Glow Color
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                      <span>Custom</span>
                      <input
                        type="color"
                        aria-label="Pick custom accent color"
                        value={themeCustomization.accentOverride || '#38bdf8'}
                        onChange={(e) =>
                          onChangeThemeCustomization({
                            ...themeCustomization,
                            accentOverride: e.target.value,
                          })
                        }
                        className="w-6 h-6 rounded border border-[var(--border-strong)] bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_SWATCHES.map((swatch) => {
                      const active =
                        themeCustomization.accentOverride.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.label}
                          type="button"
                          onClick={() =>
                            onChangeThemeCustomization({
                              ...themeCustomization,
                              accentOverride: swatch.hex,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/25"
                            style={{
                              backgroundColor: swatch.hex || 'var(--accent)',
                            }}
                          />
                          {swatch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Logo FX & Subtle Character Backdrop Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={themeCustomization.logoFxEnabled}
                    onClick={() =>
                      onChangeThemeCustomization({
                        ...themeCustomization,
                        logoFxEnabled: !themeCustomization.logoFxEnabled,
                      })
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      themeCustomization.logoFxEnabled
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Sparkles size={12} className="text-[var(--accent)]" aria-hidden="true" />
                        App Logo FX
                      </div>
                      <p className="text-[10px] text-[var(--text-muted)] truncate">
                        Stormbreaker, Bat Cowl, Crown
                      </p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)] shrink-0">
                      {themeCustomization.logoFxEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={themeCustomization.characterBackdropEnabled}
                    onClick={() =>
                      onChangeThemeCustomization({
                        ...themeCustomization,
                        characterBackdropEnabled: !themeCustomization.characterBackdropEnabled,
                      })
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      themeCustomization.characterBackdropEnabled
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Eye size={12} className="text-[var(--accent)]" aria-hidden="true" />
                        Character Art
                      </div>
                      <p className="text-[10px] text-[var(--text-muted)] truncate">
                        Subtle themed silhouettes
                      </p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)] shrink-0">
                      {themeCustomization.characterBackdropEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>

                {/* Character Backdrop Intensity & Glass Frost Depth */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                      <Eye size={12} aria-hidden="true" />
                      Character Visibility
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['subtle', 'balanced', 'vivid'] as BackdropIntensity[]).map((level) => (
                        <button
                          key={level}
                          type="button"
                          disabled={!themeCustomization.characterBackdropEnabled}
                          onClick={() =>
                            onChangeThemeCustomization({
                              ...themeCustomization,
                              backdropIntensity: level,
                            })
                          }
                          className={`py-1.5 rounded-md text-[11px] font-semibold capitalize border transition-colors cursor-pointer disabled:opacity-45 ${
                            themeCustomization.backdropIntensity === level
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                      <Layers size={12} aria-hidden="true" />
                      Glass Frost Depth
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['crisp', 'frosted', 'ultra'] as GlassIntensity[]).map((depth) => (
                        <button
                          key={depth}
                          type="button"
                          onClick={() =>
                            onChangeThemeCustomization({
                              ...themeCustomization,
                              glassIntensity: depth,
                            })
                          }
                          className={`py-1.5 rounded-md text-[11px] font-semibold capitalize border transition-colors cursor-pointer ${
                            themeCustomization.glassIntensity === depth
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {depth}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Discord Rich Presence */}
      <section
        aria-labelledby="settings-discord-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <Radio size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-discord-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Discord Rich Presence
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Automatically share your active AXIAR track, artist, album art, and live listening duration on your Discord profile. Activity clears automatically when playback stops.
            </p>
          </div>

          <motion.button
            type="button"
            role="switch"
            aria-checked={discord.enabled}
            aria-label="Enable Discord Rich Presence"
            whileTap={{ scale: 0.96 }}
            onClick={() => discord.setEnabled(!discord.enabled)}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              discord.enabled
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
            }`}
          >
            {discord.enabled ? 'Rich Presence: Enabled' : 'Rich Presence: Disabled'}
          </motion.button>
        </div>

        {/* Account Connection + Live Activity Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Connect / Disconnect + Bridge Controls */}
          <div className="lg:col-span-7 space-y-4">
            {discord.isDesktopApp ? (
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      discord.ipcReady
                        ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]'
                        : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {discord.ipcReady
                        ? `Connected to Discord Desktop${discord.ipcUsername ? ` as @${discord.ipcUsername}` : ''}`
                        : 'Discord Desktop Native Auto-Connect'}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {discord.ipcReady
                        ? 'Live listening activity is streaming directly to your Discord profile (no web login needed).'
                        : 'AXIAR Desktop connects automatically via local Discord IPC — just keep Discord Desktop open on your PC.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 border ${
                    discord.ipcReady
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {discord.ipcReady ? 'Live Connected' : 'Waiting for Discord'}
                </span>
              </div>
            ) : (
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {discord.connected && discord.discordUser?.avatarUrl && (
                    <img
                      src={discord.discordUser.avatarUrl}
                      alt={discord.discordUser.username}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full border border-[var(--border-strong)] shrink-0 object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {discord.connected && discord.discordUser
                        ? `Connected as ${discord.discordUser.globalName || discord.discordUser.username}`
                        : 'Discord Account'}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {discord.connected && discord.discordUser
                        ? `@${discord.discordUser.username} · Authorized via Discord OAuth2`
                        : discord.connecting
                          ? 'Waiting for Discord authorization in the new window...'
                          : discord.oauthConfigured
                            ? `Discord App ID ${discord.clientId ?? 'configured'} ready · Click Connect Discord to link your profile.`
                            : 'Add DISCORD_CLIENT_ID & DISCORD_CLIENT_SECRET in AI Studio Secrets to authorize via Discord OAuth2.'}
                    </p>
                  </div>
                </div>

                {discord.connected ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => void discord.disconnectDiscord()}
                    className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:border-rose-500/60 text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <Unlink size={14} aria-hidden="true" />
                    Disconnect
                  </motion.button>
                ) : discord.connecting ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={discord.cancelConnect}
                      className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <X size={13} aria-hidden="true" />
                      Cancel
                    </motion.button>
                  </div>
                ) : (
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => void discord.connectDiscord()}
                    className="min-h-[38px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <Link2 size={14} aria-hidden="true" />
                    Connect Discord
                  </motion.button>
                )}
              </div>
            )}

            {!discord.isDesktopApp && discord.pendingAuthUrl && !discord.connected && (
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--accent)]/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Didn&apos;t see the Discord popup? Open authorization directly in a new tab — AXIAR will connect automatically once you approve.
                </p>
                <a
                  href={discord.pendingAuthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Open Discord Authorization
                </a>
              </div>
            )}

            {!discord.isDesktopApp && discord.error && (
              <p role="alert" className="text-xs text-rose-400 leading-relaxed">
                {discord.error}
              </p>
            )}

            {/* Official Windows Discord IPC Companion Bridge */}
            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        discord.ipcBridgeConnected && discord.ipcReady
                          ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                          : discord.ipcBridgeConnected
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Desktop IPC Bridge (Auto-Connect Local RPC)
                    </p>
                    {discord.isDesktopApp && (
                      <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                        Built-in Auto-Start
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    {discord.ipcBridgeConnected
                      ? discord.ipcReady
                        ? `Auto-connected & live on Discord Desktop${discord.ipcUsername ? ` (@${discord.ipcUsername})` : ''}.`
                        : 'Bridge active on 127.0.0.1:64630 — open Discord Desktop app and AXIAR will link automatically.'
                      : discord.isDesktopApp
                        ? 'Starting built-in AXIAR Desktop RPC bridge automatically...'
                        : 'Auto-connects in AXIAR Desktop (.exe). On Web, run the 1-Click Auto-Start Bridge (.bat) once and it connects silently on every Windows login.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={discord.checkingBridge}
                  onClick={() => void discord.checkLocalBridge(true)}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    size={12}
                    className={discord.checkingBridge ? 'animate-spin text-[var(--accent)]' : ''}
                    aria-hidden="true"
                  />
                  {discord.checkingBridge ? 'Checking...' : 'Check Bridge'}
                </button>
              </div>

              {discord.bridgeStatusNote && (
                <p className="text-[11px] text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent)]/25 rounded-lg px-3 py-2 leading-relaxed">
                  {discord.bridgeStatusNote}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {!discord.isDesktopApp && (
                  <a
                    href="/api/download/discord-bridge-starter"
                    download="Start-AXIAR-Discord-Bridge.bat"
                    onClick={discord.watchForBridge}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Download size={13} aria-hidden="true" />
                    1-Click Auto-Start Bridge (.bat)
                  </a>
                )}

                <a
                  href="/api/discord/companion-script"
                  download="axiar-discord-rpc.mjs"
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download size={13} className="text-[var(--accent)]" aria-hidden="true" />
                  Download RPC Script (.mjs)
                </a>

                {discord.callbackUrl && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCallback()}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCallback ? (
                      <>
                        <Check size={12} className="text-emerald-400" aria-hidden="true" />
                        OAuth Redirect Copied
                      </>
                    ) : (
                      <>
                        <Copy size={12} aria-hidden="true" />
                        Copy OAuth Redirect URI
                      </>
                    )}
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-1 border-t border-[var(--border-subtle)]">
                Tip: In AXIAR Desktop (.exe) the bridge runs automatically with zero setup. In Web browsers, double-click <span className="font-mono-tabular text-[var(--text-secondary)]">Start-AXIAR-Discord-Bridge.bat</span> once — it runs silently in the background and auto-connects every time you open AXIAR.
              </p>
            </div>
          </div>

          {/* Right: Live Discord Activity Preview */}
          <div className="lg:col-span-5 rounded-xl bg-black border border-white/12 p-4 text-white flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span className="font-semibold text-white/90">Listening to AXIAR</span>
              <span>{discord.currentActivity ? 'Active' : 'Idle'}</span>
            </div>

            {discord.currentActivity && currentTrack ? (
              <div className="flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <TrackCover
                    src={currentTrack.coverUrl}
                    alt={`${currentTrack.title} Discord cover`}
                    className="w-16 h-16 rounded-xl"
                    iconSize={22}
                  />
                  <span className="absolute -bottom-1 -right-1">
                    <NomusLogo variant="icon" size="sm" className="w-6 h-6" />
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold text-white truncate">
                    {discord.currentActivity.details}
                  </p>
                  <p className="text-xs text-white/75 truncate">{discord.currentActivity.state}</p>
                  <p className="text-[11px] font-mono-tabular text-white/55">
                    {formatTime(currentTime)} / {formatTime(duration || currentTrack.durationSec)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-4 text-xs text-white/60 leading-relaxed">
                {discord.enabled
                  ? 'Activity is hidden while playback is paused or stopped. Play any song to broadcast your listening status.'
                  : 'Discord Rich Presence is currently disabled.'}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. AXIAR Windows Desktop Widget */}
      <section
        aria-labelledby="settings-widget-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <AppWindow size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-widget-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                AXIAR Desktop Widget
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Keep a floating, transparent, movable, and resizable mini-player synced to your active AXIAR theme — including true Windows always-on-top pop-out mode while AXIAR is minimized.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleWidgetOpen}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                widgetOpen
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]'
              }`}
            >
              {widgetOpen ? 'Hide Floating Widget' : 'Show Floating Widget'}
            </button>

            <button
              type="button"
              onClick={onPopOutOSWidget}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ExternalLink size={14} className="text-[var(--accent)]" aria-hidden="true" />
              {pipActive ? 'OS Widget Active' : pipSupported ? 'Pop Out Always-on-Top' : 'Open Standalone Widget'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-primary)]">Layout Mode</span>
            <div className="inline-flex rounded-lg bg-[var(--bg-surface)] p-0.5 border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => onChangeWidgetMode('compact')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  widgetMode === 'compact'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Compact
              </button>
              <button
                type="button"
                onClick={() => onChangeWidgetMode('expanded')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  widgetMode === 'expanded'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Expanded
              </button>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={widgetTransparent}
            onClick={onToggleWidgetTransparent}
            className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-xs font-medium text-[var(--text-primary)]">Transparent Background</span>
            <span className="text-xs font-semibold text-[var(--accent)]">
              {widgetTransparent ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={widgetAlwaysOnTop}
            onClick={onToggleWidgetAlwaysOnTop}
            className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-xs font-medium text-[var(--text-primary)]">Always on Top</span>
            <span className="text-xs font-semibold text-[var(--accent)]">
              {widgetAlwaysOnTop ? 'On' : 'Off'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border-subtle)]">
          <p className="text-xs text-[var(--text-secondary)]">
            Want a dedicated desktop shortcut on Windows 10/11 that opens AXIAR Widget in its own borderless app window?
          </p>
          <a
            href="/api/widget/windows-launcher"
            download="Launch-AXIAR-Widget.bat"
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download size={13} className="text-[var(--accent)]" aria-hidden="true" />
            Download Windows Launcher (.bat)
          </a>
        </div>
      </section>

      {/* 3.25 Android & Android Auto Hub */}
      <section
        aria-labelledby="settings-android-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Smartphone size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-android-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Android &amp; Android Auto
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Full Android support with lockscreen scrub bar, Bluetooth car stereo steering-wheel controls, touch swipe gestures, hands-free Voice Play, Screen Wake Lock, and a native Android Auto Kotlin APK project (<code className="text-[var(--text-primary)]">android-app/</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/download/android-apk"
              download="AXIAR-Android.apk"
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download size={15} aria-hidden="true" />
              Download AXIAR-Android.apk
            </a>

            {onOpenCarMode && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('confirm');
                  onOpenCarMode();
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--accent)]/60 text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Car size={15} className="text-[var(--accent)]" aria-hidden="true" />
                Launch Car Mode
              </button>
            )}

            {!pwaInstalled && pwaInstallable && onInstallPwa && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('confirm');
                  void onInstallPwa();
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Smartphone size={14} className="text-[var(--accent)]" aria-hidden="true" />
                Install PWA
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {onToggleCarWakeLock && (
            <button
              type="button"
              role="switch"
              aria-checked={carWakeLockEnabled}
              onClick={() => {
                triggerHaptic('tap');
                onToggleCarWakeLock(!carWakeLockEnabled);
              }}
              className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <Sun size={14} className="text-[var(--accent)]" aria-hidden="true" />
                Keep Screen Awake in Car
              </span>
              <span className="text-xs font-semibold text-[var(--accent)]">
                {carWakeLockEnabled ? 'On' : 'Off'}
              </span>
            </button>
          )}

          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-primary)]">Offline Car Library</span>
            <span className="text-xs font-semibold text-[var(--accent)] font-mono-tabular">
              {offlineCount} {offlineCount === 1 ? 'song' : 'songs'}
            </span>
          </div>

          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-primary)]">Android App Status</span>
            <span className="text-xs font-semibold text-emerald-400">
              {pwaInstalled ? 'Installed' : pwaIsIOS ? 'Safari Add to Home' : 'Ready to Install'}
            </span>
          </div>
        </div>

        {pwaIsIOS && !pwaInstalled && (
          <p className="text-xs text-[var(--text-secondary)] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3.5 py-2.5">
            On iPhone/iPad Safari: tap the <strong className="text-[var(--text-primary)]">Share</strong> icon and choose <strong className="text-[var(--text-primary)]">Add to Home Screen</strong> for full standalone mode.
          </p>
        )}

        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-1.5 text-xs text-[var(--text-secondary)]">
          <p className="font-semibold text-[var(--text-primary)]">
            Native Android APK &amp; Head-Unit Android Auto Setup
          </p>
          <p className="leading-relaxed">
            Run <code className="text-[var(--text-primary)]">Build-AXIAR-APK.bat</code> (or open the <code className="text-[var(--text-primary)]">android-app</code> folder in Android Studio) to compile <strong className="text-[var(--text-primary)]">AXIAR-Android.apk</strong> with official <code className="text-[var(--text-primary)]">MediaBrowserServiceCompat</code> Android Auto browsing (Recently Played, Liked Songs, Offline Downloads, Drive Mixes), Google Assistant voice play, and lockscreen controls.
          </p>
        </div>
      </section>

      {/* 3.5 Sound Enhancement — Dolby Atmos, Spatial 3D & 10-Band EQ */}
      {soundSettings && onOpenSoundEnhancer && onApplySoundPreset && (
        <section
          aria-labelledby="settings-sound-heading"
          className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 flex-wrap">
                <AudioWaveform size={17} className="text-[var(--accent)]" aria-hidden="true" />
                <h3
                  id="settings-sound-heading"
                  className="font-display text-lg font-semibold text-[var(--text-primary)]"
                >
                  Sound Enhancement — Dolby Atmos &amp; Studio EQ
                </h3>
                <span className="text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-2 py-0.5 rounded-md">
                  {getActivePresetLabel(soundSettings)}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Real-time Web Audio DSP with Dolby Atmos virtualization, Spatial 3D width, Bass Boost, Vocal Clarity, Loudness Normalizer, and a 10-band studio equalizer.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenSoundEnhancer}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-center"
            >
              <Sliders size={14} aria-hidden="true" />
              Open 10-Band EQ Studio
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {SOUND_PRESETS.map((preset) => {
              const active =
                (preset.id === 'off' && !soundSettings.enabled) ||
                (soundSettings.enabled && soundSettings.preset === preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplySoundPreset(preset.id)}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <p className="text-xs font-semibold truncate">{preset.name}</p>
                  <p className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">{preset.badge}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Performance Cadence (60 / 120 FPS) */}
      <section
        aria-labelledby="settings-fps-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Gauge size={17} className="text-[var(--accent)]" aria-hidden="true" />
            <h3
              id="settings-fps-heading"
              className="font-display text-lg font-semibold text-[var(--text-primary)]"
            >
              Frame Rate Cadence
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Standard 60 FPS for efficiency or Max 120 FPS for high-refresh desktop, Android, and ProMotion displays.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => onChangeFpsTarget(60)}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold font-mono-tabular transition-colors cursor-pointer ${
              fpsTarget === 60
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            60 FPS
          </button>
          <button
            type="button"
            onClick={() => onChangeFpsTarget(120)}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold font-mono-tabular transition-colors cursor-pointer ${
              fpsTarget === 120
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            120 FPS
          </button>
        </div>
      </section>

      {/* 4b. Native Windows Desktop Notifications */}
      {onToggleDesktopNotifs && (
        <section
          aria-labelledby="settings-desktop-notifs-heading"
          className="rounded-2xl nomus-surface border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 max-w-xl">
            <div className="flex items-center gap-2">
              <Bell size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-desktop-notifs-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Windows Desktop Notifications
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Receive native Windows Action Center notifications for Now Playing changes, Host music drops, and Cloud Updates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onTestDesktopNotif && (
              <button
                type="button"
                onClick={onTestDesktopNotif}
                className="axiar-press min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Test Notification
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={desktopNotifsEnabled}
              onClick={() => onToggleDesktopNotifs(!desktopNotifsEnabled)}
              className={`axiar-press min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                desktopNotifsEnabled
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-secondary)]'
              }`}
            >
              {desktopNotifsEnabled ? 'Notifications: On' : 'Notifications: Off'}
            </button>
          </div>
        </section>
      )}

      {/* 5. Live Cloud Auto-Updater (OTA Updates for Desktop .exe & Web) */}
      <section
        aria-labelledby="settings-ota-heading"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <CloudDownload size={17} className="text-[var(--accent)]" aria-hidden="true" />
              <h3
                id="settings-ota-heading"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Live Cloud Auto-Updates
              </h3>
              <span className="text-[11px] font-mono-tabular text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-2 py-0.5 rounded-md">
                v{desktopUpdate?.currentVersion || '7.0.0'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {discord.isDesktopApp
                ? desktopUpdate?.message ||
                  'AXIAR Desktop automatically downloads new cloud updates in the background — your users never need to reinstall Setup.exe.'
                : 'Installed AXIAR Desktop (.exe) users automatically pull every future feature & UI update directly from AXIAR Cloud with zero re-downloads.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {desktopUpdate?.status === 'ready' && onApplyDesktopUpdate ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onApplyDesktopUpdate}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Sparkles size={14} aria-hidden="true" />
                Update &amp; Reload Now
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                disabled={desktopUpdate?.status === 'checking' || desktopUpdate?.status === 'downloading'}
                onClick={onCheckDesktopUpdates}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={
                    desktopUpdate?.status === 'checking' || desktopUpdate?.status === 'downloading'
                      ? 'animate-spin text-[var(--accent)]'
                      : 'text-[var(--accent)]'
                  }
                  aria-hidden="true"
                />
                {desktopUpdate?.status === 'downloading'
                  ? `Downloading (${desktopUpdate.progress}%)...`
                  : desktopUpdate?.status === 'checking'
                    ? 'Checking Cloud...'
                    : 'Check for Updates'}
              </motion.button>
            )}
          </div>
        </div>

        {desktopUpdate?.status === 'downloading' && (
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${Math.max(8, desktopUpdate.progress)}%` }}
            />
          </div>
        )}
      </section>
    </div>
  );
};
