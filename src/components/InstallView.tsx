import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Gauge,
  Laptop,
  MonitorDown,
  Share,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { FpsTarget } from '../types/music';
import type { PlatformKind } from '../hooks/usePWAInstall';
import { resolveApiUrl } from '../utils/apiBase';
import { AudioVisualizerCanvas } from './AudioVisualizerCanvas';

const PUBLIC_SHARED_URL = 'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

interface InstallViewProps {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  platform: PlatformKind;
  onInstall: () => Promise<boolean>;
  fpsTarget: FpsTarget;
  onChangeFpsTarget: (fps: FpsTarget) => void;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}

export const InstallView: React.FC<InstallViewProps> = ({
  isInstallable,
  isInstalled,
  isIOS,
  platform,
  onInstall,
  fpsTarget,
  onChangeFpsTarget,
  analyser,
  isPlaying,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPcLink, setCopiedPcLink] = useState(false);
  const [downloadedInstaller, setDownloadedInstaller] = useState(false);

  const shareOrigin =
    typeof window !== 'undefined' &&
    !window.location.origin.startsWith('file://') &&
    !window.location.hostname.includes('ais-dev-') &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
      ? window.location.origin
      : PUBLIC_SHARED_URL;

  const pcInstallerDownloadUrl = resolveApiUrl('/api/download/pc-installer');
  const pcShareLink = `${shareOrigin}/?install=pc`;

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareOrigin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard fallback ignored if restricted
    }
  };

  const handleCopyPcShareLink = async () => {
    try {
      await navigator.clipboard.writeText(pcShareLink);
      setCopiedPcLink(true);
      setTimeout(() => setCopiedPcLink(false), 2500);
    } catch {
      // Clipboard fallback ignored if restricted
    }
  };

  const handleDownloadPcInstaller = () => {
    setDownloadedInstaller(true);
    setTimeout(() => setDownloadedInstaller(false), 4500);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            AXIAR for PC, Android &amp; iOS
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Install AXIAR directly onto your home screen or desktop as a standalone app with lock-screen media controls, offline caching, and instant access to every uploaded song.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void onInstall()}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download size={16} aria-hidden="true" />
              Install AXIAR Now
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyShareUrl()}
            className="min-h-[44px] px-4 py-2.5 rounded-lg nomus-surface hover:bg-[var(--bg-surface-hover)] border text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check size={14} className="text-emerald-500" aria-hidden="true" />
                App Link Copied
              </>
            ) : (
              <>
                <Copy size={14} aria-hidden="true" />
                Copy Share Link
              </>
            )}
          </button>
        </div>
      </div>

      {isInstalled && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-500">
          AXIAR is running in standalone app mode on this device.
        </div>
      )}

      {/* Share & Auto-Install Windows PC Card */}
      <section
        aria-labelledby="pc-autoinstall-heading"
        className="rounded-2xl nomus-surface border border-[var(--accent)]/40 p-6 sm:p-7 space-y-5 relative overflow-hidden"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              <Sparkles size={14} aria-hidden="true" />
              <span>Zero-Setup Windows PC Sharing</span>
            </div>
            <h3
              id="pc-autoinstall-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]"
            >
              Share AXIAR for Windows PC (Auto-Downloads Everything)
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Send the tiny <strong className="text-[var(--text-primary)]">AXIAR-PC-Auto-Installer.bat</strong> or your compiled <strong className="text-[var(--text-primary)]">AXIAR Setup.exe</strong> directly on WhatsApp, Discord, or Telegram — or share the 1-click PC link. Google Sign-In (native browser handoff), Spotify Sync, Discord Rich Presence, taskbar controls, and automatic cloud updates work out of the box on every Windows 10/11 PC.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
            <a
              href={pcInstallerDownloadUrl}
              download="AXIAR-PC-Auto-Installer.bat"
              onClick={handleDownloadPcInstaller}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer shadow-lg"
            >
              <MonitorDown size={16} aria-hidden="true" />
              {downloadedInstaller ? 'Downloading Auto-Installer...' : 'Download PC Auto-Installer'}
            </a>

            <button
              type="button"
              onClick={() => void handleCopyPcShareLink()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedPcLink ? (
                <>
                  <Check size={14} className="text-emerald-400" aria-hidden="true" />
                  PC Share Link Copied
                </>
              ) : (
                <>
                  <Share2 size={14} aria-hidden="true" />
                  Copy PC Auto-Install Link
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">1. Auto-Installs Missing Tools</p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Automatically installs Node.js LTS &amp; the AXIAR desktop runtime in the background if missing.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">2. Taskbar Hover &amp; Discord RPC</p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Hover on the Windows taskbar icon to Play, Pause, Next, or Prev — with auto Discord status.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-primary)]">3. Always Live &amp; Updated</p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Every song or Spotify playlist you publish as Host appears automatically on your friends&apos; PCs.
            </p>
          </div>
        </div>
      </section>

      {/* 3-Platform Install Cards */}
      <section aria-label="Platform installation guides" className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <article
          className={`rounded-2xl p-6 nomus-surface border ${
            platform === 'pc' ? 'border-[var(--accent)]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <Laptop size={22} className="text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xs text-[var(--text-muted)]">
              {platform === 'pc' ? 'Detected Device' : 'Windows · macOS · Linux'}
            </span>
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
            AXIAR for PC
          </h3>
          <ol className="mt-3 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed list-decimal list-inside">
            <li>Open AXIAR in Chrome, Edge, or Brave on your computer.</li>
            <li>
              Click <strong className="text-[var(--text-primary)]">Install AXIAR Now</strong> above or the install icon in your browser address bar.
            </li>
            <li>Launch AXIAR from your taskbar, Dock, or Start menu with keyboard media key support and desktop widget pop-out.</li>
          </ol>
        </article>

        <article
          className={`rounded-2xl p-6 nomus-surface border ${
            platform === 'android' ? 'border-[var(--accent)]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <Smartphone size={22} className="text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xs text-[var(--text-muted)]">
              {platform === 'android' ? 'Detected Device' : 'Android 10+ · 120Hz Ready'}
            </span>
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
            AXIAR for Android &amp; Android Auto
          </h3>
          <ol className="mt-3 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed list-decimal list-inside">
            <li>
              Tap <strong className="text-[var(--text-primary)]">Download AXIAR-Android.apk</strong> below and install directly on your Android phone (includes native Android Auto support).
            </li>
            <li>
              Or tap <strong className="text-[var(--text-primary)]">Install AXIAR Now</strong> in Chrome for instant PWA home-screen install.
            </li>
            <li>Enjoy lock-screen scrub bar, Bluetooth car controls, Car Mode voice search, and 60/120 FPS visuals.</li>
          </ol>
          <a
            href={resolveApiUrl('/api/download/android-apk')}
            download="AXIAR-Android.apk"
            className="mt-4 w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download size={15} aria-hidden="true" />
            Download AXIAR-Android.apk
          </a>
        </article>

        <article
          className={`rounded-2xl p-6 nomus-surface border ${
            isIOS ? 'border-[var(--accent)]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <Share size={22} className="text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xs text-[var(--text-muted)]">
              {isIOS ? 'Detected Device' : 'iPhone & iPad · ProMotion'}
            </span>
          </div>
          <h3 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
            AXIAR for iOS
          </h3>
          <ol className="mt-3 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed list-decimal list-inside">
            <li>
              Open AXIAR in <strong className="text-[var(--text-primary)]">Safari</strong> on iPhone or iPad.
            </li>
            <li>
              Tap the <strong className="text-[var(--text-primary)]">Share</strong> icon in the bottom toolbar.
            </li>
            <li>
              Scroll down and tap <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>, then tap <strong className="text-[var(--text-primary)]">Add</strong>.
            </li>
          </ol>
        </article>
      </section>

      {/* 60 FPS Standard / 120 FPS Max Performance Section */}
      <section
        aria-labelledby="fps-settings-heading"
        className="rounded-2xl nomus-surface border p-6 sm:p-8"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium">
              <Gauge size={15} aria-hidden="true" />
              <span>Display Motion &amp; Visualizer Cadence</span>
            </div>
            <h3 id="fps-settings-heading" className="mt-2 font-display text-xl font-semibold text-[var(--text-primary)]">
              Standard 60 FPS &amp; Max 120 FPS Support
            </h3>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              AXIAR defaults to balanced 60 FPS rendering for battery efficiency and unlocks full 120 FPS frame pacing on ProMotion iPhones, high-refresh Android phones, and 120Hz+ desktop displays.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Visualizer frame rate target"
            className="inline-flex p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0 self-start md:self-center"
          >
            <button
              type="button"
              role="radio"
              aria-checked={fpsTarget === 60}
              onClick={() => onChangeFpsTarget(60)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap cursor-pointer ${
                fpsTarget === 60
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              60 FPS Standard
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={fpsTarget === 120}
              onClick={() => onChangeFpsTarget(120)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold font-mono-tabular transition-colors whitespace-nowrap cursor-pointer ${
                fpsTarget === 120
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              120 FPS Max
            </button>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-3">
            <span>Live Spectrum Engine Preview</span>
            <span className="font-mono-tabular text-[var(--accent)]">
              Target: {fpsTarget} FPS ({fpsTarget === 120 ? '8.33 ms' : '16.67 ms'} frame budget)
            </span>
          </div>
          <AudioVisualizerCanvas
            analyser={analyser}
            isPlaying={isPlaying}
            fpsTarget={fpsTarget}
            variant="expanded"
            className="w-full h-24 block"
          />
        </div>
      </section>
    </div>
  );
};
