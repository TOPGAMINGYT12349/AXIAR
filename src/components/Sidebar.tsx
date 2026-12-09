import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Compass,
  Disc3,
  Download,
  Globe,
  HelpCircle,
  Info,
  Library,
  LogIn,
  LogOut,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Search,
  Settings,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppView, LocalProfile, UserPlaylist } from '../types/music';
import { triggerHaptic } from '../utils/haptics';
import { NomusLogo } from './NomusLogo';

const SIDEBAR_COLLAPSED_KEY = 'axiar_sidebar_collapsed_v1';

interface SidebarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  localProfile?: LocalProfile | null;
  isHost: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  communityCount: number;
  likedCount: number;
  onlineCount?: number;
  playlists: UserPlaylist[];
  onSelectPlaylist: (playlistId: string) => void;
  isInstallable: boolean;
  isInstalled: boolean;
  onQuickInstall: () => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  activeView,
  onNavigate,
  user,
  localProfile = null,
  isHost,
  authLoading,
  onSignIn,
  onSignOut,
  communityCount,
  likedCount,
  onlineCount = 1,
  playlists,
  onSelectPlaylist,
  isInstallable,
  isInstalled,
  onQuickInstall,
}) => {
  const [pinnedCollapsed, setPinnedCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hoverExpanded, setHoverExpanded] = useState(false);

  const isExpanded = !pinnedCollapsed || hoverExpanded;

  const toggleCollapse = () => {
    triggerHaptic('tap');
    setPinnedCollapsed((prev) => {
      const next = !prev;
      if (next) setHoverExpanded(false);
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const navItems: { id: AppView; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'discover', label: 'Discover', icon: <Compass size={18} aria-hidden="true" /> },
    { id: 'search', label: 'Global Search', icon: <Search size={18} aria-hidden="true" /> },
    { id: 'albums', label: 'Albums & Artists', icon: <Disc3 size={18} aria-hidden="true" /> },
    {
      id: 'community',
      label: 'Releases',
      icon: <Globe size={18} aria-hidden="true" />,
      count: communityCount,
    },
    {
      id: 'library',
      label: 'Library & Sync',
      icon: <Library size={18} aria-hidden="true" />,
      count: likedCount,
    },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 size={18} aria-hidden="true" /> },
    {
      id: 'connect',
      label: 'Connect & Chat',
      icon: <MessageCircle size={18} aria-hidden="true" />,
      count: onlineCount,
    },
    ...(isHost
      ? [
          {
            id: 'host-pulse' as AppView,
            label: 'Host Live Pulse',
            icon: <Activity size={18} aria-hidden="true" />,
            count: onlineCount,
          },
          { id: 'upload' as AppView, label: 'Upload Song', icon: <Upload size={18} aria-hidden="true" /> },
        ]
      : []),
    { id: 'help', label: 'Help & Guide', icon: <HelpCircle size={18} aria-hidden="true" /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={18} aria-hidden="true" /> },
    { id: 'install', label: 'Install App', icon: <Download size={18} aria-hidden="true" /> },
    { id: 'about', label: 'About', icon: <Info size={18} aria-hidden="true" /> },
  ];

  return (
    <aside
      onMouseEnter={() => {
        if (pinnedCollapsed) setHoverExpanded(true);
      }}
      onMouseLeave={() => {
        if (pinnedCollapsed) setHoverExpanded(false);
      }}
      style={{
        width: isExpanded ? 244 : 74,
        transition: 'width 240ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className="hidden lg:flex flex-col shrink-0 nomus-sidebar border-r h-full select-none overflow-hidden will-change-[width]"
    >
      {/* Brand Wordmark + Smooth Expand / Collapse Toggle (stacks cleanly when collapsed so icons never overlap) */}
      <div
        className={`border-b border-[var(--border-subtle)] shrink-0 transition-all duration-200 ${
          isExpanded
            ? 'h-16 px-3.5 flex items-center justify-between gap-2'
            : 'py-2.5 px-2 flex flex-col items-center justify-center gap-2'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            onNavigate('discover');
          }}
          className="axiar-press flex items-center justify-center gap-2.5 text-left cursor-pointer whitespace-nowrap min-w-0"
          title="AXIAR Home"
        >
          <NomusLogo variant="icon" size="sm" />
          {isExpanded && (
            <span className="font-display nomus-dot-type text-lg font-semibold tracking-[0.22em] text-[var(--text-primary)]">
              AXIAR
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={toggleCollapse}
          aria-label={pinnedCollapsed ? 'Pin sidebar expanded' : 'Collapse sidebar to icon rail'}
          title={pinnedCollapsed ? 'Pin expanded' : 'Collapse sidebar (hover to peek)'}
          className="axiar-press w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
        >
          {pinnedCollapsed ? (
            <PanelLeftOpen size={15} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Primary Navigation with Smooth Animated Active Pill & Hover Slide */}
      <nav aria-label="Main navigation" className="px-2.5 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onNavigate(item.id);
              }}
              aria-current={active ? 'page' : undefined}
              title={!isExpanded ? item.label : undefined}
              className={`axiar-nav-item relative w-full flex items-center ${
                isExpanded ? 'justify-between px-3' : 'justify-center px-0'
              } gap-3 py-2 rounded-lg text-sm font-medium cursor-pointer whitespace-nowrap ${
                active
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="axiar-sidebar-active"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                />
              )}
              <span className="relative z-10 flex items-center gap-3 min-w-0">
                <span className="shrink-0">{item.icon}</span>
                {isExpanded && <span className="truncate">{item.label}</span>}
              </span>
              {isExpanded && typeof item.count === 'number' && item.count > 0 && (
                <span className="relative z-10 font-mono-tabular text-xs text-[var(--text-muted)]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Playlists Section (Smoothly fades when collapsed) */}
      {isExpanded && (
        <>
          <div className="px-4 pt-3.5 pb-2 flex items-center justify-between border-t border-[var(--border-subtle)] shrink-0">
            <span className="text-xs font-medium text-[var(--text-muted)]">Playlists</span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onNavigate('library');
              }}
              aria-label="Manage playlists"
              className="axiar-press text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <PlusCircle size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-0.5">
            {playlists.length === 0 ? (
              <p className="px-2 py-2 text-xs text-[var(--text-muted)] leading-relaxed">
                {user || localProfile
                  ? 'Create a playlist in Library to organize tracks.'
                  : 'Sign in to save personal playlists.'}
              </p>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    onSelectPlaylist(pl.id);
                  }}
                  className="axiar-nav-item w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] text-left cursor-pointer"
                >
                  <span className="truncate">{pl.name}</span>
                  <span className="font-mono-tabular text-[var(--text-muted)] shrink-0">
                    {Array.isArray(pl.trackIds) ? pl.trackIds.length : 0}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
      {!isExpanded && <div className="flex-1" />}

      {/* Bottom Install & Account Zone */}
      <div className="p-2.5 border-t border-[var(--border-subtle)] space-y-2 shrink-0">
        {!isInstalled && isInstallable && isExpanded && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('confirm');
              onQuickInstall();
            }}
            className="axiar-press w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download size={14} className="text-[var(--accent)]" aria-hidden="true" />
            Install AXIAR
          </button>
        )}

        {authLoading ? (
          <div className="h-10 rounded-lg bg-[var(--bg-elevated)] animate-pulse" />
        ) : user || localProfile ? (
          <div
            className={`flex items-center ${
              isExpanded ? 'justify-between px-2.5' : 'justify-center px-1'
            } gap-2 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]`}
          >
            {isExpanded && (
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {user?.displayName || localProfile?.displayName || 'AXIAR Listener'}
                </p>
                <p
                  className={`text-[11px] truncate ${
                    isHost ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {isHost ? 'Host · Upload Enabled' : user ? 'Google Listener' : 'Local Profile'}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onSignOut();
              }}
              aria-label="Sign out"
              title="Sign out"
              className="axiar-press min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              onSignIn();
            }}
            title="Sign in"
            className="axiar-press w-full flex items-center justify-center gap-2 px-2.5 py-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn size={14} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
            {isExpanded && <span>Sign in</span>}
          </button>
        )}
      </div>
    </aside>
  );
});
