import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  Music2,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SpotifySyncController } from '../hooks/useSpotifySync';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { TrackCover } from './TrackCover';

interface SpotifySyncPanelProps {
  spotify: SpotifySyncController;
  onPlayTrack: (track: Track, list: Track[]) => void;
}

export const SpotifySyncPanel: React.FC<SpotifySyncPanelProps> = ({ spotify, onPlayTrack }) => {
  const [quickUrl, setQuickUrl] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSuccess, setQuickSuccess] = useState<string | null>(null);
  const [clearingSpotify, setClearingSpotify] = useState(false);

  const handleClearSpotifyData = async () => {
    triggerHaptic('warning');
    setClearingSpotify(true);
    setQuickError(null);
    setQuickSuccess(null);
    try {
      await spotify.disconnectSpotify();
      setQuickSuccess('All Spotify data, playlists & login session removed cleanly. You can re-connect fresh anytime!');
    } finally {
      setClearingSpotify(false);
    }
  };

  const handleQuickImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    setQuickSuccess(null);
    const trimmed = quickUrl.trim();
    if (!trimmed) {
      setQuickError('Paste your Spotify profile, Spotify playlist, or YouTube Music playlist URL.');
      return;
    }
    try {
      const imported = await spotify.importFromLinkOrProfile(trimmed);
      const totalTracks = imported.reduce((acc, p) => acc + p.tracks.length, 0);
      setQuickSuccess(
        `Synced ${totalTracks} tracks across ${imported.length} playlist(s) directly into your AXIAR feed!`
      );
      setQuickUrl('');
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Could not import that link.');
    }
  };

  return (
    <section
      aria-label="Spotify and YouTube Music Account Sync"
      className="rounded-2xl nomus-surface border border-[var(--border-strong)] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <Sparkles size={13} aria-hidden="true" />
            <span>Spotify &amp; YouTube Music Auto-Sync</span>
          </div>
          <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Connect Your Spotify or YouTube Music Feed
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            Connect your Spotify account to automatically import all your Liked Songs, Top Tracks, Recently Played feed, and Playlists into AXIAR — or paste any Spotify profile / playlist / YouTube Music link below for instant zero-login sync!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {spotify.connected && spotify.profile ? (
            <>
              <button
                type="button"
                disabled={spotify.syncing}
                onClick={() => void spotify.syncSpotifyLibrary()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {spotify.syncing ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw size={14} aria-hidden="true" />
                )}
                Sync Spotify Now
              </button>
              <button
                type="button"
                onClick={() => void spotify.disconnectSpotify()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut size={13} aria-hidden="true" />
                Disconnect
              </button>
            </>
          ) : spotify.isDesktopApp ? (
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => void spotify.openDesktopSpotifyWindow()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <Music2 size={15} aria-hidden="true" />
              Login &amp; Auto-Sync Spotify
            </motion.button>
          ) : spotify.oauthConfigured ? (
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              disabled={spotify.connecting}
              onClick={() => void spotify.connectSpotify()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-lg disabled:opacity-60"
            >
              {spotify.connecting ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Music2 size={15} aria-hidden="true" />
              )}
              {spotify.connecting ? 'Connecting Spotify...' : 'Login & Connect Spotify'}
            </motion.button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="https://open.spotify.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold inline-flex items-center gap-2 shadow-lg transition-colors"
              >
                <ExternalLink size={14} aria-hidden="true" />
                Open Spotify to Copy Link
              </a>
              <button
                type="button"
                disabled={spotify.syncing}
                onClick={async () => {
                  setQuickError(null);
                  setQuickSuccess(null);
                  try {
                    const clip = (await navigator.clipboard?.readText?.())?.trim() || '';
                    if (!clip) {
                      setQuickError('Copy a Spotify or YouTube Music playlist/profile link first, then click Paste & Sync.');
                      return;
                    }
                    setQuickUrl(clip);
                    const imported = await spotify.importFromLinkOrProfile(clip);
                    const totalTracks = imported.reduce((acc, p) => acc + p.tracks.length, 0);
                    setQuickSuccess(
                      `Synced ${totalTracks} tracks across ${imported.length} playlist(s) directly into your AXIAR feed!`
                    );
                    setQuickUrl('');
                  } catch (err) {
                    setQuickError(
                      err instanceof Error
                        ? err.message
                        : 'Paste your Spotify or YouTube Music link in the box below.'
                    );
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Music2 size={14} className="text-emerald-400" aria-hidden="true" />
                Paste Link &amp; Auto-Sync
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Connected Spotify Profile Summary & Auto-Import Default Toggle */}
      {(spotify.connected || spotify.syncData) && (
        <div className="rounded-xl bg-[var(--bg-elevated)] border border-emerald-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <TrackCover
              src={spotify.profile?.avatarUrl || spotify.syncData?.playlists[0]?.coverUrl || ''}
              alt={spotify.profile?.displayName || 'Connected feed'}
              className="w-11 h-11 rounded-full shrink-0"
              iconSize={18}
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 truncate">
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                {spotify.profile?.displayName || 'Connected Music Feed'}
              </p>
              <p className="text-xs text-[var(--text-muted)] font-mono-tabular mt-0.5">
                {spotify.importedFeedTracks.length} tracks in AXIAR default feed ·{' '}
                {spotify.importedPlaylists.length} synced playlists
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={spotify.autoImportToFeed}
                onChange={(e) => spotify.setAutoImportToFeed(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
              />
              <span>Auto-show in Default AXIAR Feed</span>
            </label>

            {spotify.importedFeedTracks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('confirm');
                  onPlayTrack(spotify.importedFeedTracks[0], spotify.importedFeedTracks);
                }}
                className="axiar-press min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={12} fill="currentColor" aria-hidden="true" />
                Play Synced Feed
              </button>
            )}

            <button
              type="button"
              disabled={clearingSpotify}
              onClick={() => void handleClearSpotifyData()}
              className="axiar-press min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Trash2 size={13} aria-hidden="true" />
              {clearingSpotify ? 'Clearing...' : 'Remove Spotify Data'}
            </button>
          </div>
        </div>
      )}

      {/* Popup blocked fallback link */}
      {spotify.pendingAuthUrl && (
        <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-secondary)]">
            Waiting for Spotify authorization popup...
          </p>
          <a
            href={spotify.pendingAuthUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-[#1DB954] text-black text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <ExternalLink size={12} aria-hidden="true" />
            Open Spotify Login
          </a>
        </div>
      )}

      {spotify.error && (
        <p role="alert" className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5">
          {spotify.error}
        </p>
      )}

      {/* Instant Zero-Login Profile / Playlist Auto-Import Form */}
      <form onSubmit={handleQuickImport} className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
        <label htmlFor="axiar-quick-sync-url" className="block text-xs font-medium text-[var(--text-secondary)]">
          Instant Auto-Detect Sync (Paste Spotify Profile, Spotify Playlist, or YouTube Music Playlist URL)
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Link2
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id="axiar-quick-sync-url"
              type="text"
              inputMode="url"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="https://open.spotify.com/user/... or playlist link or music.youtube.com/playlist?list=..."
              className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <button
            type="submit"
            disabled={spotify.syncing}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {spotify.syncing ? (
              <>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                Importing Feed...
              </>
            ) : (
              'Auto-Import Songs'
            )}
          </button>
        </div>
        {quickError && (
          <p role="alert" className="text-xs text-rose-400">
            {quickError}
          </p>
        )}
        {quickSuccess && (
          <p role="status" className="text-xs text-emerald-400">
            {quickSuccess}
          </p>
        )}
      </form>
    </section>
  );
};
