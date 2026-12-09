import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { History, PanelRightClose, Play, Trash2, X } from 'lucide-react';
import type { Track } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';

interface QueueDrawerProps {
  open: boolean;
  queue: Track[];
  queueIndex: number;
  recentlyPlayed?: Track[];
  onClose: () => void;
  onPlayFromQueue: (track: Track) => void;
  onPlayRecent?: (track: Track) => void;
  onRemoveAt: (index: number) => void;
  onClearQueue: () => void;
  variant?: 'docked' | 'overlay';
}

export const QueueDrawer: React.FC<QueueDrawerProps> = React.memo(({
  open,
  queue,
  queueIndex,
  recentlyPlayed = [],
  onClose,
  onPlayFromQueue,
  onPlayRecent,
  onRemoveAt,
  onClearQueue,
  variant = 'overlay',
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'recent'>('queue');

  const currentTrack = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;
  const upcomingEntries = queue
    .map((track, index) => ({ track, index }))
    .filter(({ index }) => index !== queueIndex);

  const panelBody = (
    <div className="h-full w-80 flex flex-col nomus-sidebar border-l border-[var(--border-subtle)] select-none">
      {/* Queue | Recently played Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border-subtle)] shrink-0">
        <div role="tablist" aria-label="Playback queue and history" className="flex items-center gap-4 h-full">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            onClick={() => {
              triggerHaptic('tap');
              setActiveTab('queue');
            }}
            className={`relative h-full text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'queue'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Queue
            {activeTab === 'queue' && (
              <motion.span
                layoutId={`axiar-queue-tab-${variant}`}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[var(--accent)]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'recent'}
            onClick={() => {
              triggerHaptic('tap');
              setActiveTab('recent');
            }}
            className={`relative h-full text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'recent'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Recently played
            {activeTab === 'recent' && (
              <motion.span
                layoutId={`axiar-queue-tab-${variant}`}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[var(--accent)]"
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            onClose();
          }}
          aria-label="Collapse queue panel"
          title="Collapse queue panel"
          className="axiar-press min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          {variant === 'docked' ? (
            <PanelRightClose size={16} aria-hidden="true" />
          ) : (
            <X size={16} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {activeTab === 'queue' ? (
          <>
            {/* Now Playing */}
            <section className="space-y-2">
              <p className="px-1 text-xs font-bold text-[var(--text-primary)]">Now playing</p>
              {currentTrack ? (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] transition-colors hover:border-[var(--border-strong)]">
                  <TrackCover
                    src={currentTrack.coverUrl}
                    alt={`${currentTrack.title} cover`}
                    className="w-11 h-11 rounded-md shrink-0"
                    iconSize={16}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--accent)] truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate">
                      {currentTrack.artist}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                    {formatTime(currentTrack.durationSec)}
                  </span>
                </div>
              ) : (
                <p className="px-1 text-xs text-[var(--text-muted)]">
                  Pick any song, album, or Spotify track to start listening.
                </p>
              )}
            </section>

            {/* Next Up */}
            <section className="space-y-2">
              <div className="px-1 flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Next up{' '}
                  <span className="font-mono-tabular font-normal text-[var(--text-muted)]">
                    ({upcomingEntries.length})
                  </span>
                </p>
                {upcomingEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      onClearQueue();
                    }}
                    className="axiar-press text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear queue
                  </button>
                )}
              </div>

              {upcomingEntries.length === 0 ? (
                <p className="px-1 py-4 text-xs text-[var(--text-muted)]">
                  Queue is empty. Play any recommended song or world album to fill it up.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {upcomingEntries.map(({ track, index }) => (
                    <div
                      key={`${track.id}-${index}`}
                      className="axiar-nav-item group flex items-center gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-surface-hover)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onPlayFromQueue(track);
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <TrackCover
                          src={track.coverUrl}
                          alt={`${track.title} cover`}
                          className="w-10 h-10 rounded-md shrink-0"
                          iconSize={15}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {track.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {track.artist}
                          </p>
                        </div>
                      </button>
                      <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                        {formatTime(track.durationSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onRemoveAt(index);
                        }}
                        aria-label={`Remove ${track.title} from queue`}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          /* Recently Played Tab */
          <section className="space-y-2">
            <p className="px-1 text-xs font-bold text-[var(--text-primary)]">Recently played</p>
            {recentlyPlayed.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <History size={22} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
                <p className="text-xs text-[var(--text-muted)]">
                  Songs you listen to will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {recentlyPlayed.map((track, idx) => {
                  const isCurrent = currentTrack?.id === track.id;
                  return (
                    <button
                      key={`rec-${track.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        if (onPlayRecent) onPlayRecent(track);
                        else onPlayFromQueue(track);
                      }}
                      className={`axiar-nav-item group w-full flex items-center gap-2.5 p-2 rounded-lg text-left cursor-pointer ${
                        isCurrent ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <TrackCover
                          src={track.coverUrl}
                          alt={`${track.title} cover`}
                          className="w-10 h-10 rounded-md"
                          iconSize={15}
                        />
                        <span className="absolute inset-0 rounded-md bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Play size={13} fill="#fff" className="text-white translate-x-[1px]" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-medium truncate ${
                            isCurrent ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {track.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">{track.artist}</p>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                        {formatTime(track.durationSec)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );

  // Desktop Smoothly Animated Expand / Collapse Docked Right Panel
  if (variant === 'docked') {
    return (
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            key="docked-queue-panel"
            aria-label="Queue and Recently Played"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 320, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="hidden xl:flex flex-col shrink-0 h-full overflow-hidden"
          >
            {panelBody}
          </motion.aside>
        )}
      </AnimatePresence>
    );
  }

  // Mobile / Tablet Slide-Over Drawer
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="queue-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-40 flex justify-end bg-black/50 xl:hidden"
          onClick={onClose}
        >
          <motion.div
            key="queue-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Queue and Recently Played"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="w-80 max-w-full h-full"
          >
            {panelBody}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
