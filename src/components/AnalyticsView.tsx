import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Check,
  Clock,
  Flame,
  Headphones,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { ListeningAnalyticsResult } from '../hooks/useListeningAnalytics';
import type { Track } from '../types/music';
import { TrackCover } from './TrackCover';

interface AnalyticsViewProps {
  userName: string;
  analytics: ListeningAnalyticsResult;
  allTracks: Track[];
  onPlayTrack: (track: Track, list: Track[]) => void;
}

function formatDurationHuman(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSec}s`;
  return `${remSec}s`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  userName,
  analytics,
  allTracks,
  onPlayTrack,
}) => {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const maxDayMinutes = Math.max(1, ...analytics.last7Days.map((d) => d.minutes));
  const maxArtistSeconds = Math.max(1, ...analytics.topArtists.map((a) => a.seconds));
  const maxGenreSeconds = Math.max(1, ...analytics.topGenres.map((g) => g.seconds));

  const playableTopTracks = analytics.topTracks
    .map((stat) => allTracks.find((t) => t.id === stat.trackId) || stat.trackSnapshot)
    .filter((t): t is Track => Boolean(t));

  const handleCopySummary = async () => {
    const topSong = analytics.topTracks[0]
      ? `${analytics.topTracks[0].title} by ${analytics.topTracks[0].artist} (${analytics.topTracks[0].playCount} plays)`
      : 'Just getting started';
    const topArtist = analytics.topArtists[0]?.name || 'Exploring';
    const text = [
      `AXIAR v7.0 Listening Pulse — ${userName}`,
      `Total Time Listened: ${formatDurationHuman(analytics.stats.totalSeconds)}`,
      `Today: ${formatDurationHuman(analytics.todaySeconds)} | Streak: ${analytics.streakDays} day(s)`,
      `Most Played Song: ${topSong}`,
      `Top Artist: ${topArtist} | Vibe: ${analytics.vibeBadge} (${analytics.peakHourLabel})`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2600);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-7 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            <Activity size={14} aria-hidden="true" />
            <span>AXIAR v7.0 Listening Pulse</span>
          </div>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Your Listening Analytics
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live stats for {userName} — exact time listened, most played songs, top artists, and daily trends.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedSummary ? (
              <>
                <Check size={14} aria-hidden="true" />
                Stats Copied
              </>
            ) : (
              <>
                <Share2 size={14} aria-hidden="true" />
                Share My Stats
              </>
            )}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl nomus-surface hover:bg-[var(--bg-surface-hover)] border text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                analytics.resetAnalytics();
                setConfirmReset(false);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs font-semibold text-rose-300 cursor-pointer"
            >
              Confirm Reset
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Metric Cards */}
      <section aria-label="Listening overview KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Time Used',
            value: formatDurationHuman(analytics.stats.totalSeconds),
            sub: `Today: ${formatDurationHuman(analytics.todaySeconds)}`,
            icon: <Clock size={18} className="text-[var(--accent)]" aria-hidden="true" />,
          },
          {
            label: 'Tracks Played',
            value: analytics.stats.totalPlays.toLocaleString(),
            sub: `${Object.keys(analytics.stats.tracks).length} unique songs`,
            icon: <Headphones size={18} className="text-[var(--accent)]" aria-hidden="true" />,
          },
          {
            label: 'Active Streak',
            value: `${analytics.streakDays} ${analytics.streakDays === 1 ? 'Day' : 'Days'}`,
            sub: `${analytics.stats.milestonesUnlocked.length} milestones unlocked`,
            icon: <Flame size={18} className="text-[var(--accent)]" aria-hidden="true" />,
          },
          {
            label: 'Listening Archetype',
            value: analytics.vibeBadge,
            sub: `Peak hour: ${analytics.peakHourLabel}`,
            icon: <Sparkles size={18} className="text-[var(--accent)]" aria-hidden="true" />,
          },
        ].map((card, i) => (
          <motion.article
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="rounded-2xl nomus-surface border p-5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)]">{card.label}</span>
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center">
                {card.icon}
              </div>
            </div>
            <p className="font-display text-2xl font-bold text-[var(--text-primary)] font-mono-tabular truncate">
              {card.value}
            </p>
            <p className="text-xs text-[var(--text-secondary)] truncate">{card.sub}</p>
          </motion.article>
        ))}
      </section>

      {/* 7-Day Listening Activity Chart + Top Genres */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl nomus-surface border p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <BarChart3 size={17} className="text-[var(--accent)]" aria-hidden="true" />
                Last 7 Days Listening Time
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Minutes streamed inside AXIAR each day
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-[var(--accent)] font-semibold">
              {Math.round(analytics.last7Days.reduce((s, d) => s + d.minutes, 0) * 10) / 10} min / 7d
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2.5 items-end h-44 pt-4">
            {analytics.last7Days.map((day) => {
              const pct = Math.max(6, Math.round((day.minutes / maxDayMinutes) * 100));
              return (
                <div key={day.dateKey} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                    {day.minutes > 0 ? `${day.minutes}m` : '0m'}
                  </span>
                  <div className="w-full max-w-[38px] flex-1 flex items-end bg-[var(--bg-elevated)] rounded-lg p-1 overflow-hidden">
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${day.minutes > 0 ? pct : 4}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className={`w-full rounded-md ${
                        day.label === 'Today' ? 'bg-[var(--accent)]' : 'bg-[var(--accent)]/65'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      day.label === 'Today' ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl nomus-surface border p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Top Artists &amp; Genres
          </h3>

          {analytics.topArtists.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-8 text-center">
              Play a few tracks and your top artists &amp; genres will appear here live!
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.topArtists.slice(0, 5).map((artist, idx) => {
                const widthPct = Math.max(10, Math.round((artist.seconds / maxArtistSeconds) * 100));
                return (
                  <div key={artist.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        <span className="font-mono-tabular text-[var(--accent)] mr-2">0{idx + 1}</span>
                        {artist.name}
                      </span>
                      <span className="font-mono-tabular text-[var(--text-muted)] shrink-0 ml-2">
                        {formatDurationHuman(artist.seconds)} · {artist.plays} plays
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${widthPct}%` }}
                        transition={{ duration: 0.4 }}
                        className="h-full rounded-full bg-[var(--accent)]"
                      />
                    </div>
                  </div>
                );
              })}

              {analytics.topGenres.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
                  {analytics.topGenres.map((g) => (
                    <span
                      key={g.name}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                    >
                      <strong className="text-[var(--text-primary)]">{g.name}</strong> ·{' '}
                      {Math.round((g.seconds / maxGenreSeconds) * 100)}%
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Most Played Songs Leaderboard */}
      <section className="rounded-2xl nomus-surface border p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Trophy size={18} className="text-[var(--accent)]" aria-hidden="true" />
            Most Played Songs (Sabse Zyada Suna)
          </h3>
          {playableTopTracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayTrack(playableTopTracks[0], playableTopTracks)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play size={13} fill="currentColor" aria-hidden="true" />
              Play Top Mix
            </button>
          )}
        </div>

        {analytics.topTracks.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">No listening history yet</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Start playing any song in Discover, Search, or Spotify Sync — AXIAR tracks your stats in real time!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {analytics.topTracks.map((stat, idx) => {
              const playable = allTracks.find((t) => t.id === stat.trackId) || stat.trackSnapshot;
              return (
                <div
                  key={stat.trackId}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent)]/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="font-mono-tabular text-xs font-bold text-[var(--accent)] w-6 text-center shrink-0">
                      #{idx + 1}
                    </span>
                    <TrackCover
                      src={stat.coverUrl}
                      alt={stat.title}
                      className="w-11 h-11 rounded-lg shrink-0"
                      iconSize={16}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{stat.title}</p>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {stat.artist} · {stat.playCount} {stat.playCount === 1 ? 'play' : 'plays'} ·{' '}
                        {formatDurationHuman(stat.totalSeconds)}
                      </p>
                    </div>
                  </div>
                  {playable && (
                    <button
                      type="button"
                      onClick={() => onPlayTrack(playable, playableTopTracks)}
                      aria-label={`Play ${stat.title}`}
                      className="w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Play size={14} fill="currentColor" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
