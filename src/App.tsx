import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { WifiOff } from 'lucide-react';
import {
  auth,
  cancelDesktopSignIn,
  formatFirestoreFriendlyError,
  HOST_EMAIL,
  isQuotaExceededError,
  signInWithGoogle,
  signInWithGoogleInAppPopup,
  signOutUser,
} from './firebase';
import { SEED_TRACKS } from './data/seedTracks';
import { AxiarEmblem } from './components/NomusLogo';
import { useAudioEngine, type AxiarDesktopUpdateState } from './hooks/useAudioEngine';
import { useDesktopWidgetPiP } from './hooks/useDesktopWidgetPiP';
import { useDiscordPresence } from './hooks/useDiscordPresence';
import { useListeningAnalytics } from './hooks/useListeningAnalytics';
import { useLyrics } from './hooks/useLyrics';
import { useNotifications } from './hooks/useNotifications';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useRealtimeHub } from './hooks/useRealtimeHub';
import { useSpotifySync } from './hooks/useSpotifySync';
import {
  addTrackToPlaylistCloud,
  createUserPlaylistCloud,
  deleteCloudTrack,
  deleteHostPublicPlaylist,
  deleteUserPlaylistCloud,
  downloadTrackForOffline,
  fetchHostPublicPlaylists,
  fetchHostServerTracks,
  importExternalPlaylistFromServer,
  publishHostPublicPlaylist,
  removeTrackFromPlaylistCloud,
  renameUserPlaylistCloud,
  subscribePublicTracks,
  subscribeUserLikes,
  subscribeUserPlaylists,
  toggleUserLikeCloud,
} from './services/trackService';
import type {
  AppView,
  FpsTarget,
  Genre,
  ImportedExternalPlaylist,
  LocalProfile,
  QualityTier,
  ThemeId,
  Track,
  UserPlaylist,
  WidgetMode,
} from './types/music';
import { extractImportUrlFromSearch } from './utils/externalPlaylist';
import {
  loadBeatFxEnabled,
  loadHapticsEnabled,
  saveBeatFxEnabled,
  saveHapticsEnabled,
} from './utils/haptics';
import { deleteOfflineTrack, listOfflineTracks, type OfflineTrackEntry } from './utils/offlineStorage';
import { filterTracks, isHostAccount } from './utils/playerState';
import { getQualityProfile, loadQualityTier, saveQualityTier } from './utils/qualityConfig';
import {
  DEFAULT_THEME,
  getThemeMeta,
  isCinemaTheme,
  isDarkTheme,
  isDcTheme,
  isMarvelTheme,
  isStrangerTheme,
  normalizeThemeId,
} from './utils/themeConfig';
import {
  applyThemeCustomizationToDom,
  loadThemeCustomization,
  saveThemeCustomization,
  type ThemeCustomization,
} from './utils/themeCustomization';
import {
  sanitizeExternalPlaylists,
  sanitizeTrackArray,
  sanitizeUserPlaylists,
} from './utils/stateSanitizer';
import {
  formatLanguageNames,
  hasCompletedLanguageOnboarding,
  loadPreferredLanguages,
  markLanguageOnboardingDone,
  normalizeLanguageList,
  savePreferredLanguages,
  type MusicLanguageId,
} from './utils/languageConfig';
import { getActivePresetLabel } from './utils/audioDsp';
import {
  addGuestListenSeconds,
  formatGuestRemaining,
  getGuestListenState,
  loadPlaybackResumeState,
  savePlaybackResumeState,
} from './utils/guestListeningGate';
import {
  buildAndroidAutoCatalogPayload,
  loadCarWakeLockPref,
  saveCarWakeLockPref,
  syncAndroidAutoCatalog,
  type AndroidCommandEventDetail,
} from './utils/androidBridge';
import { resolveApiUrl } from './utils/apiBase';
import { TrackMenuProvider, type SleepTimerOption } from './context/TrackMenuContext';
import { DesktopAuthHandoff, isDesktopAuthHandoffUrl } from './components/DesktopAuthHandoff';
import { DesktopWidgetSurface, FloatingDesktopWidget } from './components/DesktopWidget';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LanguageOnboardingModal } from './components/LanguageOnboardingModal';
import { LibraryView, type LibraryTabId } from './components/LibraryView';
import { LoginModal } from './components/LoginModal';
import { NotificationCenter } from './components/NotificationCenter';
import { PlayerDock } from './components/PlayerDock';
import { QueueDrawer } from './components/QueueDrawer';
import { SearchView } from './components/SearchView';
import { Sidebar } from './components/Sidebar';
import { SplashScreen } from './components/SplashScreen';
import {
  StandaloneWidgetApp,
  WIDGET_SYNC_CHANNEL,
  type WidgetBroadcastCommand,
  type WidgetBroadcastSnapshot,
} from './components/StandaloneWidgetApp';
import { ThemeEffectsBackdrop } from './components/ThemeEffectsBackdrop';
import { TopBar } from './components/TopBar';
import { TrackContextMenu } from './components/TrackContextMenu';

