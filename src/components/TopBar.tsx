import React, { useState } from 'react';
import { Bell, HelpCircle, LogIn, Radio, Search, Settings, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppView, LocalProfile } from '../types/music';
import { NomusLogo } from './NomusLogo';

interface TopBarProps {
  activeView: AppView;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNavigate: (view: AppView) => void;
  user: User | null;
  localProfile?: LocalProfile | null;
  isHost: boolean;
  onOpenLogin: () => void;
  unreadNotifications?: number;
  notificationsOpen?: boolean;
  onToggleNotifications?: () => void;
  onlineCount?: number;
  onOpenListenAlong?: () => void;
}

const VIEW_TITLES: Record<AppView, string> = {
  discover: 'Discover',
  search: 'Global Search',
  albums: 'Albums & Artists',
  community: 'Host Releases',
  library: 'Library & Sync',
  analytics: 'Listening Analytics',
  connect: 'Connect & Live Chat',
  'host-pulse': 'Host Live Pulse',
  upload: 'Host Upload Studio',
  install: 'Install AXIAR',
  help: 'Help & Video Guide',
  settings: 'Settings',
  about: 'About AXIAR v7.0',
};

export const TopBar: React.FC<TopBarProps> = React.memo(({
  activeView,
  searchQuery,
  onSearchChange,
  onNavigate,
  user,
  localProfile = null,
  isHost,
  onOpenLogin,
  unreadNotifications = 0,
  notificationsOpen = false,
  onToggleNotifications,
  onlineCount = 1,
  onOpenListenAlong,
}) => {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleSearchInput = (value: string) => {
    onSearchChange(value);
    if (value.trim().length > 0 && activeView !== 'search') {
      onNavigate('search');
    }
  };

  return (
    <header className="relative lg:sticky top-0 z-20 nomus-header border-b shrink-0">
      <div className="h-14 lg:h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Brand (mobile) or Active Section Heading (desktop) */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="axiar-titlebar-nodrag lg:hidden flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <NomusLogo variant="icon" size="sm" />
            <span className="font-display nomus-dot-type text-base font-semibold tracking-[0.22em] text-[var(--text-primary)]">
              AXIAR
            </span>
          </button>
          <h1 className="hidden lg:block font-display text-lg font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            {VIEW_TITLES[activeView]}
          </h1>
        </div>

        {/* Zone 2: Live Global Song Search (Desktop & Tablet) */}
        <div className="axiar-titlebar-nodrag hidden sm:block flex-1 max-w-md min-w-0">
          <label htmlFor="nomus-catalog-search" className="sr-only">
            Search any song, artist, album, or Spotify track
          </label>
          <div className="relative flex items-center">
            <Search
              size={15}
              className="absolute left-3.5 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="nomus-catalog-search"
              type="search"
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length > 0) onNavigate('search');
              }}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Search any song in the world, artist, or album..."
              className="w-full h-10 pl-9 pr-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="absolute right-2 min-w-[28px] min-h-[28px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Zone 3: Notification Bell + Host Upload CTA or Sign-In / Settings */}
        <div className="axiar-titlebar-nodrag flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            aria-label={mobileSearchOpen ? 'Close search bar' : 'Open search bar'}
            aria-expanded={mobileSearchOpen}
            className={`sm:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              mobileSearchOpen || searchQuery
                ? 'bg-[var(--bg-elevated)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            {mobileSearchOpen ? <X size={17} aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
          </button>

          {onOpenListenAlong && (
            <button
              type="button"
              onClick={onOpenListenAlong}
              title="See active AXIAR listeners & Listen Along live"
              aria-label={`${Math.max(1, onlineCount)} active AXIAR listeners — click to Listen Along`}
              className="axiar-press hidden md:inline-flex min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <Radio size={13} aria-hidden="true" />
              <span className="font-mono-tabular">{Math.max(1, onlineCount)} Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('help')}
            aria-label="Open Help and Video Guide"
            title="Help & Interactive Video Guide"
            className={`axiar-press min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeView === 'help'
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                : 'nomus-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <HelpCircle size={16} aria-hidden="true" />
          </button>

          {onToggleNotifications && (
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={`Open notifications (${unreadNotifications} unread)`}
              aria-expanded={notificationsOpen}
              className={`relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                notificationsOpen
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'nomus-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bell size={16} aria-hidden="true" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] font-mono-tabular text-[10px] font-bold flex items-center justify-center shadow">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          )}

          {isHost ? (
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Upload Song</span>
              <span className="sm:hidden">Upload</span>
            </button>
          ) : !user && !localProfile ? (
            <button
              type="button"
              onClick={onOpenLogin}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn size={15} aria-hidden="true" />
              <span>Sign in</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[44px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg nomus-surface hover:bg-[var(--bg-surface-hover)] border text-[var(--text-primary)] text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings size={15} className="text-[var(--accent)]" aria-hidden="true" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Mobile Search Tray */}
      {mobileSearchOpen && (
        <div className="sm:hidden px-4 pb-3">
          <label htmlFor="nomus-mobile-search" className="sr-only">
            Search songs, artists, albums, or genres
          </label>
          <div className="relative flex items-center">
            <Search
              size={15}
              className="absolute left-3.5 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="nomus-mobile-search"
              type="search"
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Search tracks, artists, or albums..."
              className="w-full h-11 pl-9 pr-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear mobile search"
                className="absolute right-2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
});
