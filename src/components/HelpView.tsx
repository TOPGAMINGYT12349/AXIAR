import React, { useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  Disc3,
  Globe,
  HelpCircle,
  KeyRound,
  MessageSquare,
  Monitor,
  Sliders,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { AppView } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { CREATOR_LINKS } from '../utils/languageConfig';
import { CreatorSocialBar } from './CreatorSocialBar';
import { HelpTutorialPlayer } from './HelpTutorialPlayer';

interface HelpViewProps {
  onNavigate: (view: AppView) => void;
  onOpenLogin: () => void;
  onOpenSoundEnhancer: () => void;
  onOpenSpotifySync: () => void;
}

interface GuideSection {
  id: string;
  title: string;
  subtitle: string;
  icon: React.FC<{ size?: number; className?: string }>;
  steps: string[];
  actionLabel: string;
  onAction: () => void;
}

export const HelpView: React.FC<HelpViewProps> = ({
  onNavigate,
  onOpenLogin,
  onOpenSoundEnhancer,
  onOpenSpotifySync,
}) => {
  const [openId, setOpenId] = useState<string>('spotify');

  const guides: GuideSection[] = [
    {
      id: 'login',
      title: '1. Sign In — Google & Quick Local Profile',
      subtitle: 'Works seamlessly on both Web and the Windows PC (.exe) app',
      icon: KeyRound,
      steps: [
        'Click Sign In in the top bar or left sidebar.',
        'Choose "Continue with Google" to sync likes, playlists, and chat across devices. Inside the Windows .exe app, Google Sign-In safely opens your default browser and returns automatically into AXIAR.',
        'Prefer zero sign-up? Type any display name under Quick Local Profile to personalize your greeting, save playlists locally, and join Live Lounge chat immediately.',
      ],
      actionLabel: 'Open Sign In',
      onAction: () => {
        triggerHaptic('tap');
        onOpenLogin();
      },
    },
    {
      id: 'spotify',
      title: '2. Connect Spotify & Clean Reset Anytime',
      subtitle: 'Auto-sync your full Spotify feed or wipe & re-import fresh',
      icon: Disc3,
      steps: [
        'Go to Library & Sync → External / Spotify Connect and click "Connect Spotify".',
        'Once signed in, AXIAR automatically imports your Liked Songs, Playlists, Saved Albums, and Personalized Recommendations straight into Discover and Albums.',
        'Want a clean slate or switching accounts? Click "Remove Spotify Data" inside Library & Sync or "Remove Spotify Data & Reset" in Settings to wipe all cached Spotify tracks, playlists, and sessions completely.',
      ],
      actionLabel: 'Open Spotify Sync',
      onAction: () => {
        triggerHaptic('tap');
        onOpenSpotifySync();
      },
    },
    {
      id: 'search',
      title: '3. Global Search & Worldwide Albums',
      subtitle: 'Find any artist, track, or full album from around the world',
      icon: Globe,
      steps: [
        'Use the top search bar or open Search from the sidebar to query millions of global songs and albums.',
        'Switch to Albums to browse your synced collections alongside global album releases with full tracklists and instant playback.',
        'Click any album title while a song is playing to jump straight into its full album view.',
      ],
      actionLabel: 'Open World Albums',
      onAction: () => {
        triggerHaptic('tap');
        onNavigate('albums');
      },
    },
    {
      id: 'audio',
      title: '4. Dolby Atmos, 3D / 8D Audio & Low–Peak Modes',
      subtitle: 'Real-time Web Audio DSP + zero-lag smoothness presets',
      icon: AudioWaveform,
      steps: [
        'Click the Sound Studio (Dolby / 8D) button in the bottom player dock to enable Dolby Atmos, 3D Spatial Audio, or 8D Concert Orbit (best with headphones).',
        'Adjust the 8D Orbit Speed slider, Bass Boost, Vocal Clarity, or the 10-Band Graphic Equalizer live while music plays.',
        'In Settings → Audio Quality & Smoothness Mode, choose Low (128 kbps · disables heavy blur for zero lag), Medium (192 kbps), High (320 kbps), or Peak (Hi-Res headroom · 120 FPS + max beat FX & haptics).',
      ],
      actionLabel: 'Open 8D / Dolby Studio',
      onAction: () => {
        triggerHaptic('tap');
        onOpenSoundEnhancer();
      },
    },
    {
      id: 'desktop',
      title: '5. Smooth Side Panels, Shortcuts & Windows PC (.exe)',
      subtitle: 'Collapsible navigation rail, Queue drawer, and Windows taskbar controls',
      icon: Monitor,
      steps: [
        'Click the collapse arrow at the top of the left Sidebar to shrink it into a clean icon rail — hover over it anytime for a smooth peek.',
        'Toggle the right Queue & Recently Played drawer from the bottom dock for smooth spring expand/collapse.',
        'Press Space anywhere (outside text boxes) to Play or Pause. In the Windows PC app, hover over the AXIAR taskbar icon to use Prev, Play/Pause, Next, and Like without switching windows.',
      ],
      actionLabel: 'Open Quality & PC Settings',
      onAction: () => {
        triggerHaptic('tap');
        onNavigate('settings');
      },
    },
    {
      id: 'chat',
      title: '6. Live Lounge & Private Chat with Host',
      subtitle: 'Hang out with listeners, share active tracks, or message the creator',
      icon: MessageSquare,
      steps: [
        'Open Connect & Chat from the left sidebar to join the public Live Lounge.',
        'Click "Share Current Track" to drop a playable song card right into the chat stream.',
        'Switch to Private Host Chat to send direct suggestions, song requests, or feedback to host Pratyaksh Tyagi.',
      ],
      actionLabel: 'Open Connect & Chat',
      onAction: () => {
        triggerHaptic('tap');
        onNavigate('connect');
      },
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-[0.22em] text-[var(--accent)]">
            AXIAR Help Center
          </p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2.5">
            <HelpCircle size={24} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
            How to Use &amp; Connect AXIAR
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Watch the interactive walkthrough video below or expand any step-by-step guide to set up Spotify sync, Google login, 8D/Dolby sound, and zero-lag quality modes.
          </p>
        </div>
      </header>

      {/* Primary Interactive Video Guide */}
      <HelpTutorialPlayer />

      {/* Quick Action Shortcuts */}
      <section aria-label="Quick setup shortcuts" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Connect Spotify',
            desc: 'Auto-sync playlists & likes',
            icon: Disc3,
            onClick: onOpenSpotifySync,
          },
          {
            label: '8D / 3D / Dolby',
            desc: 'Spatial sound & 10-band EQ',
            icon: Sliders,
            onClick: onOpenSoundEnhancer,
          },
          {
            label: 'Low → Peak Mode',
            desc: '128k zero-lag or Hi-Res',
            icon: Zap,
            onClick: () => onNavigate('settings'),
          },
          {
            label: 'Reset Spotify Data',
            desc: 'Clean wipe & fresh sync',
            icon: Trash2,
            onClick: () => onNavigate('settings'),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                item.onClick();
              }}
              className="axiar-press text-left rounded-xl nomus-surface border hover:border-[var(--accent)] p-4 transition-colors cursor-pointer"
            >
              <Icon size={17} className="text-[var(--accent)] mb-2" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                {item.label}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.desc}</p>
            </button>
          );
        })}
      </section>

      {/* Expandable Step-by-Step Guides */}
      <section aria-labelledby="help-guides-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3
            id="help-guides-heading"
            className="font-display text-lg font-bold text-[var(--text-primary)]"
          >
            Step-by-Step Setup &amp; Feature Guides
          </h3>
          <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
            {guides.length} Topics
          </span>
        </div>

        <div className="space-y-2.5">
          {guides.map((guide) => {
            const Icon = guide.icon;
            const expanded = openId === guide.id;
            return (
              <div
                key={guide.id}
                className={`rounded-xl nomus-surface border transition-colors overflow-hidden ${
                  expanded ? 'border-[var(--accent)]/60' : 'border-[var(--border-subtle)]'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => {
                    triggerHaptic('tap');
                    setOpenId(expanded ? '' : guide.id);
                  }}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-surface-hover)]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <Icon size={17} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {guide.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {guide.subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    size={16}
                    className={`text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                      expanded ? 'rotate-180 text-[var(--accent)]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {expanded && (
                  <div className="px-5 pb-5 pt-1 border-t border-[var(--border-subtle)] space-y-4">
                    <ol className="space-y-2.5 pt-2">
                      {guide.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-3 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                          <span className="font-mono-tabular text-[11px] font-bold text-[var(--accent)] mt-0.5 shrink-0">
                            0{i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={guide.onAction}
                      className="axiar-press min-h-[36px] px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {guide.actionLabel}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Creator & Host Card — Pratyaksh Tyagi (NO NEED) */}
      <section
        aria-label="About the creator"
        className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <img
              src={CREATOR_LINKS.brandBannerPath}
              alt="NO NEED creator logo"
              className="w-16 h-12 rounded-xl object-cover border border-[var(--border-strong)] bg-white shrink-0"
            />
            <div className="space-y-1">
              <p className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                <Sparkles size={12} aria-hidden="true" />
                Built &amp; Hosted by {CREATOR_LINKS.creatorName} ({CREATOR_LINKS.brandName})
              </p>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                Connect directly with <strong className="text-[var(--text-primary)]">{CREATOR_LINKS.creatorName}</strong> on YouTube or Discord, drop feedback in the Live Lounge, or request features &amp; songs anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              onNavigate('connect');
            }}
            className="axiar-press min-h-[38px] px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-center"
          >
            Message Host
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)]">
          <CreatorSocialBar compact />
        </div>
      </section>
    </div>
  );
};