// Code-split secondary views & heavy modals so initial startup and playback stay ultra-fast
const AboutView = lazy(() => import('./components/AboutView').then((m) => ({ default: m.AboutView })));
const AlbumsView = lazy(() => import('./components/AlbumsView').then((m) => ({ default: m.AlbumsView })));
const AnalyticsView = lazy(() =>
  import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const ConnectView = lazy(() => import('./components/ConnectView').then((m) => ({ default: m.ConnectView })));
const HelpView = lazy(() => import('./components/HelpView').then((m) => ({ default: m.HelpView })));
const HostMonitorView = lazy(() =>
  import('./components/HostMonitorView').then((m) => ({ default: m.HostMonitorView }))
);
const InstallView = lazy(() => import('./components/InstallView').then((m) => ({ default: m.InstallView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const UploadView = lazy(() => import('./components/UploadView').then((m) => ({ default: m.UploadView })));
const LyricsModal = lazy(() => import('./components/LyricsModal').then((m) => ({ default: m.LyricsModal })));
const NowPlayingSheet = lazy(() =>
  import('./components/NowPlayingSheet').then((m) => ({ default: m.NowPlayingSheet }))
);
const SoundEnhancerModal = lazy(() =>
  import('./components/SoundEnhancerModal').then((m) => ({ default: m.SoundEnhancerModal }))
);
const CarModeOverlay = lazy(() =>
  import('./components/CarModeOverlay').then((m) => ({ default: m.CarModeOverlay }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="space-y-4 py-4 animate-pulse" aria-hidden="true">
    <div className="h-8 w-56 rounded-lg bg-[var(--bg-elevated)]" />
    <div className="h-36 w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <div className="h-24 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
      <div className="h-24 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
      <div className="h-24 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
    </div>
  </div>
);

const EXTERNAL_PLAYLISTS_STORAGE_KEY = 'axiar_external_playlists';
const LOCAL_PROFILE_STORAGE_KEY = 'axiar_local_profile_v1';

function readLocalProfile(): LocalProfile | null {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    if (typeof parsed?.id === 'string' && typeof parsed?.displayName === 'string' && parsed.displayName.trim()) {
      return {
        id: parsed.id,
        displayName: parsed.displayName.trim(),
        createdAtMs: typeof parsed.createdAtMs === 'number' ? parsed.createdAtMs : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function localPlaylistsKey(uid: string): string {
  return `axiar_local_playlists_${uid}`;
}

function readLocalPlaylists(uid: string): UserPlaylist[] {
  try {
    const raw = localStorage.getItem(localPlaylistsKey(uid));
    if (!raw) return [];
    return sanitizeUserPlaylists(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalPlaylists(uid: string, list: UserPlaylist[]): void {
  try {
    localStorage.setItem(localPlaylistsKey(uid), JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalLikes(): Set<string> {
  try {
    const raw = localStorage.getItem('nomus_local_likes');
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set<string>(parsed.filter((x): x is string => typeof x === 'string'))
      : new Set<string>();
  } catch {
    return new Set<string>();
  }
}

function readExternalPlaylists(): ImportedExternalPlaylist[] {
  try {
    const raw = localStorage.getItem(EXTERNAL_PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeExternalPlaylists(JSON.parse(raw));
  } catch {
    return [];
  }
}

function isStandaloneWidgetUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('widget') === '1';
}

function shouldSkipSplash(): boolean {
  if (typeof window === 'undefined') return true;
  const params = new URLSearchParams(window.location.search);
  return (
    params.get('autostart') === '1' ||
    params.get('widget') === '1' ||
    params.get('install') === 'pc' ||
    Boolean(params.get('view')) ||
    Boolean(params.get('importUrl'))
  );
}

function getInitialViewFromUrl(): AppView {
  if (typeof window === 'undefined') return 'discover';
  const params = new URLSearchParams(window.location.search);
  if (params.get('install') === 'pc') return 'install';
  const viewParam = params.get('view');
  if (viewParam === 'search' || viewParam === 'library' || viewParam === 'settings') {
    return viewParam;
  }
  return 'discover';
}

function shouldAutoOpenCarMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('view') === 'carmode';
}

function getGreetingByHour(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getUserFirstName(user: User): string {
  const display = user.displayName?.trim();
  if (display) return display.split(/\s+/)[0];
  const emailName = user.email?.split('@')[0]?.trim();
  return emailName || 'Listener';
}

function NomusApp() {
  const [showSplash, setShowSplash] = useState<boolean>(() => !shouldSkipSplash());
  const [user, setUser] = useState<User | null>(null);
  const [localProfile, setLocalProfile] = useState<LocalProfile | null>(() => readLocalProfile());
  const [authLoading, setAuthLoading] = useState(true);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [desktopAuthUrl, setDesktopAuthUrl] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>(() => getInitialViewFromUrl());
  const [libraryPreferredTab, setLibraryPreferredTab] = useState<LibraryTabId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<Genre | 'All'>('All');
  const [cloudTracks, setCloudTracks] = useState<Track[]>([]);
  const [serverTracks, setServerTracks] = useState<Track[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [cloudLoading, setCloudLoading] = useState(true);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => readLocalLikes());
  const [playlists, setPlaylists] = useState<UserPlaylist[]>([]);
  const [hostPlaylists, setHostPlaylists] = useState<ImportedExternalPlaylist[]>([]);
  const [externalPlaylists, setExternalPlaylists] = useState<ImportedExternalPlaylist[]>(() =>
    readExternalPlaylists()
  );
  const [offlineEntries, setOfflineEntries] = useState<OfflineTrackEntry[]>([]);
  const [downloadingTrackIds, setDownloadingTrackIds] = useState<Set<string>>(() => new Set());
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      return normalizeThemeId(localStorage.getItem('nomus_theme'));
    } catch {
      return DEFAULT_THEME;
    }
  });

  const [fpsTarget, setFpsTarget] = useState<FpsTarget>(() => {
    try {
      const saved = localStorage.getItem('nomus_fps_target');
      return saved === '120' ? 120 : 60;
    } catch {
      return 60;
    }
  });

  const [themeCustomization, setThemeCustomization] = useState<ThemeCustomization>(() =>
    loadThemeCustomization()
  );
  const [qualityTier, setQualityTier] = useState<QualityTier>(() => loadQualityTier());
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() => loadHapticsEnabled());
  const [beatFxEnabled, setBeatFxEnabled] = useState<boolean>(() => loadBeatFxEnabled());
  const [preferredLanguages, setPreferredLanguages] = useState<MusicLanguageId[]>(() =>
    loadPreferredLanguages()
  );
  const [languageModalOpen, setLanguageModalOpen] = useState(false);

  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1440 : false
  );
  const [recentlyPlayed, setRecentlyPlayed] = useState<Track[]>(() => {
    try {
      const raw = localStorage.getItem('axiar_recently_played_v1');
      if (!raw) return [];
      return sanitizeTrackArray(JSON.parse(raw)).slice(0, 40);
    } catch {
      return [];
    }
  });
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsFullScreen, setLyricsFullScreen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [soundEnhancerOpen, setSoundEnhancerOpen] = useState(false);
  const [carModeOpen, setCarModeOpen] = useState<boolean>(() => shouldAutoOpenCarMode());
  const [carWakeLockEnabled, setCarWakeLockEnabled] = useState<boolean>(() => loadCarWakeLockPref());
  const [focusAlbum, setFocusAlbum] = useState<{ title: string; artist?: string } | null>(null);

  const [widgetOpen, setWidgetOpen] = useState(false);
  const [widgetMode, setWidgetMode] = useState<WidgetMode>('compact');
  const [widgetTransparent, setWidgetTransparent] = useState(true);
  const [widgetAlwaysOnTop, setWidgetAlwaysOnTop] = useState(true);

  const [notice, setNotice] = useState<string | null>(null);
  const [loginGateMessage, setLoginGateMessage] = useState<string | null>(null);
  const [guestGateState, setGuestGateState] = useState(() => getGuestListenState(false));
  const [desktopNotifsEnabled, setDesktopNotifsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('axiar_desktop_notifs_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [excludedTasteIds, setExcludedTasteIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('axiar_excluded_taste_v1');
      return raw ? new Set<string>(JSON.parse(raw) as string[]) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });
  const [sleepTimerEndsAtMs, setSleepTimerEndsAtMs] = useState<number | null>(null);
  const [sleepAtEndOfTrack, setSleepAtEndOfTrack] = useState(false);
  const [sleepNowMs, setSleepNowMs] = useState(() => Date.now());
  const [desktopUpdate, setDesktopUpdate] = useState<AxiarDesktopUpdateState | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const importedFromUrlRef = useRef(false);
  const greetedUidRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<{ trackId: string; seekSec: number; autoPause?: boolean } | null>(null);
  const resumedOnceRef = useRef(false);
  const lastNotifiedTrackIdRef = useRef<string | null>(null);
  const prevSleepTrackIdRef = useRef<string | null>(null);

  // Persist external Spotify / YouTube Music playlists locally
  useEffect(() => {
    try {
      localStorage.setItem(EXTERNAL_PLAYLISTS_STORAGE_KEY, JSON.stringify(externalPlaylists));
    } catch {
      // Ignore storage quota issues
    }
  }, [externalPlaylists]);

  // Apply selected theme cleanly across entire document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (isDarkTheme(theme)) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('nomus_theme', theme);
    } catch {
      // Ignore storage quota issues
    }
    window.axiarDesktop?.sendThemeChange?.(theme);
  }, [theme]);

  // Apply Visual Customization Studio overrides (font pack, accent glow, Logo FX, character art, glass frost)
  useEffect(() => {
    applyThemeCustomizationToDom(themeCustomization);
    saveThemeCustomization(themeCustomization);
  }, [themeCustomization, theme]);

  // Apply selected performance/quality tier attribute for CSS blur/animation scaling
  useEffect(() => {
    document.documentElement.setAttribute('data-quality', qualityTier);
    saveQualityTier(qualityTier);
  }, [qualityTier]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeView]);

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();

  const isHost = isHostAccount(user?.email, user?.emailVerified, HOST_EMAIL);

  // Prompt first-time listeners once after splash screen to choose preferred music languages
  useEffect(() => {
    if (showSplash) return;
    if (!hasCompletedLanguageOnboarding()) {
      const timer = window.setTimeout(() => {
        setLanguageModalOpen(true);
      }, 320);
      return () => window.clearTimeout(timer);
    }
  }, [showSplash]);

  // Strictly guard Host-only screens so only the verified host account can ever access them
  useEffect(() => {
    if ((activeView === 'upload' || activeView === 'host-pulse') && !isHost) {
      setActiveView('discover');
    }
  }, [activeView, isHost]);

  const offlineTrackIds = useMemo(
    () => new Set(offlineEntries.map((entry) => entry.id)),
    [offlineEntries]
  );

  const notifications = useNotifications();
  const spotify = useSpotifySync({
    onSynced: ({ trackCount, playlistCount, sourceLabel }) => {
      const msg = `Synced ${trackCount} songs across ${playlistCount} playlist(s) from ${sourceLabel}!`;
      notifications.pushNotification({
        title: `${sourceLabel} Feed Synced`,
        message: msg,
        category: 'sync',
        actionView: 'library',
      });
      setNotice(msg);
      window.setTimeout(() => {
        setNotice((prev) => (prev === msg ? null : prev));
      }, 3600);
    },
  });
  const realtime = useRealtimeHub(user, isHost);

  const publishedTracks = useMemo(() => {
    const merged = new Map<string, Track>();
    for (const t of serverTracks) merged.set(t.id, t);
    for (const t of cloudTracks) merged.set(t.id, t);
    return Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [serverTracks, cloudTracks]);

  const allTracks = useMemo(() => {
    const merged = new Map<string, Track>();
    for (const t of publishedTracks) merged.set(t.id, t);
    if (spotify.autoImportToFeed) {
      for (const t of spotify.importedFeedTracks) {
        if (!merged.has(t.id)) merged.set(t.id, t);
      }
    }
    for (const t of localTracks) merged.set(t.id, t);
    for (const t of SEED_TRACKS) {
      if (!merged.has(t.id)) merged.set(t.id, t);
    }
    for (const entry of offlineEntries) {
      if (!merged.has(entry.id)) merged.set(entry.id, entry.track);
    }
    return Array.from(merged.values());
  }, [publishedTracks, spotify.autoImportToFeed, spotify.importedFeedTracks, localTracks, offlineEntries]);

  const filteredTracks = useMemo(
    () => filterTracks(allTracks, searchQuery, selectedGenre),
    [allTracks, searchQuery, selectedGenre]
  );

  const featuredTrack = publishedTracks[0] ?? spotify.importedFeedTracks[0] ?? null;

  const engine = useAudioEngine(SEED_TRACKS, qualityTier, lyricsOpen || nowPlayingOpen);
  const engineRef = useRef(engine);
  engineRef.current = engine;

  // Persist Recently Played history for the Spotify-style Queue / Recently Played right panel
  useEffect(() => {
    const active = engine.currentTrack;
    if (!active) return;
    setRecentlyPlayed((prev) => {
      const next = [active, ...prev.filter((t) => t.id !== active.id)].slice(0, 40);
      try {
        localStorage.setItem('axiar_recently_played_v1', JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  }, [engine.currentTrack?.id]);

  const lyrics = useLyrics(engine.currentTrack, engine.currentTime);
  const analytics = useListeningAnalytics({
    userId: user?.uid ?? localProfile?.id ?? null,
    currentTrack: engine.currentTrack,
    isPlaying: engine.isPlaying,
    onMilestone: (minutes: number) => {
      notifications.pushNotification({
        title: `Listening Milestone: ${minutes} Minutes!`,
        message: `You've streamed ${minutes} minutes of music on AXIAR v7.0. Check your Analytics pulse!`,
        category: 'milestone',
        actionView: 'analytics',
      });
    },
  });
  const discord = useDiscordPresence({
    currentTrack: engine.currentTrack,
    isPlaying: engine.isPlaying,
    currentTime: engine.currentTime,
    duration: engine.duration,
    fpsTarget,
  });
  const pip = useDesktopWidgetPiP(theme, widgetMode);

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const handleOpenAlbum = useCallback((albumTitle: string, artist?: string) => {
    setFocusAlbum({ title: albumTitle, artist });
    setNowPlayingOpen(false);
    setActiveView('albums');
  }, []);

  const activeSoundLabel = getActivePresetLabel(engine.soundSettings);

  const sendDesktopNotification = useCallback(
    (title: string, body: string, opts?: { silent?: boolean }) => {
      if (!desktopNotifsEnabled || typeof window === 'undefined') return;
      if (window.axiarDesktop?.showDesktopNotification) {
        void window.axiarDesktop.showDesktopNotification({
          title,
          body,
          silent: opts?.silent ?? false,
        });
        return;
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, {
            body,
            icon: '/icon.svg',
            silent: opts?.silent ?? false,
          });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    },
    [desktopNotifsEnabled]
  );

  const handleToggleDesktopNotifs = useCallback(
    (next: boolean) => {
      setDesktopNotifsEnabled(next);
      try {
        localStorage.setItem('axiar_desktop_notifs_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (next && typeof window !== 'undefined' && !window.axiarDesktop?.isElectron && 'Notification' in window) {
        if (Notification.permission === 'default') {
          void Notification.requestPermission().catch(() => {});
        }
      }
      showToast(next ? 'Windows desktop notifications enabled' : 'Desktop notifications muted');
    },
    [showToast]
  );

  const handleTestDesktopNotif = useCallback(() => {
    if (typeof window !== 'undefined' && window.axiarDesktop?.showDesktopNotification) {
      void window.axiarDesktop.showDesktopNotification({
        title: 'AXIAR Desktop Notifications Active',
        body: engineRef.current.currentTrack
          ? `Now Playing: ${engineRef.current.currentTrack.title} — ${engineRef.current.currentTrack.artist}`
          : 'You will receive Windows notifications for song changes, Host drops & cloud updates.',
        silent: false,
      });
      showToast('Sent native Windows notification!');
      return;
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification('AXIAR Notifications Active', {
          body: 'You are all set to receive AXIAR desktop alerts!',
          icon: '/icon.svg',
        });
        showToast('Sent desktop notification!');
      } else {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            new Notification('AXIAR Notifications Active', {
              body: 'Desktop notifications are now enabled.',
              icon: '/icon.svg',
            });
            showToast('Notifications enabled & test alert sent!');
          } else {
            showToast('Allow notifications in your browser or Windows Settings to receive desktop popups.');
          }
        });
      }
    }
  }, [showToast]);

  // Forward real-time WebSocket notifications (Host drops, private replies, lounge alerts) to Notification Center + Windows OS
  useEffect(() => {
    return realtime.subscribe((event) => {
      if (event.type === 'notification:new') {
        notifications.pushNotification({
          title: event.notification.title,
          message: event.notification.message,
          category: event.notification.category,
          actionView: event.notification.actionView,
        });
        sendDesktopNotification(event.notification.title, event.notification.message);
      }
    });
  }, [realtime, notifications, sendDesktopNotification]);

  // Report live listener presence (with live playback position for synced Listen Along!)
  const emitLivePresence = useCallback(() => {
    const platform: 'windows-exe' | 'web-desktop' | 'mobile' =
      typeof window !== 'undefined' && window.axiarDesktop?.isElectron
        ? 'windows-exe'
        : typeof window !== 'undefined' && window.innerWidth < 768
        ? 'mobile'
        : 'web-desktop';

    const displayName = user
      ? user.displayName || user.email?.split('@')[0] || 'Google Listener'
      : localProfile?.displayName || 'Guest Listener';
    const accountType: 'google' | 'local' | 'guest' = user
      ? 'google'
      : localProfile
      ? 'local'
      : 'guest';

    const eng = engineRef.current;
    realtime.sendPresence({
      displayName,
      accountType,
      platform,
      theme,
      qualityTier,
      languages: preferredLanguages,
      isPlaying: eng.isPlaying,
      currentTrack: eng.currentTrack
        ? {
            id: eng.currentTrack.id,
            title: eng.currentTrack.title,
            artist: eng.currentTrack.artist,
            album: eng.currentTrack.album,
            coverUrl: eng.currentTrack.coverUrl,
            durationSec: Math.round(eng.duration || eng.currentTrack.durationSec || 210),
            positionSec: Math.floor(eng.currentTime || 0),
            positionUpdatedAtMs: Date.now(),
          }
        : null,
    });
  }, [
    realtime.sendPresence,
    user?.uid,
    user?.displayName,
    user?.email,
    localProfile?.displayName,
    theme,
    qualityTier,
    preferredLanguages,
  ]);

  useEffect(() => {
    emitLivePresence();
  }, [
    emitLivePresence,
    engine.isPlaying,
    engine.currentTrack?.id,
    engine.currentTrack?.title,
    engine.currentTrack?.artist,
  ]);

  // Refresh live playback timestamp in presence every 15s while playing so Listen Along stays locked in sync
  useEffect(() => {
    if (!engine.isPlaying || !engine.currentTrack) return;
    const id = window.setInterval(emitLivePresence, 15_000);
    return () => window.clearInterval(id);
  }, [engine.isPlaying, engine.currentTrack?.id, emitLivePresence]);

  // Native Windows silent toast notification when switching songs while playing
  useEffect(() => {
    const track = engine.currentTrack;
    if (!track || !engine.isPlaying) return;
    if (lastNotifiedTrackIdRef.current === track.id) return;
    lastNotifiedTrackIdRef.current = track.id;
    sendDesktopNotification(track.title, `${track.artist}${track.album ? ` · ${track.album}` : ''}`, {
      silent: true,
    });
  }, [engine.currentTrack?.id, engine.isPlaying, sendDesktopNotification]);

  // Pending seek executor (exact resume on reopen & Listen Along live timestamp sync)
  useEffect(() => {
    const pending = pendingSeekRef.current;
    const track = engine.currentTrack;
    if (!pending || !track || track.id !== pending.trackId) return;
    if (engine.duration > 5 || engine.currentTime > 0.2) {
      const targetSec = Math.min(Math.max(0, pending.seekSec), Math.max(0, (engine.duration || track.durationSec || 210) - 2));
      pendingSeekRef.current = null;
      if (targetSec > 1) {
        engine.seekTo(targetSec);
      }
      if (pending.autoPause && engine.isPlaying) {
        void engine.togglePlayPause();
      }
    }
  }, [engine.currentTrack?.id, engine.duration, engine.currentTime, engine.isPlaying, engine.seekTo, engine.togglePlayPause]);

  // Persist exact playback track & timestamp every 3s and on close so reopening resumes right where user left off
  useEffect(() => {
    const persistNow = () => {
      const eng = engineRef.current;
      if (!eng.currentTrack) return;
      savePlaybackResumeState({
        track: eng.currentTrack,
        currentTimeSec: Math.max(0, Math.floor(eng.currentTime || 0)),
        wasPlaying: Boolean(eng.isPlaying),
        savedAtMs: Date.now(),
      });
    };
    const timer = window.setInterval(persistNow, 3000);
    const onHide = () => persistNow();
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      persistNow();
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  // Auto-resume exact saved track & timestamp on app reopen (when no URL deep link overrides it)
  useEffect(() => {
    if (resumedOnceRef.current || typeof window === 'undefined') return;
    resumedOnceRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('listenAlong') || params.get('playTitle') || params.get('importUrl')) return;
    const saved = loadPlaybackResumeState();
    if (!saved?.track) return;
    const guestCheck = getGuestListenState(Boolean(user || localProfile));
    if (!user && !localProfile && guestCheck.limitReached) return;
    const timer = window.setTimeout(() => {
      const eng = engineRef.current;
      if (eng.currentTrack && eng.isPlaying) return;
      pendingSeekRef.current = {
        trackId: saved.track.id,
        seekSec: saved.currentTimeSec,
        autoPause: !saved.wasPlaying,
      };
      void eng.playTrack(saved.track, [saved.track, ...SEED_TRACKS.filter((t) => t.id !== saved.track.id)]);
      if (saved.currentTimeSec >= 5) {
        const mins = Math.floor(saved.currentTimeSec / 60);
        const secs = String(Math.floor(saved.currentTimeSec % 60)).padStart(2, '0');
        showToast(`Resumed "${saved.track.title}" at ${mins}:${secs}`);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, []);

  // 5-Minute Guest Listening Gate (enforced only when user is NOT signed in)
  const isSignedIn = Boolean(user || localProfile);
  useEffect(() => {
    if (isSignedIn) {
      setLoginGateMessage(null);
      setGuestGateState(getGuestListenState(true));
      return;
    }
    setGuestGateState(getGuestListenState(false));
  }, [isSignedIn]);

  useEffect(() => {
    if (isSignedIn || !engine.isPlaying) return;
    const timer = window.setInterval(() => {
      const next = addGuestListenSeconds(1, false);
      setGuestGateState(next);
      if (next.limitReached) {
        const eng = engineRef.current;
        if (eng.isPlaying) void eng.togglePlayPause();
        const msg =
          'Your 5-minute free preview is complete! Sign in with Google or a quick local profile for unlimited ad-free listening.';
        setLoginGateMessage(msg);
        setLoginModalOpen(true);
        sendDesktopNotification('AXIAR Free Preview Complete', 'Sign in now to unlock unlimited music playback.');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSignedIn, engine.isPlaying, sendDesktopNotification]);

  // Sleep Timer countdown + automatic pause
  useEffect(() => {
    if (!sleepTimerEndsAtMs) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setSleepNowMs(now);
      if (now >= sleepTimerEndsAtMs) {
        setSleepTimerEndsAtMs(null);
        const eng = engineRef.current;
        if (eng.isPlaying) void eng.togglePlayPause();
        showToast('Sleep timer finished — playback paused.');
        sendDesktopNotification('AXIAR Sleep Timer', 'Playback paused as scheduled.');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAtMs, showToast, sendDesktopNotification]);

  useEffect(() => {
    const curId = engine.currentTrack?.id ?? null;
    if (sleepAtEndOfTrack && prevSleepTrackIdRef.current && curId && curId !== prevSleepTrackIdRef.current) {
      setSleepAtEndOfTrack(false);
      if (engineRef.current.isPlaying) {
        void engineRef.current.togglePlayPause();
      }
      showToast('Sleep timer: paused at end of track.');
      sendDesktopNotification('AXIAR Sleep Timer', 'Paused at the end of the track.');
    }
    prevSleepTrackIdRef.current = curId;
  }, [engine.currentTrack?.id, sleepAtEndOfTrack, showToast, sendDesktopNotification]);

  const sleepTimerLabel = useMemo(() => {
    if (sleepAtEndOfTrack) return 'End of track';
    if (!sleepTimerEndsAtMs) return null;
    const remSec = Math.max(0, Math.ceil((sleepTimerEndsAtMs - sleepNowMs) / 1000));
    const m = Math.floor(remSec / 60);
    const s = String(remSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }, [sleepAtEndOfTrack, sleepTimerEndsAtMs, sleepNowMs]);

  const guestRemainingLabel = useMemo(() => {
    if (isSignedIn) return null;
    return formatGuestRemaining(guestGateState.remainingSec);
  }, [isSignedIn, guestGateState.remainingSec]);

  // Notify users automatically when a brand-new Host song drop arrives
  const seenReleasesInitializedRef = useRef(false);
  useEffect(() => {
    if (publishedTracks.length === 0) return;
    const STORAGE_KEY = 'axiar_seen_releases_v1';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const currentIds = publishedTracks.map((t) => t.id);

      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(currentIds.slice(0, 100)));
        seenReleasesInitializedRef.current = true;
        return;
      }

      const seen = new Set<string>(JSON.parse(raw) as string[]);
      const newlyDropped = publishedTracks.filter((t) => !seen.has(t.id));

      if (newlyDropped.length > 0) {
        const merged = Array.from(new Set([...currentIds, ...seen])).slice(0, 120);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));

        const topDrop = newlyDropped[0];
        if (topDrop && (seenReleasesInitializedRef.current || newlyDropped.length <= 3)) {
          const msg =
            newlyDropped.length === 1
              ? `"${topDrop.title}" by ${topDrop.artist} is live on AXIAR now!`
              : `${newlyDropped.length} new songs dropped — including "${topDrop.title}" by ${topDrop.artist}!`;
          notifications.pushNotification({
            id: `release_${topDrop.id}`,
            title: 'New Song Dropped on AXIAR',
            message: msg,
            category: 'release',
            actionView: 'community',
          });
          showToast(`New drop: ${topDrop.title} · ${topDrop.artist}`);
        }
      }
      seenReleasesInitializedRef.current = true;
    } catch {
      // Ignore storage parsing issues
    }
  }, [publishedTracks, notifications.pushNotification, showToast]);

  const handleNewSuggestions = useCallback(
    (summary: { count: number; reason: string }) => {
      if (summary.count <= 0) return;
      notifications.pushNotification({
        id: `suggest_${Math.floor(Date.now() / 60000)}_${summary.count}`,
        title: 'Fresh Music Suggestions Ready',
        message: `${summary.count} new picks tailored for ${summary.reason}.`,
        category: 'system',
        actionView: 'discover',
      });
    },
    [notifications.pushNotification]
  );

  // Broadcast live playback + theme state to any standalone Windows Widget window (/?widget=1)
  // Uses refs so BroadcastChannel stays open across playback ticks without causing lag
  const widgetSyncStateRef = useRef({
    theme,
    widgetMode,
    widgetTransparent,
    widgetAlwaysOnTop,
  });
  widgetSyncStateRef.current = {
    theme,
    widgetMode,
    widgetTransparent,
    widgetAlwaysOnTop,
  };

  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(WIDGET_SYNC_CHANNEL);
    broadcastChannelRef.current = ch;

    ch.onmessage = (event: MessageEvent<WidgetBroadcastCommand>) => {
      const cmd = event.data;
      if (!cmd) return;
      const eng = engineRef.current;
      const wState = widgetSyncStateRef.current;
      if (cmd.type === 'TOGGLE_PLAY') void eng.togglePlayPause();
      else if (cmd.type === 'NEXT') void eng.nextTrack();
      else if (cmd.type === 'PREV') void eng.prevTrack();
      else if (cmd.type === 'SEEK') eng.seekTo(cmd.seconds);
      else if (cmd.type === 'SET_MODE') setWidgetMode(cmd.mode);
      else if (cmd.type === 'TOGGLE_TRANSPARENT') setWidgetTransparent((p) => !p);
      else if (cmd.type === 'TOGGLE_ALWAYS_ON_TOP') setWidgetAlwaysOnTop((p) => !p);
      else if (cmd.type === 'REQUEST_STATE') {
        ch.postMessage({
          type: 'STATE_UPDATE',
          track: eng.currentTrack,
          isPlaying: eng.isPlaying,
          currentTime: eng.currentTime,
          duration: eng.duration,
          theme: wState.theme,
          mode: wState.widgetMode,
          transparent: wState.widgetTransparent,
          alwaysOnTop: wState.widgetAlwaysOnTop,
        } satisfies WidgetBroadcastSnapshot);
      }
    };

    return () => {
      ch.close();
      broadcastChannelRef.current = null;
    };
  }, []);

  useEffect(() => {
    broadcastChannelRef.current?.postMessage({
      type: 'STATE_UPDATE',
      track: engine.currentTrack,
      isPlaying: engine.isPlaying,
      currentTime: engine.currentTime,
      duration: engine.duration,
      theme,
      mode: widgetMode,
      transparent: widgetTransparent,
      alwaysOnTop: widgetAlwaysOnTop,
    } satisfies WidgetBroadcastSnapshot);
  }, [
    engine.currentTrack,
    engine.isPlaying,
    Math.floor(engine.currentTime),
    engine.duration,
    theme,
    widgetMode,
    widgetTransparent,
    widgetAlwaysOnTop,
  ]);

  // Auth listener + personalized login greeting
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        if (greetedUidRef.current !== nextUser.uid) {
          greetedUidRef.current = nextUser.uid;
          const firstName = getUserFirstName(nextUser);
          showToast(`${getGreetingByHour()}, ${firstName}! Welcome to AXIAR.`);
        }
      } else {
        greetedUidRef.current = null;
      }
    });
    return unsub;
  }, [showToast]);

  // Load verified Host Server tracks, Host Public Spotify Playlists, and local Offline Downloads
  useEffect(() => {
    let active = true;
    void fetchHostServerTracks().then((tracks) => {
      if (active) setServerTracks(tracks);
    });
    void fetchHostPublicPlaylists().then((pls) => {
      if (active) setHostPlaylists(pls);
    });
    void listOfflineTracks().then((entries) => {
      if (active) setOfflineEntries(entries);
    });
    return () => {
      active = false;
    };
  }, []);

  // Global public tracks real-time Firestore subscription
  useEffect(() => {
    const unsub = subscribePublicTracks(
      (tracks) => {
        setCloudTracks(tracks);
        setCloudLoading(false);
      },
      (err) => {
        setCloudLoading(false);
        if (isQuotaExceededError(err)) {
          showToast('Using AXIAR Host Server & local cache while Firestore daily quota resets.');
        }
      }
    );
    return unsub;
  }, [showToast]);

  // User-scoped cloud likes & playlists when signed in (plus instant local profile persistence)
  useEffect(() => {
    if (!user) {
      if (localProfile) {
        setPlaylists(readLocalPlaylists(localProfile.id));
        setLikedIds(readLocalLikes());
      } else {
        setPlaylists([]);
      }
      return;
    }

    const cachedLocalPlaylists = readLocalPlaylists(user.uid);
    if (cachedLocalPlaylists.length > 0) {
      setPlaylists(cachedLocalPlaylists);
    }

    const unsubLikes = subscribeUserLikes(
      user.uid,
      (cloudLikes) => {
        setLikedIds(cloudLikes);
        try {
          localStorage.setItem('nomus_local_likes', JSON.stringify(Array.from(cloudLikes)));
        } catch {
          // Ignore storage errors
        }
      },
      () => {
        setLikedIds(readLocalLikes());
      }
    );

    const unsubPlaylists = subscribeUserPlaylists(
      user.uid,
      (cloudPlaylists) => {
        setPlaylists(cloudPlaylists);
        writeLocalPlaylists(user.uid, cloudPlaylists);
      },
      () => {
        setPlaylists(readLocalPlaylists(user.uid));
      }
    );

    return () => {
      unsubLikes();
      unsubPlaylists();
    };
  }, [user, localProfile]);

  const handleImportExternalPlaylist = useCallback(
    async (url: string): Promise<ImportedExternalPlaylist> => {
      const imported = await importExternalPlaylistFromServer(url);
      setExternalPlaylists((prev) => {
        const filtered = prev.filter((item) => item.sourceUrl !== imported.sourceUrl);
        return [imported, ...filtered];
      });
      showToast(`Imported "${imported.title}" (${imported.tracks.length} tracks)`);
      return imported;
    },
    [showToast]
  );

  // Auto-import shared Spotify / YouTube Music playlist link via /?importUrl=...
  useEffect(() => {
    if (importedFromUrlRef.current || typeof window === 'undefined') return;
    const sharedUrl = extractImportUrlFromSearch(window.location.search);
    if (!sharedUrl) return;
    importedFromUrlRef.current = true;

    setActiveView('library');
    setLibraryPreferredTab('external');

    void handleImportExternalPlaylist(sharedUrl)
      .then(() => {
        try {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('importUrl');
          window.history.replaceState({}, '', nextUrl.toString());
        } catch {
          // Ignore history errors
        }
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Could not load shared playlist.');
      });
  }, [handleImportExternalPlaylist, showToast]);

  const handleChangeTheme = (next: ThemeId) => {
    setTheme(next);
    const meta = getThemeMeta(next);
    const suffix = isMarvelTheme(next)
      ? ' · Marvel Multiverse'
      : isDcTheme(next)
      ? ' · DC & Gotham'
      : isCinemaTheme(next)
      ? ' · Cinema Edition'
      : isStrangerTheme(next)
      ? ' · Stranger Things'
      : '';
    showToast(`Theme switched to ${meta.name}${suffix}`);
  };

  const handleChangeFpsTarget = (next: FpsTarget) => {
    setFpsTarget(next);
    try {
      localStorage.setItem('nomus_fps_target', String(next));
    } catch {
      // Ignore storage quota issues
    }
    showToast(next === 120 ? '120 FPS Max display cadence active' : '60 FPS Standard cadence active');
  };

  const handleChangeQualityTier = (next: QualityTier) => {
    setQualityTier(next);
    const profile = getQualityProfile(next);
    if (next === 'peak' && fpsTarget !== 120) {
      setFpsTarget(120);
      try {
        localStorage.setItem('nomus_fps_target', '120');
      } catch {
        // Ignore storage errors
      }
    } else if (next === 'low' && fpsTarget !== 60) {
      setFpsTarget(60);
      try {
        localStorage.setItem('nomus_fps_target', '60');
      } catch {
        // Ignore storage errors
      }
    }
    showToast(`${profile.name} mode active — ${profile.bitrateLabel} · ${profile.badge}`);
  };

  const handleToggleHaptics = (next: boolean) => {
    setHapticsEnabled(next);
    saveHapticsEnabled(next);
    showToast(next ? 'Tactile click & beat haptics enabled' : 'Haptics disabled');
  };

  const handleToggleBeatFx = (next: boolean) => {
    setBeatFxEnabled(next);
    saveBeatFxEnabled(next);
    if (!next) {
      document.documentElement.style.setProperty('--axiar-beat-scale', '1');
      document.documentElement.style.setProperty('--axiar-beat-glow', '0');
    }
    showToast(next ? 'Beat-reactive UI animations enabled' : 'Beat-reactive animations disabled');
  };

  const handleChangePreferredLanguages = (next: MusicLanguageId[], fromOnboarding = false) => {
    const cleaned = normalizeLanguageList(next);
    savePreferredLanguages(cleaned);
    setPreferredLanguages(cleaned);
    markLanguageOnboardingDone();
    setLanguageModalOpen(false);
    const label = formatLanguageNames(cleaned);
    showToast(`Music languages updated: ${label}`);
    if (fromOnboarding) {
      notifications.pushNotification({
        id: `lang_prefs_${cleaned.join('_') || 'global'}`,
        title: 'Personalized Feed Updated',
        message: `Top suggestions are now tailored for ${label} at best audio quality.`,
        category: 'system',
        actionView: 'discover',
      });
    }
  };

  const handleClearSpotifyData = async () => {
    await spotify.disconnectSpotify();
    setExternalPlaylists((prev) => prev.filter((p) => p.source !== 'spotify'));
    showToast('All Spotify data removed cleanly — ready for a fresh sync!');
  };

  const handleSaveCuratedPlaylist = useCallback(
    (pl: { id: string; title: string }, tracks: Track[]) => {
      if (tracks.length === 0) return;
      const savedEntry: ImportedExternalPlaylist = {
        id: `curated_${pl.id}`,
        source: 'spotify',
        sourceUrl: '',
        title: pl.title,
        coverUrl: tracks[0]?.coverUrl || '',
        tracks,
        importedAtMs: Date.now(),
      };
      setExternalPlaylists((prev) => {
        const next = [savedEntry, ...prev.filter((item) => item.id !== savedEntry.id)];
        try {
          localStorage.setItem(EXTERNAL_PLAYLISTS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
      showToast(`Saved "${pl.title}" (${tracks.length} songs) to your Library!`);
    },
    [showToast]
  );

  const handleSignIn = async () => {
    setLoginError(null);
    setDesktopAuthUrl(null);
    setSigningIn(true);
    try {
      const cred = await signInWithGoogle({
        onDesktopAuthUrl: (url) => setDesktopAuthUrl(url),
      });
      setLoginModalOpen(false);
      if (cred?.user) {
        greetedUidRef.current = cred.user.uid;
        showToast(`${getGreetingByHour()}, ${getUserFirstName(cred.user)}! Welcome back to AXIAR.`);
      } else {
        showToast('Signed in with Google');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      setLoginError(msg);
      showToast(msg);
    } finally {
      setSigningIn(false);
      setDesktopAuthUrl(null);
    }
  };

  const handleDirectDesktopSignIn = async () => {
    setLoginError(null);
    setDesktopAuthUrl(null);
    setSigningIn(true);
    try {
      const cred = await signInWithGoogleInAppPopup();
      setLoginModalOpen(false);
      if (cred?.user) {
        greetedUidRef.current = cred.user.uid;
        showToast(`${getGreetingByHour()}, ${getUserFirstName(cred.user)}! Welcome back to AXIAR.`);
      } else {
        showToast('Signed in with Google');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      setLoginError(msg);
      showToast(msg);
    } finally {
      setSigningIn(false);
      setDesktopAuthUrl(null);
    }
  };

  const handleLocalSignIn = (displayName: string) => {
    const cleaned = displayName.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!cleaned) return;
    const slug =
      cleaned
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 24) || 'listener';
    const profile: LocalProfile = {
      id: `local_${slug}`,
      displayName: cleaned,
      createdAtMs: Date.now(),
    };
    try {
      localStorage.setItem(LOCAL_PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage errors
    }
    setLocalProfile(profile);
    setLoginModalOpen(false);
    setLoginError(null);
    const firstName = cleaned.split(/\s+/)[0] || 'Listener';
    showToast(`${getGreetingByHour()}, ${firstName}! Welcome to AXIAR.`);
  };

  const handleSignOut = useCallback(async () => {
    if (user) {
      await signOutUser();
    }
    try {
      localStorage.removeItem(LOCAL_PROFILE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setLocalProfile(null);
    showToast('Signed out');
  }, [user, showToast]);

  const handleOpenLogin = useCallback(() => setLoginModalOpen(true), []);
  const handleOpenLanguagePicker = useCallback(() => setLanguageModalOpen(true), []);
  const handleToggleNotifications = useCallback(() => setNotificationsOpen((prev) => !prev), []);
  const handleCloseNotifications = useCallback(() => setNotificationsOpen(false), []);
  const handleSelectSidebarPlaylist = useCallback((id: string) => {
    setSelectedPlaylistId(id);
    setActiveView('library');
  }, []);
  const handleQuickInstall = useCallback(() => {
    void pwa.install();
  }, [pwa.install]);
  const handleCloseQueue = useCallback(() => setQueueOpen(false), []);
  const handleSignOutClick = useCallback(() => {
    void handleSignOut();
  }, [handleSignOut]);

  const ensureGuestAllowedToPlay = useCallback((): boolean => {
    if (user || localProfile) return true;
    const state = getGuestListenState(false);
    setGuestGateState(state);
    if (state.limitReached) {
      setLoginGateMessage(
        'Your 5-minute free preview is complete! Sign in with Google or a quick local profile for unlimited listening.'
      );
      setLoginModalOpen(true);
      return false;
    }
    return true;
  }, [user, localProfile]);

  const handleTogglePlaySafe = useCallback(() => {
    const eng = engineRef.current;
    if (!eng.isPlaying && !ensureGuestAllowedToPlay()) return;
    void eng.togglePlayPause();
  }, [ensureGuestAllowedToPlay]);

  const handlePlayTrack = useCallback(
    (track: Track, list: Track[], startAtSec?: number) => {
      const eng = engineRef.current;
      const isPausingSame = eng.currentTrack?.id === track.id && eng.isPlaying && startAtSec === undefined;
      if (!isPausingSame && !ensureGuestAllowedToPlay()) return;
      if (startAtSec !== undefined && startAtSec > 1) {
        pendingSeekRef.current = { trackId: track.id, seekSec: startAtSec };
      }
      if (eng.currentTrack?.id === track.id && startAtSec === undefined) {
        void eng.togglePlayPause();
      } else {
        void eng.playTrack(track, list);
      }
    },
    [ensureGuestAllowedToPlay]
  );

  const handlePlayFromQueue = useCallback(
    (track: Track) => {
      if (!ensureGuestAllowedToPlay()) return;
      const eng = engineRef.current;
      void eng.playTrack(track, eng.queue);
    },
    [ensureGuestAllowedToPlay]
  );

  // Synced Live Listen Along & Discord / axiar:// Deep-Link Playback
  const handleListenAlongDeepLink = useCallback(
    async (params: { title: string; artist?: string; startAtSec?: number; listenerName?: string }) => {
      const cleanTitle = params.title.trim();
      if (!cleanTitle) return;
      if (!ensureGuestAllowedToPlay()) return;
      const startSec = Math.max(0, Math.round(params.startAtSec || 0));

      // Try matching in already-loaded library first
      const qLower = cleanTitle.toLowerCase();
      const existing = allTracks.find((t) => t.title.toLowerCase() === qLower);
      if (existing) {
        handlePlayTrack(existing, [existing, ...allTracks.filter((t) => t.id !== existing.id)], startSec);
        showToast(
          params.listenerName
            ? `Listening along live with ${params.listenerName}: "${existing.title}"`
            : `Playing "${existing.title}" from shared link`
        );
        return;
      }

      // Otherwise resolve globally via search API
      try {
        const searchTerm = [cleanTitle, params.artist || ''].filter(Boolean).join(' ');
        const resp = await fetch(
          resolveApiUrl(`/api/music/search?q=${encodeURIComponent(searchTerm)}&limit=8`)
        );
        if (resp.ok) {
          const data = (await resp.json()) as { tracks?: Track[] };
          const found = Array.isArray(data.tracks) ? data.tracks[0] : null;
          if (found) {
            handlePlayTrack(found, data.tracks || [found], startSec);
            showToast(
              params.listenerName
                ? `Listening along live with ${params.listenerName}: "${found.title}"`
                : `Playing "${found.title}" on AXIAR`
            );
            return;
          }
        }
      } catch {
        // Ignore network errors
      }
      setSearchQuery(cleanTitle);
      setActiveView('search');
    },
    [allTracks, ensureGuestAllowedToPlay, handlePlayTrack, showToast]
  );

  // Parse ?listenAlong=1 or ?playTitle=... from Discord Rich Presence & shared URLs + axiar:// Electron protocol
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    const processUrlParams = (params: URLSearchParams) => {
      const playTitle = params.get('title') || params.get('playTitle') || '';
      const playArtist = params.get('artist') || params.get('playArtist') || '';
      if (!playTitle) return false;
      const isListenAlong = params.get('listenAlong') === '1';
      const baseSec = Number(params.get('t')) || 0;
      const tsMs = Number(params.get('ts')) || 0;
      const elapsedSec = isListenAlong && tsMs > 0 ? Math.max(0, (Date.now() - tsMs) / 1000) : 0;
      const syncedSec = isListenAlong ? Math.round(baseSec + elapsedSec) : Math.round(baseSec);
      const fromUser = params.get('user') || (isListenAlong ? 'Discord friend' : undefined);
      void handleListenAlongDeepLink({
        title: playTitle,
        artist: playArtist,
        startAtSec: syncedSec,
        listenerName: fromUser,
      });
      return true;
    };

    if (!deepLinkHandledRef.current && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (processUrlParams(params)) {
        deepLinkHandledRef.current = true;
        try {
          const cleaned = new URL(window.location.href);
          ['listenAlong', 'title', 'artist', 't', 'ts', 'playTitle', 'playArtist', 'user'].forEach((k) =>
            cleaned.searchParams.delete(k)
          );
          window.history.replaceState({}, '', cleaned.toString());
        } catch {
          // Ignore history error
        }
      }
    }

    const unsub = window.axiarDesktop?.onDeepLink?.((rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl);
        processUrlParams(parsed.searchParams);
      } catch {
        // Ignore malformed deep link
      }
    });
    return () => {
      unsub?.();
    };
  }, [handleListenAlongDeepLink]);

  const handlePlayRecent = useCallback(
    (track: Track) => {
      handlePlayTrack(track, recentlyPlayed);
    },
    [handlePlayTrack, recentlyPlayed]
  );

  const updateLocalLike = useCallback((trackId: string, currentlyLiked: boolean) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (currentlyLiked) next.delete(trackId);
      else next.add(trackId);
      try {
        localStorage.setItem('nomus_local_likes', JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleToggleLike = useCallback(
    async (track: Track) => {
      const currentlyLiked = likedIds.has(track.id);
      if (user && user.emailVerified) {
        try {
          await toggleUserLikeCloud(user.uid, track.id, currentlyLiked);
        } catch (err) {
          if (isQuotaExceededError(err)) {
            updateLocalLike(track.id, currentlyLiked);
            showToast('Saved locally while Firestore daily quota resets.');
          } else {
            showToast(formatFirestoreFriendlyError(err, 'Could not update like.'));
          }
        }
        return;
      }

      updateLocalLike(track.id, currentlyLiked);
    },
    [likedIds, user, updateLocalLike, showToast]
  );

  const handleAddToQueue = useCallback(
    (track: Track) => {
      engineRef.current.addToQueue(track);
      showToast(`Added "${track.title}" to queue`);
    },
    [showToast]
  );

  const handleAddToPlaylist = async (playlist: UserPlaylist, track: Track) => {
    if (!user && !localProfile) {
      setLoginModalOpen(true);
      return;
    }
    if (!user && localProfile) {
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlist.id && !pl.trackIds.includes(track.id)
            ? { ...pl, trackIds: [...pl.trackIds, track.id], updatedAtMs: Date.now() }
            : pl
        );
        writeLocalPlaylists(localProfile.id, next);
        return next;
      });
      showToast(`Added "${track.title}" to "${playlist.name}"`);
      return;
    }
    if (!user) return;
    try {
      await addTrackToPlaylistCloud(user.uid, playlist, track.id);
      showToast(`Added "${track.title}" to "${playlist.name}"`);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setPlaylists((prev) => {
          const next = prev.map((pl) =>
            pl.id === playlist.id && !pl.trackIds.includes(track.id)
              ? { ...pl, trackIds: [...pl.trackIds, track.id], updatedAtMs: Date.now() }
              : pl
          );
          writeLocalPlaylists(user.uid, next);
          return next;
        });
        showToast(`Added "${track.title}" to "${playlist.name}" (saved locally)`);
      } else {
        showToast(formatFirestoreFriendlyError(err, 'Could not add song to playlist.'));
      }
    }
  };

  const handleRemoveFromPlaylist = async (playlist: UserPlaylist, track: Track) => {
    if (!user && localProfile) {
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlist.id
            ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== track.id), updatedAtMs: Date.now() }
            : pl
        );
        writeLocalPlaylists(localProfile.id, next);
        return next;
      });
      showToast(`Removed "${track.title}" from "${playlist.name}"`);
      return;
    }
    if (!user) return;
    try {
      await removeTrackFromPlaylistCloud(user.uid, playlist, track.id);
      showToast(`Removed "${track.title}" from "${playlist.name}"`);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setPlaylists((prev) => {
          const next = prev.map((pl) =>
            pl.id === playlist.id
              ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== track.id), updatedAtMs: Date.now() }
              : pl
          );
          writeLocalPlaylists(user.uid, next);
          return next;
        });
        showToast(`Removed "${track.title}" from "${playlist.name}" (saved locally)`);
      } else {
        showToast(formatFirestoreFriendlyError(err, 'Could not remove song from playlist.'));
      }
    }
  };

  const handleRenamePlaylist = async (playlistId: string, newName: string) => {
    if (!user && localProfile) {
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlistId ? { ...pl, name: newName.trim(), updatedAtMs: Date.now() } : pl
        );
        writeLocalPlaylists(localProfile.id, next);
        return next;
      });
      showToast(`Renamed playlist to "${newName}"`);
      return;
    }
    if (!user) return;
    try {
      await renameUserPlaylistCloud(user.uid, playlistId, newName);
      showToast(`Renamed playlist to "${newName}"`);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setPlaylists((prev) => {
          const next = prev.map((pl) =>
            pl.id === playlistId ? { ...pl, name: newName.trim(), updatedAtMs: Date.now() } : pl
          );
          writeLocalPlaylists(user.uid, next);
          return next;
        });
        showToast(`Renamed playlist to "${newName}" (saved locally)`);
        return;
      }
      const msg = formatFirestoreFriendlyError(err, 'Could not rename playlist.');
      showToast(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    if (!isHost) {
      showToast('Only the AXIAR host can delete tracks from the main library.');
      return;
    }
    try {
      await deleteCloudTrack(track);
      if (track.id.startsWith('host_')) {
        setServerTracks((prev) => prev.filter((t) => t.id !== track.id));
      } else {
        setCloudTracks((prev) => prev.filter((t) => t.id !== track.id));
      }
      showToast(`Deleted "${track.title}" from AXIAR`);
    } catch (err) {
      showToast(formatFirestoreFriendlyError(err, 'Could not delete track.'));
    }
  };

  const handlePlayLocalTrack = (track: Track) => {
    if (!isHost) return;
    setLocalTracks((prev) => [track, ...prev]);
    void engine.playTrack(track, [track, ...allTracks]);
    showToast(`Playing "${track.title}" from this device`);
  };

  const handleCloudUploadComplete = (
    _trackId: string,
    uploadedTrack: Track,
    storage: 'firestore' | 'server'
  ) => {
    if (storage === 'server') {
      setServerTracks((prev) => [uploadedTrack, ...prev.filter((t) => t.id !== uploadedTrack.id)]);
      // Re-sync with the host catalog endpoint to verify persistence across reloads
      void fetchHostServerTracks().then((fresh) => {
        if (fresh.length > 0) setServerTracks(fresh);
      });
    } else {
      setCloudTracks((prev) => [uploadedTrack, ...prev.filter((t) => t.id !== uploadedTrack.id)]);
    }
    setActiveView('community');
    showToast(`"${uploadedTrack.title}" published & verified live on AXIAR!`);
  };

  const handleCreatePlaylist = async (name: string) => {
    if (!user && localProfile) {
      const now = Date.now();
      const localPl: UserPlaylist = {
        id: `local_pl_${now.toString(36)}`,
        userId: localProfile.id,
        name: name.trim(),
        trackIds: Array.from(likedIds).slice(0, 20),
        createdAtMs: now,
        updatedAtMs: now,
      };
      setPlaylists((prev) => {
        const next = [localPl, ...prev];
        writeLocalPlaylists(localProfile.id, next);
        return next;
      });
      setSelectedPlaylistId(localPl.id);
      showToast(`Created playlist "${name}"`);
      return;
    }
    if (!user) return;
    try {
      await createUserPlaylistCloud(user.uid, name, Array.from(likedIds).slice(0, 20));
      showToast(`Created playlist "${name}"`);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        const now = Date.now();
        const localPl: UserPlaylist = {
          id: `local_pl_${now.toString(36)}`,
          userId: user.uid,
          name: name.trim(),
          trackIds: Array.from(likedIds).slice(0, 20),
          createdAtMs: now,
          updatedAtMs: now,
        };
        setPlaylists((prev) => {
          const next = [localPl, ...prev];
          writeLocalPlaylists(user.uid, next);
          return next;
        });
        setSelectedPlaylistId(localPl.id);
        showToast(`Created playlist "${name}" (saved locally)`);
        return;
      }
      const msg = formatFirestoreFriendlyError(err, 'Could not create playlist.');
      showToast(msg);
      throw new Error(msg);
    }
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    if (!user && localProfile) {
      setPlaylists((prev) => {
        const next = prev.filter((pl) => pl.id !== playlistId);
        writeLocalPlaylists(localProfile.id, next);
        return next;
      });
      if (selectedPlaylistId === playlistId) setSelectedPlaylistId(null);
      showToast('Playlist removed');
      return;
    }
    if (!user) return;
    try {
      await deleteUserPlaylistCloud(user.uid, playlistId);
      if (selectedPlaylistId === playlistId) setSelectedPlaylistId(null);
      showToast('Playlist removed');
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setPlaylists((prev) => {
          const next = prev.filter((pl) => pl.id !== playlistId);
          writeLocalPlaylists(user.uid, next);
          return next;
        });
        if (selectedPlaylistId === playlistId) setSelectedPlaylistId(null);
        showToast('Playlist removed (saved locally)');
        return;
      }
      showToast(formatFirestoreFriendlyError(err, 'Could not delete playlist.'));
    }
  };

  const handleRemoveExternalPlaylist = (playlistId: string) => {
    setExternalPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
    showToast('Removed imported playlist');
  };

  const handleToggleCarWakeLock = useCallback((enabled: boolean) => {
    setCarWakeLockEnabled(enabled);
    saveCarWakeLockPref(enabled);
  }, []);

  const likedTracksList = useMemo(
    () => allTracks.filter((t) => likedIds.has(t.id)),
    [allTracks, likedIds]
  );

  const offlineTracksList = useMemo(() => {
    const map = new Map<string, Track>();
    allTracks.forEach((t) => map.set(t.id, t));
    const list: Track[] = [];
    for (const entry of offlineEntries) {
      const existing = map.get(entry.id);
      if (existing) {
        list.push(existing);
      } else if (entry.track) {
        list.push(entry.track);
      }
    }
    return list;
  }, [allTracks, offlineEntries]);

  const carDrivingMixes = useMemo(() => {
    const out: Array<{ id: string; title: string; subtitle: string; tracks: Track[] }> = [];
    for (const ext of externalPlaylists.slice(0, 6)) {
      if (ext.tracks.length > 0) {
        out.push({
          id: ext.id,
          title: ext.title,
          subtitle: `${ext.tracks.length} songs · Saved Mix`,
          tracks: ext.tracks,
        });
      }
    }
    for (const pl of playlists.slice(0, 4)) {
      const plTracks = pl.trackIds
        .map((id) => allTracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t));
      if (plTracks.length > 0) {
        out.push({
          id: pl.id,
          title: pl.name,
          subtitle: `${plTracks.length} songs · Playlist`,
          tracks: plTracks,
        });
      }
    }
    if (out.length === 0 && allTracks.length > 0) {
      out.push({
        id: 'axiar-drive-all',
        title: 'AXIAR Highway Mix',
        subtitle: `${Math.min(25, allTracks.length)} top songs`,
        tracks: allTracks.slice(0, 25),
      });
    }
    return out;
  }, [allTracks, externalPlaylists, playlists]);

  const handleVoiceQuery = useCallback(
    async (query: string): Promise<string | null> => {
      const q = query.trim();
      if (!q) return null;
      const lower = q.toLowerCase();

      // Offline-first match across downloaded & loaded tracks
      const localMatch = [...offlineTracksList, ...allTracks].find(
        (t) =>
          t.title.toLowerCase().includes(lower) ||
          `${t.title} ${t.artist}`.toLowerCase().includes(lower)
      );

      if (!isOnline) {
        if (localMatch) {
          void engineRef.current.playTrack(localMatch, [localMatch, ...offlineTracksList]);
          return localMatch.title;
        }
        return null;
      }

      try {
        const langParam = preferredLanguages.join(',');
        const res = await fetch(
          resolveApiUrl(
            `/api/music/search?q=${encodeURIComponent(q)}&langs=${encodeURIComponent(langParam)}&limit=12`
          )
        );
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Track[] };
          const results = Array.isArray(data?.tracks) ? data.tracks : [];
          if (results.length > 0) {
            void engineRef.current.playTrack(results[0], results);
            return results[0].title;
          }
        }
      } catch {
        // Fall back to local library match
      }

      if (localMatch) {
        void engineRef.current.playTrack(localMatch, [localMatch, ...allTracks]);
        return localMatch.title;
      }
      return null;
    },
    [allTracks, isOnline, offlineTracksList, preferredLanguages]
  );

  // Sync browsable AXIAR catalog to native Android Auto MediaBrowserService whenever library updates
  useEffect(() => {
    const payload = buildAndroidAutoCatalogPayload({
      likedTracks: likedTracksList,
      recentTracks: recentlyPlayed,
      offlineTracks: offlineTracksList,
      mixes: carDrivingMixes,
    });
    syncAndroidAutoCatalog(payload);
  }, [carDrivingMixes, likedTracksList, offlineTracksList, recentlyPlayed]);

  // Listen for native Android Auto / Android APK commands (play-media-id, voice-search, toggle-like, back-pressed)
  useEffect(() => {
    const onAndroidCommand = (event: Event) => {
      const detail = (event as CustomEvent<AndroidCommandEventDetail>).detail;
      if (!detail) return;
      if (detail.type === 'open-car-mode') {
        setCarModeOpen(true);
      } else if (detail.type === 'toggle-like') {
        const cur = engineRef.current.currentTrack;
        if (cur) void handleToggleLike(cur);
      } else if (detail.type === 'voice-search') {
        void handleVoiceQuery(detail.query).then((matched) => {
          if (matched) showToast(`Android Auto playing: ${matched}`);
        });
      } else if (detail.type === 'play-media-id') {
        const pool = [
          ...offlineTracksList,
          ...likedTracksList,
          ...recentlyPlayed,
          ...allTracks,
          ...carDrivingMixes.flatMap((m) => m.tracks),
        ];
        const found = pool.find((t) => t.id === detail.mediaId);
        if (found) {
          void engineRef.current.playTrack(found, [found, ...pool.filter((t) => t.id !== found.id).slice(0, 24)]);
        }
      } else if (detail.type === 'back-pressed') {
        if (carModeOpen) setCarModeOpen(false);
        else if (soundEnhancerOpen) setSoundEnhancerOpen(false);
        else if (lyricsOpen) setLyricsOpen(false);
        else if (nowPlayingOpen) setNowPlayingOpen(false);
        else if (loginModalOpen) setLoginModalOpen(false);
        else if (queueOpen) setQueueOpen(false);
      }
    };
    window.addEventListener('axiar-android-command', onAndroidCommand);
    return () => window.removeEventListener('axiar-android-command', onAndroidCommand);
  }, [
    allTracks,
    carDrivingMixes,
    carModeOpen,
    handleToggleLike,
    handleVoiceQuery,
    likedTracksList,
    loginModalOpen,
    lyricsOpen,
    nowPlayingOpen,
    offlineTracksList,
    queueOpen,
    recentlyPlayed,
    showToast,
    soundEnhancerOpen,
  ]);

  // Android browser / PWA hardware Back button closes open overlays cleanly instead of leaving the app
  const anyOverlayOpen =
    carModeOpen || nowPlayingOpen || soundEnhancerOpen || lyricsOpen || loginModalOpen;
  useEffect(() => {
    if (!anyOverlayOpen) return;
    window.history.pushState({ axiarOverlay: true }, '');
    const onPopState = () => {
      if (carModeOpen) setCarModeOpen(false);
      else if (soundEnhancerOpen) setSoundEnhancerOpen(false);
      else if (lyricsOpen) setLyricsOpen(false);
      else if (nowPlayingOpen) setNowPlayingOpen(false);
      else if (loginModalOpen) setLoginModalOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [anyOverlayOpen, carModeOpen, loginModalOpen, lyricsOpen, nowPlayingOpen, soundEnhancerOpen]);

  const handleToggleDownload = useCallback(
    async (track: Track) => {
      if (offlineTrackIds.has(track.id)) {
        try {
          await deleteOfflineTrack(track.id);
          setOfflineEntries((prev) => prev.filter((e) => e.id !== track.id));
          showToast(`Removed "${track.title}" from offline downloads`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not remove offline track.');
        }
        return;
      }

      setDownloadingTrackIds((prev) => {
        const next = new Set(prev);
        next.add(track.id);
        return next;
      });
      try {
        const entry = await downloadTrackForOffline(track);
        setOfflineEntries((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]);
        showToast(`"${track.title}" downloaded — ready for offline playback!`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not download track for offline play.');
      } finally {
        setDownloadingTrackIds((prev) => {
          const next = new Set(prev);
          next.delete(track.id);
          return next;
        });
      }
    },
    [offlineTrackIds, showToast]
  );

  const handleRemoveOfflineTrack = useCallback(
    async (track: Track) => {
      try {
        await deleteOfflineTrack(track.id);
        setOfflineEntries((prev) => prev.filter((e) => e.id !== track.id));
        showToast(`Removed "${track.title}" from offline downloads`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not remove offline track.');
      }
    },
    [showToast]
  );

  const handlePublishHostPlaylist = useCallback(
    async (url: string, customTitle?: string): Promise<ImportedExternalPlaylist> => {
      const published = await publishHostPublicPlaylist(url, customTitle);
      setHostPlaylists((prev) => [published, ...prev.filter((p) => p.id !== published.id)]);
      showToast(`Published "${published.title}" for all AXIAR listeners!`);
      return published;
    },
    [showToast]
  );

  const handleDeleteHostPlaylist = useCallback(
    async (playlistId: string): Promise<void> => {
      try {
        await deleteHostPublicPlaylist(playlistId);
        setHostPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        showToast('Removed host playlist');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not remove host playlist.';
        showToast(msg);
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const handlePopOutOSWidget = async () => {
    if (pip.pipSupported) {
      const opened = await pip.openPiP();
      if (opened) {
        setWidgetOpen(false);
        showToast('Always-on-top Windows Desktop Widget active (works while minimized)');
        return;
      }
    }
    setWidgetOpen(true);
    showToast('Desktop Widget opened — download the Windows Launcher in Settings for borderless OS mode');
  };

  // Keep Electron Windows Taskbar 4-button Spotify-style Like state synced
  useEffect(() => {
    const track = engine.currentTrack;
    window.axiarDesktop?.sendPlaybackState({
      isPlaying: engine.isPlaying,
      title: track?.title || '',
      artist: track?.artist || '',
      hasTrack: Boolean(track),
      isLiked: Boolean(track && likedIds.has(track.id)),
    });
  }, [engine.currentTrack, engine.isPlaying, likedIds]);

  // Handle Spotify-style Save/Like click directly from the Windows Taskbar hover preview
  useEffect(() => {
    const desktop = window.axiarDesktop;
    if (!desktop?.onMediaCommand) return;
    return desktop.onMediaCommand((cmd) => {
      if (cmd === 'toggle-like' && engine.currentTrack) {
        void handleToggleLike(engine.currentTrack);
      }
    });
  }, [engine.currentTrack, handleToggleLike]);

  // Subscribe to Electron Live Cloud OTA Auto-Updater status
  useEffect(() => {
    const desktop = window.axiarDesktop;
    if (!desktop?.isElectron) return;
    void desktop.getUpdateState?.().then((initial) => {
      if (initial) setDesktopUpdate(initial);
    });
    const unsub = desktop.onUpdateStatus?.((next) => {
      setDesktopUpdate(next);
      if (next.status === 'ready') {
        setUpdateBannerDismissed(false);
        notifications.pushNotification({
          title: `AXIAR v${next.latestVersion || next.currentVersion} Update Ready`,
          message: 'A new cloud update was downloaded automatically. Click Update & Reload to apply!',
          category: 'system',
          actionView: 'settings',
        });
      }
    });
    return () => {
      unsub?.();
    };
  }, [notifications]);

  const handleCheckDesktopUpdates = useCallback(async () => {
    const desktop = window.axiarDesktop;
    if (!desktop?.checkForUpdates) {
      showToast('You are running the live AXIAR Web edition — always on the latest version!');
      return;
    }
    const res = await desktop.checkForUpdates();
    if (res) {
      setDesktopUpdate(res);
      if (res.status === 'up-to-date') {
        showToast(res.message || `AXIAR v${res.currentVersion} is already up to date.`);
      } else if (res.status === 'ready') {
        setUpdateBannerDismissed(false);
        showToast('New AXIAR update ready — click Apply Update to reload!');
      }
    }
  }, [showToast]);

  const handleApplyDesktopUpdate = useCallback(async () => {
    const desktop = window.axiarDesktop;
    if (!desktop?.applyUpdate) return;
    const res = await desktop.applyUpdate();
    if (!res?.ok) {
      showToast(res?.error || 'Could not apply update right now.');
    }
  }, [showToast]);

  // Global keyboard shortcuts on desktop (Space to play/pause when not typing in an input)
  // Registered once using engineRef to eliminate per-tick listener churn and lag
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        void engineRef.current.togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Spotify-Style Right-Click / Overflow Track Context Menu Handlers
  const handleSetSleepTimer = useCallback(
    (opt: SleepTimerOption) => {
      if (opt.type === 'off') {
        setSleepTimerEndsAtMs(null);
        setSleepAtEndOfTrack(false);
        showToast('Sleep timer turned off');
        return;
      }
      if (opt.type === 'end-of-track') {
        setSleepTimerEndsAtMs(null);
        setSleepAtEndOfTrack(true);
        prevSleepTrackIdRef.current = engineRef.current.currentTrack?.id ?? null;
        showToast('Sleep timer set: playback will pause at end of this track');
        return;
      }
      const endsAt = Date.now() + opt.minutes * 60_000;
      setSleepAtEndOfTrack(false);
      setSleepNowMs(Date.now());
      setSleepTimerEndsAtMs(endsAt);
      showToast(`Sleep timer set for ${opt.minutes} minutes`);
    },
    [showToast]
  );

  const handleExcludeFromTaste = useCallback(
    (track: Track) => {
      setExcludedTasteIds((prev) => {
        const next = new Set(prev);
        const removing = next.has(track.id);
        if (removing) next.delete(track.id);
        else next.add(track.id);
        try {
          localStorage.setItem('axiar_excluded_taste_v1', JSON.stringify(Array.from(next)));
        } catch {
          // Ignore storage error
        }
        showToast(
          removing
            ? `Included "${track.title}" back in your taste profile`
            : `Excluded "${track.title}" from your taste profile`
        );
        return next;
      });
    },
    [showToast]
  );

  const handleGoToSongRadio = useCallback(
    async (track: Track) => {
      if (!ensureGuestAllowedToPlay()) return;
      showToast(`Building Song Radio for "${track.title}"...`);
      try {
        const primaryArtist = track.artist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || track.artist;
        const langParam = preferredLanguages.join(',');
        const resp = await fetch(
          resolveApiUrl(
            `/api/music/recommendations?artists=${encodeURIComponent(primaryArtist)}&languages=${encodeURIComponent(langParam)}&limit=24`
          )
        );
        if (resp.ok) {
          const data = (await resp.json()) as { recommendations?: Track[] };
          const recs = (Array.isArray(data.recommendations) ? data.recommendations : []).filter(
            (r) => r.id !== track.id && !excludedTasteIds.has(r.id)
          );
          const radioQueue = [track, ...recs];
          handlePlayTrack(track, radioQueue);
          setQueueOpen(true);
          showToast(`${track.title} Radio started (${radioQueue.length} songs)`);
          return;
        }
      } catch {
        // Fallback to local radio mix
      }
      const localRadio = [track, ...allTracks.filter((t) => t.id !== track.id && t.genre === track.genre).slice(0, 20)];
      handlePlayTrack(track, localRadio);
      setQueueOpen(true);
      showToast(`${track.title} Radio started`);
    },
    [allTracks, ensureGuestAllowedToPlay, excludedTasteIds, handlePlayTrack, preferredLanguages, showToast]
  );

  const handleGoToArtist = useCallback((track: Track) => {
    const primaryArtist = track.artist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || track.artist;
    setSearchQuery(primaryArtist);
    setActiveView('search');
  }, []);

  const handleCopyShareLink = useCallback(
    (track: Track, mode: 'song' | 'listen-along') => {
      const base = 'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';
      const params = new URLSearchParams();
      if (mode === 'listen-along') {
        params.set('listenAlong', '1');
        params.set('title', track.title);
        params.set('artist', track.artist);
        const curSec =
          engineRef.current.currentTrack?.id === track.id ? Math.floor(engineRef.current.currentTime || 0) : 0;
        params.set('t', String(curSec));
        params.set('ts', String(Date.now()));
        const myName = user?.displayName || localProfile?.displayName || 'AXIAR Listener';
        params.set('user', myName);
      } else {
        params.set('playTitle', track.title);
        params.set('playArtist', track.artist);
      }
      const shareUrl = `${base}/?${params.toString()}`;
      void navigator.clipboard
        ?.writeText(shareUrl)
        .then(() => {
          showToast(
            mode === 'listen-along'
              ? `Live Listen Along link copied for "${track.title}"!`
              : `Song link copied for "${track.title}"!`
          );
        })
        .catch(() => {
          showToast('Could not access clipboard.');
        });
    },
    [user?.displayName, localProfile?.displayName, showToast]
  );

  const handleCreatePlaylistWithTrack = useCallback(
    async (name: string, track: Track) => {
      if (!user && !localProfile) {
        setLoginModalOpen(true);
        return;
      }
      const cleanName = name.trim();
      if (!cleanName) return;
      if (!user && localProfile) {
        const now = Date.now();
        const localPl: UserPlaylist = {
          id: `local_pl_${now.toString(36)}`,
          userId: localProfile.id,
          name: cleanName,
          trackIds: [track.id],
          createdAtMs: now,
          updatedAtMs: now,
        };
        setPlaylists((prev) => {
          const next = [localPl, ...prev];
          writeLocalPlaylists(localProfile.id, next);
          return next;
        });
        showToast(`Created "${cleanName}" with "${track.title}"`);
        return;
      }
      if (!user) return;
      try {
        await createUserPlaylistCloud(user.uid, cleanName, [track.id]);
        showToast(`Created "${cleanName}" with "${track.title}"`);
      } catch (err) {
        showToast(formatFirestoreFriendlyError(err, 'Could not create playlist.'));
      }
    },
    [user, localProfile, showToast]
  );

  const trackMenuHandlers = useMemo(
    () => ({
      playlists,
      likedTrackIds: likedIds,
      excludedTasteIds,
      sleepTimerLabel,
      onToggleLike: (t: Track) => void handleToggleLike(t),
      onAddToQueue: handleAddToQueue,
      onAddToPlaylist: (pl: UserPlaylist, t: Track) => void handleAddToPlaylist(pl, t),
      onCreatePlaylistWithTrack: (name: string, t: Track) => void handleCreatePlaylistWithTrack(name, t),
      onExcludeFromTaste: handleExcludeFromTaste,
      onSetSleepTimer: handleSetSleepTimer,
      onGoToSongRadio: (t: Track) => void handleGoToSongRadio(t),
      onGoToArtist: handleGoToArtist,
      onGoToAlbum: (t: Track) => handleOpenAlbum(t.album || t.title, t.artist),
      onCopyShareLink: handleCopyShareLink,
    }),
    [
      playlists,
      likedIds,
      excludedTasteIds,
      sleepTimerLabel,
      handleToggleLike,
      handleAddToQueue,
      handleCreatePlaylistWithTrack,
      handleExcludeFromTaste,
      handleSetSleepTimer,
      handleGoToSongRadio,
      handleGoToArtist,
      handleOpenAlbum,
      handleCopyShareLink,
    ]
  );

  const isElectronDesktop =
    typeof window !== 'undefined' && Boolean(window.axiarDesktop?.isElectron);

  return (
    <TrackMenuProvider handlers={trackMenuHandlers}>
    <div
      data-theme={theme}
      className={`relative h-[100dvh] w-full flex flex-col bg-transparent text-[var(--text-primary)] overflow-hidden ${
        isElectronDesktop ? 'axiar-electron' : ''
      }`}
    >
      {/* Theme-Specific Smooth GPU Ambient Effects & Subtle Character Silhouettes */}
      <ThemeEffectsBackdrop
        theme={theme}
        qualityTier={qualityTier}
        enabled={themeCustomization.characterBackdropEnabled}
        intensity={themeCustomization.backdropIntensity}
      />

      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      {/* Seamless Theme-Blended Windows/macOS Native Titlebar Strip (Electron PC only) */}
      {isElectronDesktop && (
        <div
          aria-label="AXIAR desktop window bar"
          className="relative z-[120] h-9 shrink-0 nomus-sidebar border-b border-[var(--border-subtle)] flex items-center justify-between pl-3.5 pr-[144px] axiar-titlebar-drag select-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AxiarEmblem className="w-[18px] h-[18px]" />
            <span className="font-display text-[11px] font-semibold tracking-[0.22em] text-[var(--text-primary)] shrink-0">
              AXIAR
            </span>
            {engine.currentTrack ? (
              <span className="text-[11px] text-[var(--text-muted)] truncate">
                · {engine.currentTrack.title} — {engine.currentTrack.artist}
              </span>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)] truncate">
                · Studio Audio Engine
              </span>
            )}
          </div>
        </div>
      )}

      <div className="relative z-10 flex flex-1 min-h-0 overflow-hidden">
        <Sidebar
          activeView={activeView}
          onNavigate={setActiveView}
          user={user}
          localProfile={localProfile}
          isHost={isHost}
          authLoading={authLoading}
          onSignIn={handleOpenLogin}
          onSignOut={handleSignOutClick}
          communityCount={publishedTracks.length}
          likedCount={likedIds.size}
          onlineCount={realtime.onlineCount}
          playlists={playlists}
          onSelectPlaylist={handleSelectSidebarPlaylist}
          isInstallable={pwa.isInstallable}
          isInstalled={pwa.isInstalled}
          onQuickInstall={handleQuickInstall}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <TopBar
            activeView={activeView}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onNavigate={setActiveView}
            user={user}
            localProfile={localProfile}
            isHost={isHost}
            onOpenLogin={handleOpenLogin}
            unreadNotifications={notifications.unreadCount}
            notificationsOpen={notificationsOpen}
            onToggleNotifications={handleToggleNotifications}
            onlineCount={realtime.onlineCount}
            onOpenListenAlong={() => setActiveView('connect')}
          />

          <NotificationCenter
            open={notificationsOpen}
            onClose={handleCloseNotifications}
            controller={notifications}
            onNavigate={setActiveView}
          />

          <main ref={mainRef} className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-6 pb-32 lg:pb-8">
            <div className="max-w-7xl mx-auto">
              {desktopUpdate?.status === 'ready' && !updateBannerDismissed && (
                <div className="mb-5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                      New AXIAR Update Ready (v{desktopUpdate.latestVersion || desktopUpdate.currentVersion})
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Downloaded automatically in the background — apply instantly without reinstalling.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleApplyDesktopUpdate()}
                      className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold cursor-pointer"
                    >
                      Update &amp; Reload
                    </button>
                    <button
                      type="button"
                      onClick={() => setUpdateBannerDismissed(true)}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Later
                    </button>
                  </div>
                </div>
              )}
              <div key={activeView} className="axiar-view-enter">
                <Suspense fallback={<ViewLoadingFallback />}>
                  {(activeView === 'discover' || activeView === 'community') && (
                    <DiscoverView
                      mode={activeView}
                      user={user}
                      localProfile={localProfile}
                      allTracks={allTracks}
                      cloudTracks={publishedTracks}
                      hostPlaylists={hostPlaylists}
                      filteredTracks={filteredTracks}
                      featuredTrack={featuredTrack}
                      selectedGenre={selectedGenre}
                      onSelectGenre={setSelectedGenre}
                      searchQuery={searchQuery}
                      currentTrack={engine.currentTrack}
                      isPlaying={engine.isPlaying}
                      likedIds={likedIds}
                      offlineTrackIds={offlineTrackIds}
                      downloadingTrackIds={downloadingTrackIds}
                      playlists={playlists}
                      isAdmin={isHost}
                      cloudLoading={cloudLoading}
                      onPlayTrack={handlePlayTrack}
                      onToggleLike={(t) => void handleToggleLike(t)}
                      onToggleDownload={(t) => void handleToggleDownload(t)}
                      onAddToQueue={handleAddToQueue}
                      onAddToPlaylist={(pl, t) => void handleAddToPlaylist(pl, t)}
                      onDeleteTrack={(t) => void handleDeleteTrack(t)}
                      onDeleteHostPlaylist={(id) => void handleDeleteHostPlaylist(id)}
                      onOpenUpload={() => {
                        if (isHost) setActiveView('upload');
                      }}
                      spotify={spotify}
                      theme={theme}
                      preferredLanguages={preferredLanguages}
                      onOpenLanguagePicker={() => setLanguageModalOpen(true)}
                      onOpenThemes={() => setActiveView('settings')}
                      onNewSuggestions={handleNewSuggestions}
                      onToast={showToast}
                      onOpenAlbum={handleOpenAlbum}
                      onOpenAlbumsView={() => setActiveView('albums')}
                      onOpenSpotifySync={() => {
                        setLibraryPreferredTab('external');
                        setActiveView('library');
                      }}
                      onSaveCuratedPlaylist={handleSaveCuratedPlaylist}
                    />
                  )}

                  {activeView === 'search' && (
                    <SearchView
                      query={searchQuery}
                      onQueryChange={setSearchQuery}
                      localTracks={allTracks}
                      currentTrack={engine.currentTrack}
                      isPlaying={engine.isPlaying}
                      likedIds={likedIds}
                      offlineTrackIds={offlineTrackIds}
                      downloadingTrackIds={downloadingTrackIds}
                      playlists={playlists}
                      externalPlaylists={[
                        ...hostPlaylists,
                        ...spotify.importedPlaylists,
                        ...externalPlaylists,
                      ]}
                      spotifyConnected={spotify.connected}
                      preferredLanguages={preferredLanguages}
                      seedArtists={spotify.topArtists.map((a) => a.name)}
                      userName={user?.displayName || localProfile?.displayName || null}
                      onOpenLanguagePicker={handleOpenLanguagePicker}
                      onOpenAlbum={(album) => handleOpenAlbum(album.title, album.artist)}
                      onPlayTrack={handlePlayTrack}
                      onToggleLike={(t) => void handleToggleLike(t)}
                      onToggleDownload={(t) => void handleToggleDownload(t)}
                      onAddToQueue={handleAddToQueue}
                      onAddToPlaylist={(pl, t) => void handleAddToPlaylist(pl, t)}
                    />
                  )}

                  {activeView === 'albums' && (
                    <AlbumsView
                      allTracks={allTracks}
                      hostPlaylists={hostPlaylists}
                      externalPlaylists={externalPlaylists}
                      spotify={spotify}
                      currentTrack={engine.currentTrack}
                      isPlaying={engine.isPlaying}
                      likedIds={likedIds}
                      offlineTrackIds={offlineTrackIds}
                      downloadingTrackIds={downloadingTrackIds}
                      playlists={playlists}
                      preferredLanguages={preferredLanguages}
                      initialFocusAlbum={focusAlbum}
                      onConsumeFocusAlbum={() => setFocusAlbum(null)}
                      onPlayTrack={handlePlayTrack}
                      onToggleLike={(t) => void handleToggleLike(t)}
                      onToggleDownload={(t) => void handleToggleDownload(t)}
                      onAddToQueue={handleAddToQueue}
                      onAddToPlaylist={(pl, t) => void handleAddToPlaylist(pl, t)}
                      onToast={showToast}
                    />
                  )}

                  {activeView === 'analytics' && (
                    <AnalyticsView
                      analytics={analytics}
                      allTracks={allTracks}
                      userName={
                        user
                          ? getUserFirstName(user)
                          : localProfile
                            ? localProfile.displayName.split(/\s+/)[0]
                            : 'Listener'
                      }
                      onPlayTrack={handlePlayTrack}
                    />
                  )}

                  {activeView === 'connect' && (
                    <ConnectView
                      user={user}
                      localProfile={localProfile}
                      isHost={isHost}
                      currentTrack={engine.currentTrack}
                      realtime={realtime}
                      onSignIn={() => setLoginModalOpen(true)}
                      onLocalSignIn={handleLocalSignIn}
                      onPlaySharedTrack={(track, startAtSec) =>
                        handlePlayTrack(track, [track, ...allTracks], startAtSec)
                      }
                      onToast={showToast}
                    />
                  )}

                  {activeView === 'upload' && isHost && (
                    <UploadView
                      user={user}
                      hostPlaylists={hostPlaylists}
                      onSignIn={() => setLoginModalOpen(true)}
                      onPlayLocalTrack={handlePlayLocalTrack}
                      onPlayTrack={handlePlayTrack}
                      onCloudUploadComplete={handleCloudUploadComplete}
                      onPublishHostPlaylist={handlePublishHostPlaylist}
                      onDeleteHostPlaylist={handleDeleteHostPlaylist}
                    />
                  )}

                  {activeView === 'host-pulse' && isHost && (
                    <HostMonitorView
                      isHost={isHost}
                      connected={realtime.connected}
                      snapshot={realtime.hostListeners}
                      onRefresh={realtime.refreshHostListeners}
                      onListenAlong={(track, startAtSec, listenerName) => {
                        handlePlayTrack(track, [track, ...allTracks], startAtSec);
                        showToast(`Listening along live with ${listenerName}: "${track.title}"`);
                      }}
                    />
                  )}

                  {activeView === 'library' && (
                    <LibraryView
                      user={user}
                      localProfile={localProfile}
                      allTracks={allTracks}
                      likedIds={likedIds}
                      offlineEntries={offlineEntries}
                      offlineTrackIds={offlineTrackIds}
                      downloadingTrackIds={downloadingTrackIds}
                      playlists={playlists}
                      hostPlaylists={hostPlaylists}
                      externalPlaylists={externalPlaylists}
                      selectedPlaylistId={selectedPlaylistId}
                      preferredTab={libraryPreferredTab}
                      onConsumePreferredTab={() => setLibraryPreferredTab(null)}
                      onSelectPlaylist={setSelectedPlaylistId}
                      currentTrack={engine.currentTrack}
                      isPlaying={engine.isPlaying}
                      isAdmin={isHost}
                      onSignIn={() => setLoginModalOpen(true)}
                      onPlayTrack={handlePlayTrack}
                      onToggleLike={(t) => void handleToggleLike(t)}
                      onToggleDownload={(t) => void handleToggleDownload(t)}
                      onRemoveOfflineTrack={(t) => void handleRemoveOfflineTrack(t)}
                      onAddToQueue={handleAddToQueue}
                      onAddToPlaylist={(pl, t) => void handleAddToPlaylist(pl, t)}
                      onRemoveFromPlaylist={handleRemoveFromPlaylist}
                      onRenamePlaylist={handleRenamePlaylist}
                      onDeleteTrack={(t) => void handleDeleteTrack(t)}
                      onCreatePlaylist={handleCreatePlaylist}
                      onDeletePlaylist={handleDeletePlaylist}
                      onImportExternalPlaylist={handleImportExternalPlaylist}
                      onRemoveExternalPlaylist={handleRemoveExternalPlaylist}
                      onShareExternalPlaylist={(_link, title) =>
                        showToast(`AXIAR share link copied for "${title}"`)
                      }
                      onOpenUpload={() => {
                        if (isHost) setActiveView('upload');
                      }}
                      spotify={spotify}
                    />
                  )}

                  {activeView === 'settings' && (
                    <SettingsView
                      theme={theme}
                      onChangeTheme={handleChangeTheme}
                      themeCustomization={themeCustomization}
                      onChangeThemeCustomization={setThemeCustomization}
                      fpsTarget={fpsTarget}
                      onChangeFpsTarget={handleChangeFpsTarget}
                      qualityTier={qualityTier}
                      onChangeQualityTier={handleChangeQualityTier}
                      hapticsEnabled={hapticsEnabled}
                      onToggleHaptics={handleToggleHaptics}
                      beatFxEnabled={beatFxEnabled}
                      onToggleBeatFx={handleToggleBeatFx}
                      preferredLanguages={preferredLanguages}
                      onChangePreferredLanguages={(langs) =>
                        handleChangePreferredLanguages(langs, true)
                      }
                      discord={discord}
                      spotify={spotify}
                      onClearSpotifyData={handleClearSpotifyData}
                      currentTrack={engine.currentTrack}
                      currentTime={engine.currentTime}
                      duration={engine.duration}
                      widgetOpen={widgetOpen}
                      widgetMode={widgetMode}
                      widgetTransparent={widgetTransparent}
                      widgetAlwaysOnTop={widgetAlwaysOnTop}
                      pipSupported={pip.pipSupported}
                      pipActive={pip.pipActive}
                      onToggleWidgetOpen={() => setWidgetOpen((p) => !p)}
                      onChangeWidgetMode={setWidgetMode}
                      onToggleWidgetTransparent={() => setWidgetTransparent((p) => !p)}
                      onToggleWidgetAlwaysOnTop={() => setWidgetAlwaysOnTop((p) => !p)}
                      onPopOutOSWidget={() => void handlePopOutOSWidget()}
                      onOpenAbout={() => setActiveView('about')}
                      onOpenHelp={() => setActiveView('help')}
                      desktopUpdate={desktopUpdate}
                      onCheckDesktopUpdates={() => void handleCheckDesktopUpdates()}
                      onApplyDesktopUpdate={() => void handleApplyDesktopUpdate()}
                      soundSettings={engine.soundSettings}
                      onOpenSoundEnhancer={() => setSoundEnhancerOpen(true)}
                      onApplySoundPreset={(presetId) => {
                        engine.applySoundPreset(presetId);
                        showToast(
                          presetId === 'off'
                            ? 'Sound Enhancement bypassed (Original Audio)'
                            : `Sound preset active: ${getActivePresetLabel({
                                ...engine.soundSettings,
                                enabled: true,
                                preset: presetId,
                              })}`
                        );
                      }}
                      onOpenCarMode={() => setCarModeOpen(true)}
                      carWakeLockEnabled={carWakeLockEnabled}
                      onToggleCarWakeLock={handleToggleCarWakeLock}
                      pwaInstallable={pwa.isInstallable}
                      pwaInstalled={pwa.isInstalled}
                      pwaIsIOS={pwa.isIOS}
                      onInstallPwa={pwa.install}
                      offlineCount={offlineEntries.length}
                      desktopNotifsEnabled={desktopNotifsEnabled}
                      onToggleDesktopNotifs={handleToggleDesktopNotifs}
                      onTestDesktopNotif={handleTestDesktopNotif}
                    />
                  )}

                  {activeView === 'help' && (
                    <HelpView
                      onNavigate={setActiveView}
                      onOpenLogin={() => setLoginModalOpen(true)}
                      onOpenSoundEnhancer={() => setSoundEnhancerOpen(true)}
                      onOpenSpotifySync={() => {
                        setLibraryPreferredTab('external');
                        setActiveView('library');
                      }}
                    />
                  )}

                  {activeView === 'install' && (
                    <InstallView
                      isInstallable={pwa.isInstallable}
                      isInstalled={pwa.isInstalled}
                      isIOS={pwa.isIOS}
                      platform={pwa.platform}
                      onInstall={pwa.install}
                      fpsTarget={fpsTarget}
                      onChangeFpsTarget={handleChangeFpsTarget}
                      analyser={engine.analyser}
                      isPlaying={engine.isPlaying}
                    />
                  )}

                  {activeView === 'about' && <AboutView />}
                </Suspense>
              </div>
            </div>
          </main>
        </div>

        {/* Desktop Spotify-Style Docked Right Sidebar (Queue & Recently Played) */}
        <QueueDrawer
          variant="docked"
          open={queueOpen}
          queue={engine.queue}
          queueIndex={engine.queueIndex}
          recentlyPlayed={recentlyPlayed}
          onClose={handleCloseQueue}
          onPlayFromQueue={handlePlayFromQueue}
          onPlayRecent={handlePlayRecent}
          onRemoveAt={engine.removeFromQueue}
          onClearQueue={engine.clearQueue}
        />
      </div>

      {/* Persistent Player Dock (Desktop) + Compact Thumb-Zone Mini-Player & Bottom Nav (Mobile) */}
      <PlayerDock
        currentTrack={engine.currentTrack}
        isPlaying={engine.isPlaying}
        isBuffering={engine.isBuffering}
        currentTime={engine.currentTime}
        duration={engine.duration}
        volume={engine.volume}
        isMuted={engine.isMuted}
        shuffle={engine.shuffle}
        repeat={engine.repeat}
        fpsTarget={fpsTarget}
        qualityTier={qualityTier}
        beatFxEnabled={beatFxEnabled}
        analyser={engine.analyser}
        isLiked={engine.currentTrack ? likedIds.has(engine.currentTrack.id) : false}
        isDownloaded={engine.currentTrack ? offlineTrackIds.has(engine.currentTrack.id) : false}
        isDownloading={engine.currentTrack ? downloadingTrackIds.has(engine.currentTrack.id) : false}
        isHost={isHost}
        activeView={activeView}
        queueOpen={queueOpen}
        lyricsOpen={lyricsOpen}
        widgetOpen={widgetOpen || pip.pipActive}
        soundActive={engine.soundSettings.enabled}
        soundLabel={activeSoundLabel}
        playbackError={engine.playbackError}
        onTogglePlay={handleTogglePlaySafe}
        onNext={() => void engine.nextTrack()}
        onPrev={() => void engine.prevTrack()}
        onSeek={engine.seekTo}
        onVolumeChange={engine.setVolume}
        onToggleMute={engine.toggleMute}
        onToggleShuffle={engine.toggleShuffle}
        onCycleRepeat={engine.cycleRepeat}
        onToggleFps={() => handleChangeFpsTarget(fpsTarget === 60 ? 120 : 60)}
        onToggleLike={(t) => void handleToggleLike(t)}
        onToggleDownload={(t) => void handleToggleDownload(t)}
        onToggleQueue={() => setQueueOpen((prev) => !prev)}
        onToggleLyrics={() => setLyricsOpen((prev) => !prev)}
        onToggleWidget={() => {
          if (pip.pipActive) {
            pip.closePiP();
          } else {
            setWidgetOpen((prev) => !prev);
          }
        }}
        onOpenSoundEnhancer={() => setSoundEnhancerOpen(true)}
        onOpenCarMode={() => setCarModeOpen(true)}
        onOpenNowPlaying={() => setNowPlayingOpen(true)}
        onNavigate={setActiveView}
        guestRemainingLabel={guestRemainingLabel}
        onOpenLogin={handleOpenLogin}
        sleepTimerLabel={sleepTimerLabel}
      />

      {/* Immersive Full-Screen Now Playing Stage (mounted only when open to eliminate idle playback-tick work) */}
      {nowPlayingOpen && (
        <Suspense fallback={null}>
          <NowPlayingSheet
            open={nowPlayingOpen}
            track={engine.currentTrack}
            isPlaying={engine.isPlaying}
            isBuffering={engine.isBuffering}
            currentTime={engine.currentTime}
            duration={engine.duration}
            volume={engine.volume}
            isMuted={engine.isMuted}
            shuffle={engine.shuffle}
            repeat={engine.repeat}
            fpsTarget={fpsTarget}
            qualityTier={qualityTier}
            analyser={engine.analyser}
            isLiked={engine.currentTrack ? likedIds.has(engine.currentTrack.id) : false}
            isDownloaded={engine.currentTrack ? offlineTrackIds.has(engine.currentTrack.id) : false}
            isDownloading={engine.currentTrack ? downloadingTrackIds.has(engine.currentTrack.id) : false}
            playlists={playlists}
            queue={engine.queue}
            queueIndex={engine.queueIndex}
            lyrics={lyrics}
            playbackError={engine.playbackError}
            soundActive={engine.soundSettings.enabled}
            soundLabel={activeSoundLabel}
            onClose={() => setNowPlayingOpen(false)}
            onTogglePlay={() => void engine.togglePlayPause()}
            onNext={() => void engine.nextTrack()}
            onPrev={() => void engine.prevTrack()}
            onSeek={engine.seekTo}
            onVolumeChange={engine.setVolume}
            onToggleMute={engine.toggleMute}
            onToggleShuffle={engine.toggleShuffle}
            onCycleRepeat={engine.cycleRepeat}
            onChangeFpsTarget={handleChangeFpsTarget}
            onToggleLike={(t) => void handleToggleLike(t)}
            onToggleDownload={(t) => void handleToggleDownload(t)}
            onAddToPlaylist={(pl, t) => void handleAddToPlaylist(pl, t)}
            onPlayFromQueue={handlePlayFromQueue}
            onOpenLyrics={() => {
              setLyricsOpen(true);
              setLyricsFullScreen(true);
            }}
            onOpenSoundEnhancer={() => setSoundEnhancerOpen(true)}
            onOpenCarMode={() => setCarModeOpen(true)}
            onOpenAlbum={handleOpenAlbum}
          />
        </Suspense>
      )}

      {/* Distraction-Free Android Auto / Car Mode Dashboard */}
      {carModeOpen && (
        <Suspense fallback={null}>
          <CarModeOverlay
            open={carModeOpen}
            currentTrack={engine.currentTrack}
            isPlaying={engine.isPlaying}
            isBuffering={engine.isBuffering}
            currentTime={engine.currentTime}
            duration={engine.duration}
            isLiked={engine.currentTrack ? likedIds.has(engine.currentTrack.id) : false}
            isOnline={isOnline}
            wakeLockEnabled={carWakeLockEnabled}
            soundLabel={activeSoundLabel}
            soundActive={engine.soundSettings.enabled}
            likedTracks={likedTracksList}
            offlineTracks={offlineTracksList}
            queue={engine.queue}
            drivingMixes={carDrivingMixes}
            onClose={() => setCarModeOpen(false)}
            onTogglePlay={() => void engine.togglePlayPause()}
            onNext={() => void engine.nextTrack()}
            onPrev={() => void engine.prevTrack()}
            onSeek={engine.seekTo}
            onToggleLike={(t) => void handleToggleLike(t)}
            onPlayTrack={(t, list) => handlePlayTrack(t, list || allTracks)}
            onToggleWakeLock={handleToggleCarWakeLock}
            onVoiceQuery={handleVoiceQuery}
            onOpenSoundEnhancer={() => setSoundEnhancerOpen(true)}
          />
        </Suspense>
      )}

      {/* Dolby Atmos / Spatial 3D / 10-Band Studio EQ Modal */}
      {soundEnhancerOpen && (
        <Suspense fallback={null}>
          <SoundEnhancerModal
            open={soundEnhancerOpen}
            settings={engine.soundSettings}
            dspLiveActive={engine.dspLiveActive}
            isYoutubeStream={engine.currentTrack?.audioType === 'youtube'}
            onClose={() => setSoundEnhancerOpen(false)}
            onChangeSettings={engine.setSoundSettings}
            onApplyPreset={engine.applySoundPreset}
            onReset={engine.resetSoundSettings}
          />
        </Suspense>
      )}

      {/* Real-Time Synchronized Lyrics Panel & Full-Screen Mode */}
      {lyricsOpen && (
        <Suspense fallback={null}>
          <LyricsModal
            open={lyricsOpen}
            fullScreen={lyricsFullScreen}
            onToggleFullScreen={() => setLyricsFullScreen((prev) => !prev)}
            onClose={() => {
              setLyricsOpen(false);
              setLyricsFullScreen(false);
            }}
            track={engine.currentTrack}
            lyrics={lyrics}
            isPlaying={engine.isPlaying}
            currentTime={engine.currentTime}
            duration={engine.duration}
            onTogglePlay={() => void engine.togglePlayPause()}
            onNext={() => void engine.nextTrack()}
            onPrev={() => void engine.prevTrack()}
            onSeek={engine.seekTo}
          />
        </Suspense>
      )}

      {/* Movable, Resizable, Theme-Synced Floating Desktop Widget */}
      {widgetOpen && !pip.pipActive && (
        <FloatingDesktopWidget
          open={true}
          track={engine.currentTrack}
          isPlaying={engine.isPlaying}
          currentTime={engine.currentTime}
          duration={engine.duration}
          theme={theme}
          mode={widgetMode}
          transparent={widgetTransparent}
          alwaysOnTop={widgetAlwaysOnTop}
          canPopOutPiP={pip.pipSupported}
          analyser={engine.analyser}
          fpsTarget={fpsTarget}
          isLiked={engine.currentTrack ? likedIds.has(engine.currentTrack.id) : false}
          volume={engine.volume}
          isMuted={engine.isMuted}
          onTogglePlay={() => void engine.togglePlayPause()}
          onNext={() => void engine.nextTrack()}
          onPrev={() => void engine.prevTrack()}
          onSeek={engine.seekTo}
          onToggleMode={() => setWidgetMode((m) => (m === 'compact' ? 'expanded' : 'compact'))}
          onToggleTransparent={() => setWidgetTransparent((p) => !p)}
          onToggleAlwaysOnTop={() => setWidgetAlwaysOnTop((p) => !p)}
          onToggleLike={(t) => void handleToggleLike(t)}
          onVolumeChange={engine.setVolume}
          onToggleMute={engine.toggleMute}
          onOpenLyrics={() => setLyricsOpen(true)}
          onOpenFullScreen={() => setNowPlayingOpen(true)}
          onPopOutOSWidget={() => void handlePopOutOSWidget()}
          onClose={() => setWidgetOpen(false)}
        />
      )}

      {/* Native OS Always-on-Top Document Picture-in-Picture Desktop Widget Portal */}
      {pip.pipActive &&
        pip.pipContainer &&
        createPortal(
          <DesktopWidgetSurface
            track={engine.currentTrack}
            isPlaying={engine.isPlaying}
            currentTime={engine.currentTime}
            duration={engine.duration}
            theme={theme}
            mode={widgetMode}
            transparent={widgetTransparent}
            alwaysOnTop={true}
            isStandaloneWindow={true}
            analyser={engine.analyser}
            fpsTarget={fpsTarget}
            isLiked={engine.currentTrack ? likedIds.has(engine.currentTrack.id) : false}
            volume={engine.volume}
            isMuted={engine.isMuted}
            onTogglePlay={() => void engine.togglePlayPause()}
            onNext={() => void engine.nextTrack()}
            onPrev={() => void engine.prevTrack()}
            onSeek={engine.seekTo}
            onToggleMode={() => setWidgetMode((m) => (m === 'compact' ? 'expanded' : 'compact'))}
            onToggleTransparent={() => setWidgetTransparent((p) => !p)}
            onToggleAlwaysOnTop={() => {}}
            onToggleLike={(t) => void handleToggleLike(t)}
            onVolumeChange={engine.setVolume}
            onToggleMute={engine.toggleMute}
            onClose={pip.closePiP}
          />,
          pip.pipContainer
        )}

      {/* Mobile / Tablet Up Next Queue & Recently Played Slide-Over Drawer */}
      <QueueDrawer
        variant="overlay"
        open={queueOpen}
        queue={engine.queue}
        queueIndex={engine.queueIndex}
        recentlyPlayed={recentlyPlayed}
        onClose={handleCloseQueue}
        onPlayFromQueue={handlePlayFromQueue}
        onPlayRecent={handlePlayRecent}
        onRemoveAt={engine.removeFromQueue}
        onClearQueue={engine.clearQueue}
      />

      {/* Branded AXIAR Login Screen Modal */}
      <LoginModal
        open={loginModalOpen}
        onClose={() => {
          cancelDesktopSignIn();
          setSigningIn(false);
          setDesktopAuthUrl(null);
          setLoginModalOpen(false);
          setLoginError(null);
          setLoginGateMessage(null);
        }}
        onSignIn={handleSignIn}
        onDirectDesktopSignIn={handleDirectDesktopSignIn}
        onLocalSignIn={handleLocalSignIn}
        signingIn={signingIn}
        error={loginError}
        gateMessage={loginGateMessage}
        desktopAuthUrl={desktopAuthUrl}
        onReopenDesktopAuth={() => {
          if (!desktopAuthUrl) return;
          if (window.axiarDesktop?.openExternalUrl) {
            void window.axiarDesktop.openExternalUrl(desktopAuthUrl);
          } else {
            window.open(desktopAuthUrl, '_blank', 'noopener,noreferrer');
          }
        }}
      />

      {/* First-Run & Editable Preferred Music Language Picker */}
      <LanguageOnboardingModal
        open={languageModalOpen}
        initialSelected={preferredLanguages}
        isFirstRun={!hasCompletedLanguageOnboarding()}
        onSave={(langs) => handleChangePreferredLanguages(langs, true)}
        onSkip={() => {
          markLanguageOnboardingDone();
          setLanguageModalOpen(false);
        }}
      />

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 flex items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] shadow-lg"
        >
          <WifiOff size={14} aria-hidden="true" />
          <span>Offline Mode — Cached tracks available</span>
        </div>
      )}

      {/* Spotify-Style Floating Right-Click Track Context Menu & Credits Modal */}
      <TrackContextMenu />

      {/* Subtle Action Toast */}
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="fixed bottom-28 lg:bottom-24 right-4 sm:right-6 z-40 rounded-lg nomus-surface border border-[var(--border-strong)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] shadow-xl max-w-md"
          >
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </TrackMenuProvider>
  );
}

export default function App() {
  if (isDesktopAuthHandoffUrl()) {
    return (
      <ErrorBoundary>
        <MotionConfig reducedMotion="user">
          <DesktopAuthHandoff />
        </MotionConfig>
      </ErrorBoundary>
    );
  }

  if (isStandaloneWidgetUrl()) {
    return (
      <ErrorBoundary>
        <MotionConfig reducedMotion="user">
          <StandaloneWidgetApp />
        </MotionConfig>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <NomusApp />
      </MotionConfig>
    </ErrorBoundary>
  );
}
