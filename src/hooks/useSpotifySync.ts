import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ImportedExternalPlaylist,
  SpotifyArtistSummary,
  SpotifySavedAlbum,
  SpotifySyncSummary,
  SpotifyUserProfile,
  Track,
} from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import { sanitizeSpotifySyncSummary } from '../utils/stateSanitizer';

const SPOTIFY_SYNC_STORAGE_KEY = 'axiar_v7_spotify_sync';
const SPOTIFY_AUTO_FEED_KEY = 'axiar_v7_spotify_auto_feed';
const SPOTIFY_AUTH_CHANNEL = 'axiar_spotify_auth_v1';

function loadCachedSync(): SpotifySyncSummary | null {
  try {
    const raw = localStorage.getItem(SPOTIFY_SYNC_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeSpotifySyncSummary(JSON.parse(raw));
  } catch {
    return null;
  }
}

export interface SpotifySyncController {
  oauthConfigured: boolean;
  isDesktopApp: boolean;
  callbackUrl: string;
  connected: boolean;
  profile: SpotifyUserProfile | null;
  connecting: boolean;
  syncing: boolean;
  autoImportToFeed: boolean;
  setAutoImportToFeed: (next: boolean) => void;
  syncData: SpotifySyncSummary | null;
  importedFeedTracks: Track[];
  importedPlaylists: ImportedExternalPlaylist[];
  savedAlbums: SpotifySavedAlbum[];
  topArtists: SpotifyArtistSummary[];
  error: string | null;
  pendingAuthUrl: string | null;
  connectSpotify: () => Promise<void>;
  openDesktopSpotifyWindow: () => Promise<void>;
  syncSpotifyLibrary: () => Promise<SpotifySyncSummary | null>;
  importFromLinkOrProfile: (url: string) => Promise<ImportedExternalPlaylist[]>;
  disconnectSpotify: () => Promise<void>;
}

export function useSpotifySync(params: {
  onSynced?: (summary: { trackCount: number; playlistCount: number; sourceLabel: string }) => void;
}): SpotifySyncController {
  const { onSynced } = params;
  const isDesktopApp =
    typeof window !== 'undefined' && Boolean(window.axiarDesktop?.isElectron);
  const onSyncedRef = useRef(onSynced);
  useEffect(() => {
    onSyncedRef.current = onSynced;
  }, [onSynced]);

  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [connected, setConnected] = useState<boolean>(() =>
    Boolean(isDesktopApp && loadCachedSync()?.profile)
  );
  const [profile, setProfile] = useState<SpotifyUserProfile | null>(() => loadCachedSync()?.profile ?? null);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pendingAuthUrl, setPendingAuthUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncData, setSyncData] = useState<SpotifySyncSummary | null>(() => loadCachedSync());
  const [autoImportToFeed, setAutoImportToFeedState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SPOTIFY_AUTO_FEED_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  // Security: Spotify session bearer token stays strictly in memory (never localStorage)
  const sessionTokenRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<number | null>(null);
  const pollTimeoutRef = useRef<number | null>(null);
  const popupRef = useRef<Window | null>(null);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    if (pollTimeoutRef.current !== null) {
      window.clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  }, []);

  const setAutoImportToFeed = useCallback((next: boolean) => {
    setAutoImportToFeedState(next);
    try {
      localStorage.setItem(SPOTIFY_AUTO_FEED_KEY, String(next));
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    try {
      if (syncData) {
        localStorage.setItem(SPOTIFY_SYNC_STORAGE_KEY, JSON.stringify(syncData));
      } else {
        localStorage.removeItem(SPOTIFY_SYNC_STORAGE_KEY);
      }
    } catch {
      // Ignore storage limits
    }
  }, [syncData]);

  const syncSpotifyLibrary = useCallback(async (): Promise<SpotifySyncSummary | null> => {
    if (isDesktopApp && !oauthConfigured && !sessionTokenRef.current && window.axiarDesktop?.openSpotifyConnect) {
      await window.axiarDesktop.openSpotifyConnect();
      return null;
    }
    setSyncing(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      const resp = await fetch(resolveApiUrl('/api/spotify/sync'), {
        headers,
        credentials: 'include',
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sync?: SpotifySyncSummary;
        error?: string;
      };
      const cleanSync = sanitizeSpotifySyncSummary(data.sync);
      if (!resp.ok || !cleanSync) {
        setError(data.error || 'Could not sync Spotify library right now.');
        return null;
      }

      setSyncData(cleanSync);
      setProfile(cleanSync.profile);
      setConnected(true);

      const uniqueCount = new Set([
        ...cleanSync.likedTracks.map((t) => t.id),
        ...cleanSync.topTracks.map((t) => t.id),
        ...cleanSync.recentTracks.map((t) => t.id),
        ...cleanSync.playlists.flatMap((p) => (p.tracks || []).map((t) => t.id)),
      ]).size;

      onSyncedRef.current?.({
        trackCount: uniqueCount,
        playlistCount: cleanSync.playlists.length,
        sourceLabel: 'Spotify Account',
      });

      return cleanSync;
    } catch {
      setError('Network error while syncing Spotify.');
      return null;
    } finally {
      setSyncing(false);
    }
  }, [isDesktopApp, oauthConfigured]);

  const completeSpotifyAuth = useCallback(
    (sessionToken: string | null, user: SpotifyUserProfile | null) => {
      stopPolling();
      sessionTokenRef.current = sessionToken;
      if (user) {
        setProfile(user);
        setConnected(true);
      }
      setPendingAuthUrl(null);
      setConnecting(false);
      setError(null);
      try {
        if (popupRef.current && !popupRef.current.closed) {
          popupRef.current.close();
        }
      } catch {
        // Ignore
      }
      popupRef.current = null;
      // Automatically pull all liked songs, playlists & feed right after Spotify login!
      void syncSpotifyLibrary();
    },
    [stopPolling, syncSpotifyLibrary]
  );

  // Check Spotify status on mount
  useEffect(() => {
    let active = true;
    void fetch(resolveApiUrl('/api/spotify/status'), { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok || !active) return;
        const data = (await r.json()) as {
          oauthConfigured?: boolean;
          callbackUrl?: string;
          connected?: boolean;
          user?: SpotifyUserProfile | null;
        };
        if (!active) return;
        setOauthConfigured(Boolean(data.oauthConfigured));
        setCallbackUrl(data.callbackUrl || `${window.location.origin}/api/spotify/callback`);
        if (data.connected) {
          setConnected(true);
        } else if (!isDesktopApp) {
          setConnected(false);
        }
        if (data.user) setProfile(data.user);
      })
      .catch(() => {});

    return () => {
      active = false;
      stopPolling();
    };
  }, [isDesktopApp, stopPolling]);

  // Listen for OAuth popup completion via postMessage & BroadcastChannel
  useEffect(() => {
    const handlePayload = (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return;
      const data = payload as {
        type?: string;
        sessionToken?: string;
        user?: SpotifyUserProfile;
      };
      if (data.type === 'AXIAR_SPOTIFY_AUTH_SUCCESS') {
        completeSpotifyAuth(
          typeof data.sessionToken === 'string' ? data.sessionToken : null,
          data.user ?? null
        );
      }
    };

    const onMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }
      handlePayload(event.data);
    };

    window.addEventListener('message', onMessage);
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        ch = new BroadcastChannel(SPOTIFY_AUTH_CHANNEL);
        ch.onmessage = (e) => handlePayload(e.data);
      } catch {
        ch = null;
      }
    }

    return () => {
      window.removeEventListener('message', onMessage);
      ch?.close();
    };
  }, [completeSpotifyAuth]);

  const connectSpotify = useCallback(async () => {
    stopPolling();
    setError(null);
    setPendingAuthUrl(null);

    // On AXIAR PC Desktop (.exe), always open the built-in native Spotify Login & Auto-Sync window when OAuth secrets aren't set!
    if (isDesktopApp && !oauthConfigured && window.axiarDesktop?.openSpotifyConnect) {
      await window.axiarDesktop.openSpotifyConnect();
      return;
    }

    setConnecting(true);

    let popup: Window | null = null;
    try {
      popup = window.open(
        'about:blank',
        'axiar_spotify_oauth',
        'width=540,height=720,menubar=no,toolbar=no,status=no'
      );
      if (popup) popupRef.current = popup;
    } catch {
      popup = null;
    }

    try {
      const resp = await fetch(resolveApiUrl('/api/spotify/auth-url'), { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as {
        url?: string;
        state?: string;
        callbackUrl?: string;
        error?: string;
      };
      if (data.callbackUrl) setCallbackUrl(data.callbackUrl);

      if (!resp.ok || !data.url || !data.state) {
        try {
          popup?.close();
        } catch {
          // Ignore
        }
        popupRef.current = null;
        setError(
          data.error ||
            'Spotify OAuth secrets are not set yet. Use Instant Spotify / YouTube Music Link Sync below!'
        );
        setConnecting(false);
        return;
      }

      setPendingAuthUrl(data.url);
      if (popup && !popup.closed) {
        popup.location.href = data.url;
        try {
          popup.focus();
        } catch {
          // Ignore
        }
      } else {
        setError('Popup blocked by browser. Click "Open Spotify Login" below to finish connecting.');
      }

      const oauthState = data.state;
      pollIntervalRef.current = window.setInterval(async () => {
        try {
          const pollResp = await fetch(
            resolveApiUrl(`/api/spotify/poll?state=${encodeURIComponent(oauthState)}`),
            { cache: 'no-store', credentials: 'include' }
          );
          if (!pollResp.ok) return;
          const pollData = (await pollResp.json()) as {
            status?: string;
            sessionToken?: string;
            user?: SpotifyUserProfile;
            error?: string;
          };
          if (pollData.status === 'completed' && pollData.user) {
            completeSpotifyAuth(pollData.sessionToken ?? null, pollData.user);
          } else if (pollData.status === 'error') {
            stopPolling();
            setConnecting(false);
            setPendingAuthUrl(null);
            setError(pollData.error || 'Spotify authorization failed.');
          } else if (pollData.status === 'expired' || pollData.status === 'invalid') {
            stopPolling();
            setConnecting(false);
            setPendingAuthUrl(null);
          }
        } catch {
          // Retry next tick
        }
      }, 1200);

      pollTimeoutRef.current = window.setTimeout(() => {
        stopPolling();
        setConnecting(false);
        setPendingAuthUrl(null);
      }, 4 * 60 * 1000);
    } catch {
      try {
        popup?.close();
      } catch {
        // Ignore
      }
      popupRef.current = null;
      setError('Could not start Spotify connection.');
      setConnecting(false);
    }
  }, [completeSpotifyAuth, isDesktopApp, oauthConfigured, stopPolling]);

  const importFromLinkOrProfile = useCallback(
    async (rawUrl: string): Promise<ImportedExternalPlaylist[]> => {
      setSyncing(true);
      setError(null);
      try {
        const resp = await fetch(resolveApiUrl('/api/spotify/import-profile'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: rawUrl.trim() }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          playlists?: ImportedExternalPlaylist[];
          error?: string;
        };
        if (!resp.ok || !Array.isArray(data.playlists) || data.playlists.length === 0) {
          const msg = data.error || 'Could not import songs from that link.';
          setError(msg);
          throw new Error(msg);
        }

        const newPlaylists = data.playlists;
        const incomingTracks = newPlaylists.flatMap((p) => p.tracks);

        setSyncData((prev) => {
          const base: SpotifySyncSummary = prev || {
            profile: {
              id: 'quick_sync',
              displayName: 'Connected Feed',
              avatarUrl: newPlaylists[0]?.coverUrl || null,
            },
            likedTracks: [],
            topTracks: [],
            recentTracks: [],
            playlists: [],
            syncedAtMs: Date.now(),
          };
          const mergedPlaylists = [
            ...newPlaylists,
            ...base.playlists.filter((p) => !newPlaylists.some((n) => n.sourceUrl === p.sourceUrl)),
          ];
          const mergedLiked = [
            ...incomingTracks,
            ...base.likedTracks.filter((t) => !incomingTracks.some((n) => n.id === t.id)),
          ].slice(0, 120);

          return {
            ...base,
            likedTracks: mergedLiked,
            playlists: mergedPlaylists,
            syncedAtMs: Date.now(),
          };
        });

        const label =
          newPlaylists[0]?.source === 'youtube' ? 'YouTube Music' : 'Spotify';
        onSyncedRef.current?.({
          trackCount: incomingTracks.length,
          playlistCount: newPlaylists.length,
          sourceLabel: label,
        });

        return newPlaylists;
      } finally {
        setSyncing(false);
      }
    },
    []
  );

  const disconnectSpotify = useCallback(async () => {
    stopPolling();
    try {
      await window.axiarDesktop?.clearSpotifySession?.();
    } catch {
      // Ignore desktop session clear errors
    }
    try {
      const headers: Record<string, string> = {};
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      await fetch(resolveApiUrl('/api/spotify/disconnect'), {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch {
      // Clear local state anyway
    }
    sessionTokenRef.current = null;
    setConnected(false);
    setProfile(null);
    setSyncData(null);
    setPendingAuthUrl(null);
    setConnecting(false);
    setError(null);
  }, [stopPolling]);

  const openDesktopSpotifyWindow = useCallback(async () => {
    setError(null);
    if (window.axiarDesktop?.openSpotifyConnect) {
      await window.axiarDesktop.openSpotifyConnect();
    }
  }, []);

  // Receive directly captured tracks/playlists from AXIAR Desktop's built-in Spotify Connect window
  useEffect(() => {
    const desktop = window.axiarDesktop;
    if (!desktop?.onSpotifyCaptured) return;
    return desktop.onSpotifyCaptured((payload) => {
      if (!payload) return;
      if (Array.isArray(payload.tracks) && payload.tracks.length > 0) {
        const playlist: ImportedExternalPlaylist = {
          id: `sp_desk_${Date.now().toString(36)}`,
          source: 'spotify',
          sourceUrl: payload.url || 'https://open.spotify.com/',
          title: payload.title || 'Spotify Synced Playlist',
          coverUrl: payload.coverUrl || payload.tracks[0]?.coverUrl || '',
          tracks: payload.tracks,
          importedAtMs: Date.now(),
        };
        setConnected(true);
        setSyncData((prev) => {
          const base: SpotifySyncSummary = prev || {
            profile: {
              id: 'spotify_desktop',
              displayName: 'Spotify Desktop Sync',
              avatarUrl: playlist.coverUrl || null,
            },
            likedTracks: [],
            topTracks: [],
            recentTracks: [],
            playlists: [],
            syncedAtMs: Date.now(),
          };
          const mergedPlaylists = [
            playlist,
            ...base.playlists.filter((p) => p.title !== playlist.title && p.sourceUrl !== playlist.sourceUrl),
          ];
          const mergedLiked = [
            ...playlist.tracks,
            ...base.likedTracks.filter((t) => !playlist.tracks.some((n) => n.title === t.title && n.artist === t.artist)),
          ].slice(0, 150);
          return {
            ...base,
            likedTracks: mergedLiked,
            playlists: mergedPlaylists,
            syncedAtMs: Date.now(),
          };
        });
        onSyncedRef.current?.({
          trackCount: payload.tracks.length,
          playlistCount: 1,
          sourceLabel: 'Spotify Account',
        });
      } else if (payload.url) {
        void importFromLinkOrProfile(payload.url).catch(() => {});
      }
    });
  }, [importFromLinkOrProfile]);

  // Receive automatic FULL Spotify library sync (profile, Liked Songs, Top Tracks, Recently Played, ALL Playlists)
  useEffect(() => {
    const desktop = window.axiarDesktop;
    if (!desktop?.onSpotifyFullSync) return;
    return desktop.onSpotifyFullSync((summary) => {
      if (!summary || typeof summary !== 'object') return;
      const incomingLiked = Array.isArray(summary.likedTracks) ? summary.likedTracks : [];
      const incomingTop = Array.isArray(summary.topTracks) ? summary.topTracks : [];
      const incomingRecent = Array.isArray(summary.recentTracks) ? summary.recentTracks : [];
      const incomingPlaylists = Array.isArray(summary.playlists) ? summary.playlists : [];
      const incomingAlbums = Array.isArray(summary.savedAlbums) ? summary.savedAlbums : [];
      const incomingArtists = Array.isArray(summary.topArtists) ? summary.topArtists : [];

      setSyncData((prev) => ({
        profile: summary.profile || prev?.profile || {
          id: 'spotify_desktop',
          displayName: 'Spotify Account',
          avatarUrl: null,
        },
        likedTracks: incomingLiked.length > 0 ? incomingLiked : prev?.likedTracks || [],
        topTracks: incomingTop.length > 0 ? incomingTop : prev?.topTracks || [],
        recentTracks: incomingRecent.length > 0 ? incomingRecent : prev?.recentTracks || [],
        playlists: incomingPlaylists.length > 0 ? incomingPlaylists : prev?.playlists || [],
        savedAlbums: incomingAlbums.length > 0 ? incomingAlbums : prev?.savedAlbums || [],
        topArtists: incomingArtists.length > 0 ? incomingArtists : prev?.topArtists || [],
        syncedAtMs: summary.syncedAtMs || Date.now(),
      }));
      if (summary.profile) {
        setProfile(summary.profile);
      }
      setConnected(true);
      setConnecting(false);
      setSyncing(false);
      setError(null);

      const uniqueCount = new Set([
        ...incomingLiked.map((t) => t.id),
        ...incomingTop.map((t) => t.id),
        ...incomingRecent.map((t) => t.id),
        ...incomingPlaylists.flatMap((p) => (p.tracks || []).map((t) => t.id)),
        ...incomingAlbums.flatMap((a) => (a.tracks || []).map((t) => t.id)),
      ]).size;

      onSyncedRef.current?.({
        trackCount: uniqueCount,
        playlistCount: incomingPlaylists.length,
        sourceLabel: 'Spotify Account',
      });
    });
  }, []);

  const importedFeedTracks = useMemo(() => {
    if (!syncData || !autoImportToFeed) return [];
    const merged = new Map<string, Track>();
    for (const t of [
      ...(syncData.topTracks || []),
      ...(syncData.recentTracks || []),
      ...(syncData.likedTracks || []),
      ...(syncData.savedAlbums || []).flatMap((a) => a?.tracks || []),
      ...(syncData.playlists || []).flatMap((p) => p?.tracks || []),
    ]) {
      if (t?.id && !merged.has(t.id)) merged.set(t.id, t);
    }
    return Array.from(merged.values());
  }, [syncData, autoImportToFeed]);

  const importedPlaylists = useMemo(() => (Array.isArray(syncData?.playlists) ? syncData.playlists : []), [syncData]);
  const savedAlbums = useMemo(() => (Array.isArray(syncData?.savedAlbums) ? syncData.savedAlbums : []), [syncData]);
  const topArtists = useMemo(() => (Array.isArray(syncData?.topArtists) ? syncData.topArtists : []), [syncData]);

  return {
    oauthConfigured,
    isDesktopApp,
    callbackUrl,
    connected,
    profile,
    connecting,
    syncing,
    autoImportToFeed,
    setAutoImportToFeed,
    syncData,
    importedFeedTracks,
    importedPlaylists,
    savedAlbums,
    topArtists,
    error,
    pendingAuthUrl,
    connectSpotify,
    openDesktopSpotifyWindow,
    syncSpotifyLibrary,
    importFromLinkOrProfile,
    disconnectSpotify,
  };
}
