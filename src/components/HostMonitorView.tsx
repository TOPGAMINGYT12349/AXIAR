import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Globe,
  Headphones,
  Laptop,
  Lock,
  Monitor,
  Music2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import type { HostListenersSnapshot, ListenerPresence, Track } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { formatLanguageNames, normalizeLanguageList } from '../utils/languageConfig';
import { computeLiveSyncedPositionSec } from '../services/presenceService';
import { TrackCover } from './TrackCover';

interface HostMonitorViewProps {
  isHost: boolean;
  connected: boolean;
  snapshot: HostListenersSnapshot | null;
  onRefresh: () => Promise<HostListenersSnapshot | null>;
  onListenAlong?: (track: Track, startAtSec: number, listenerName: string) => void;
}

function formatDurationSince(tsMs?: number): string {
  if (!tsMs || !Number.isFinite(tsMs)) return 'Just joined';
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return `${diffSec}s online`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m online`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

function formatPlatformLabel(platform: ListenerPresence['platform']): string {
  if (platform === 'windows-exe') return 'Windows PC .exe';
  if (platform === 'mobile') return 'Mobile';
  return 'Web Desktop';
}

export const HostMonitorView: React.FC<HostMonitorViewProps> = ({
  isHost,
  connected,
  snapshot,
  onRefresh,
  onListenAlong,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'playing' | 'desktop'>('all');

  useEffect(() => {
    if (!isHost) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isHost, onRefresh]);

  const handleManualRefresh = async () => {
    triggerHaptic('tap');
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const listeners = snapshot?.listeners || [];

  const stats = useMemo(() => {
    const windowsCount = listeners.filter((l) => l.platform === 'windows-exe').length;
    const mobileCount = listeners.filter((l) => l.platform === 'mobile').length;
    const webCount = listeners.length - windowsCount - mobileCount;
    const langCounts = new Map<string, number>();
    const trackCounts = new Map<
      string,
      { title: string; artist: string; coverUrl?: string; count: number }
    >();

    for (const l of listeners) {
      for (const lang of l.languages || []) {
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      }
      if (l.isPlaying && l.currentTrack?.title) {
        const key = `${l.currentTrack.title.toLowerCase()}__${l.currentTrack.artist.toLowerCase()}`;
        const existing = trackCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          trackCounts.set(key, {
            title: l.currentTrack.title,
            artist: l.currentTrack.artist,
            coverUrl: l.currentTrack.coverUrl || '',
            count: 1,
          });
        }
      }
    }

    const topLanguageEntry = Array.from(langCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    const topTracks = Array.from(trackCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      windowsCount,
      mobileCount,
      webCount,
      topLanguage: topLanguageEntry
        ? formatLanguageNames(normalizeLanguageList([topLanguageEntry[0]]))
        : 'Hindi',
      topTracks,
    };
  }, [listeners]);

  const filteredListeners = useMemo(() => {
    if (filterMode === 'playing') {
      return listeners.filter((l) => l.isPlaying && l.currentTrack);
    }
    if (filterMode === 'desktop') {
      return listeners.filter((l) => l.platform === 'windows-exe');
    }
    return listeners;
  }, [listeners, filterMode]);

  if (!isHost) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)]">
          <Lock size={20} aria-hidden="true" />
        </div>
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          Host Access Only
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Live listener analytics are restricted to the verified AXIAR Host account.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-8">
      {/* Header */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>Host Live Pulse · Private Console</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Live AXIAR Listeners &amp; Now Playing
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Real-time view of everyone currently using AXIAR across Windows PC, Web, and Mobile —
            visible strictly to your verified Host account.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
              connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? 'bg-emerald-400 animate-pulse' : 'bg-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
            {connected ? 'Live Stream Active' : 'Reconnecting'}
          </span>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="axiar-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Users Online Now</span>
            <Users size={15} className="text-[var(--accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            {snapshot?.totalOnline ?? listeners.length}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">Active live connections</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Playing Music Now</span>
            <Headphones size={15} className="text-emerald-400" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            {snapshot?.activeListeners ?? 0}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">Live audio playback</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>PC .exe / Web / Mobile</span>
            <Monitor size={15} className="text-sky-400" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {stats.windowsCount} / {stats.webCount} / {stats.mobileCount}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">Platform breakdown</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Top Language</span>
            <Globe size={15} className="text-amber-400" aria-hidden="true" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] truncate">
            {stats.topLanguage}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">Most preferred right now</p>
        </div>
      </section>

      {/* Top Songs Playing Right Now */}
      {stats.topTracks.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity size={16} className="text-[var(--accent)]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Most Played Right Now
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {stats.topTracks.map((track, idx) => (
              <div
                key={`${track.title}-${idx}`}
                className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              >
                <TrackCover
                  src={track.coverUrl || ''}
                  alt={track.title}
                  className="w-11 h-11 rounded-lg shrink-0"
                  iconSize={16}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {track.title}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">{track.artist}</p>
                </div>
                <span className="font-mono-tabular text-xs font-bold px-2 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                  {track.count} live
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Listeners Table / Cards */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Connected Listeners ({filteredListeners.length})
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Updates automatically whenever someone opens AXIAR or switches tracks.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Online' },
                { id: 'playing', label: 'Playing Now' },
                { id: 'desktop', label: 'Windows .exe' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setFilterMode(tab.id);
                }}
                className={`axiar-press px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  filterMode === tab.id
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredListeners.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Music2 size={24} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              No listeners match this filter right now.
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              As soon as users open AXIAR or start playing songs, their live feed appears here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredListeners.map((listener) => {
              const PlatformIcon =
                listener.platform === 'windows-exe'
                  ? Monitor
                  : listener.platform === 'mobile'
                  ? Smartphone
                  : Laptop;
              return (
                <article
                  key={listener.sessionId}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 flex flex-col gap-3"
                >
                  {/* Listener identity row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            listener.isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400/70'
                          }`}
                          aria-hidden="true"
                        />
                        <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                          {listener.displayName}
                        </p>
                        {listener.isHost && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                            Host
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {listener.email
                          ? listener.email
                          : listener.accountType === 'local'
                          ? 'Local PC Profile'
                          : 'Guest Listener'}
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-medium text-[var(--text-secondary)] shrink-0">
                      <PlatformIcon size={11} aria-hidden="true" />
                      {formatPlatformLabel(listener.platform)}
                    </span>
                  </div>

                  {/* Currently playing song */}
                  {listener.currentTrack ? (
                    <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                      <TrackCover
                        src={listener.currentTrack.coverUrl}
                        alt={listener.currentTrack.title}
                        className="w-11 h-11 rounded-md shrink-0"
                        iconSize={15}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent)]">
                          {listener.isPlaying ? 'Listening Now' : 'Paused'}
                        </p>
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {listener.currentTrack.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {listener.currentTrack.artist}
                          {listener.currentTrack.album ? ` · ${listener.currentTrack.album}` : ''}
                        </p>
                      </div>
                      {onListenAlong && (
                        <button
                          type="button"
                          onClick={() => {
                            const lt = listener.currentTrack!;
                            const syncedSec = Math.floor(computeLiveSyncedPositionSec(listener));
                            onListenAlong(
                              {
                                id: lt.id || `live_${listener.sessionId}`,
                                title: lt.title,
                                artist: lt.artist || 'Unknown Artist',
                                album: lt.album || 'Listen Along',
                                genre: 'Pop',
                                durationSec: lt.durationSec || 210,
                                coverUrl: lt.coverUrl || '',
                                audioType: 'youtube',
                                audioUrl: '',
                                chunkCount: 0,
                                mimeType: 'audio/mpeg',
                                fileSizeBytes: 0,
                                uploaderUid: listener.uid || 'listen_along',
                                uploaderName: listener.displayName,
                                isPublic: true,
                                playCount: 0,
                                createdAtMs: Date.now(),
                                externalSource: 'youtube',
                              },
                              syncedSec,
                              listener.displayName
                            );
                          }}
                          className="axiar-press px-2.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Headphones size={12} aria-hidden="true" />
                          Listen Along
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                      Browsing AXIAR · No track playing yet
                    </div>
                  )}

                  {/* Metadata footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        {listener.qualityTier.toUpperCase()}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        {listener.theme}
                      </span>
                      {listener.languages && listener.languages.length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                          {formatLanguageNames(normalizeLanguageList(listener.languages))}
                        </span>
                      )}
                    </div>
                    <span className="font-mono-tabular">
                      {formatDurationSince(listener.connectedAtMs)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
