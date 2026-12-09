import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Disc3,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type { NotificationsController } from '../hooks/useNotifications';
import type { AppNotification, AppView } from '../types/music';

interface NotificationCenterProps {
  open: boolean;
  onClose: () => void;
  controller: NotificationsController;
  onNavigate: (view: AppView) => void;
}

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function getCategoryIcon(category: AppNotification['category']) {
  switch (category) {
    case 'release':
      return <Disc3 size={15} className="text-[var(--accent)]" aria-hidden="true" />;
    case 'chat':
      return <MessageSquare size={15} className="text-sky-400" aria-hidden="true" />;
    case 'sync':
      return <RefreshCw size={15} className="text-emerald-400" aria-hidden="true" />;
    case 'milestone':
      return <Trophy size={15} className="text-amber-400" aria-hidden="true" />;
    default:
      return <Sparkles size={15} className="text-[var(--accent)]" aria-hidden="true" />;
  }
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  open,
  onClose,
  controller,
  onNavigate,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-label="AXIAR Notifications"
          initial={{ opacity: 0, y: -10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="fixed top-16 right-3 sm:right-6 z-50 w-[min(92vw,390px)] rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Notifications
              </h3>
              {controller.unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent)] text-[var(--accent-contrast)] font-mono-tabular text-[10px] font-bold">
                  {controller.unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {controller.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={controller.markAllRead}
                  aria-label="Mark all notifications as read"
                  className="px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck size={13} aria-hidden="true" />
                  Read all
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close notifications"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Native Desktop / Browser Push Toggle */}
          <div className="px-4 py-2.5 bg-[var(--bg-elevated)]/70 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing size={14} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className="text-xs text-[var(--text-secondary)] truncate">
                Desktop &amp; OS Pop-up Alerts
              </span>
            </div>
            <button
              type="button"
              onClick={() => void controller.toggleDesktopPush()}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                controller.desktopPushEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-[var(--accent)] text-[var(--accent-contrast)]'
              }`}
            >
              {controller.desktopPushEnabled ? 'Enabled' : 'Turn On'}
            </button>
          </div>

          {/* Notification Feed */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {controller.notifications.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Bell size={22} className="mx-auto text-[var(--text-muted)]" aria-hidden="true" />
                <p className="text-xs font-medium text-[var(--text-primary)]">All caught up</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  New Host song drops, private replies, and milestones will show up here.
                </p>
              </div>
            ) : (
              controller.notifications.map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                    item.read ? 'opacity-75' : 'bg-[var(--accent-soft)]/35'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
                    {getCategoryIcon(item.category)}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      controller.markAsRead(item.id);
                      if (item.actionView) {
                        onNavigate(item.actionView);
                        onClose();
                      }
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {item.title}
                      </p>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {formatRelativeTime(item.createdAtMs)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                      {item.message}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => controller.dismissNotification(item.id)}
                    aria-label="Dismiss notification"
                    className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 shrink-0 cursor-pointer"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>

          {controller.notifications.length > 0 && (
            <div className="px-4 py-2 border-t border-[var(--border-subtle)] flex justify-end">
              <button
                type="button"
                onClick={controller.clearAll}
                className="text-[11px] text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
