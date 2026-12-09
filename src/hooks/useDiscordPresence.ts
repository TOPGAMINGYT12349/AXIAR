import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DiscordActivityPayload, DiscordUserProfile, FpsTarget, Track } from '../types/music';
import { buildDiscordListeningActivity } from '../utils/discordPresence';

export interface DiscordPresenceState {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  oauthConfigured: boolean;
  clientId: string | null;
  callbackUrl: string;
  connected: boolean;
  discordUser: DiscordUserProfile | null;
  connecting: boolean;
  pendingAuthUrl: string | null;
  ipcBridgeConnected: boolean;
  ipcReady: boolean;
  ipcUsername: string | null;
  checkingBridge: boolean;
  bridgeStatusNote: string | null;
  isDesktopApp: boolean;
  currentActivity: DiscordActivityPayload | null;
  error: string | null;
  connectDiscord: () => Promise<void>;
  cancelConnect: () => void;
  disconnectDiscord: () => Promise<void>;
  checkLocalBridge: (manual?: boolean) => Promise<boolean>;
  watchForBridge: () => void;
}

const LOCAL_BRIDGE_URL = 'http://127.0.0.1:64630';
const DISCORD_AUTH_CHANNEL = 'nomus_discord_auth_v1';
const BRIDGE_KNOWN_KEY = 'axiar_discord_bridge_known_v1';

function readBridgeKnownFlag(): boolean {
  try {
    return localStorage.getItem(BRIDGE_KNOWN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeBridgeKnownFlag(known: boolean): void {
  try {
    if (known) localStorage.setItem(BRIDGE_KNOWN_KEY, '1');
    else localStorage.removeItem(BRIDGE_KNOWN_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export function useDiscordPresence(params: {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  fpsTarget?: FpsTarget;
}): DiscordPresenceState {
  const { currentTrack, isPlaying, currentTime, duration, fpsTarget = 60 } = params;

  const isDesktopApp =
    typeof window !== 'undefined' && Boolean(window.axiarDesktop?.isElectron);

  const [enabled, setEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('nomus_discord_rpc_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [connected, setConnected] = useState(false);
  const [discordUser, setDiscordUser] = useState<DiscordUserProfile | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [pendingAuthUrl, setPendingAuthUrl] = useState<string | null>(null);
  const [ipcBridgeConnected, setIpcBridgeConnected] = useState(false);
  const [ipcReady, setIpcReady] = useState(false);
  const [ipcUsername, setIpcUsername] = useState<string | null>(null);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [bridgeStatusNote, setBridgeStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Security: Keep OAuth session bearer token strictly in React memory (never localStorage)
  const sessionTokenRef = useRef<string | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const lastSyncKeyRef = useRef<string>('');
  const lastSeekBucketRef = useRef<number>(0);
  const pollIntervalRef = useRef<number | null>(null);
  const pollTimeoutRef = useRef<number | null>(null);
  const popupRef = useRef<Window | null>(null);
  const awaitingBridgeRef = useRef<boolean>(false);

  useEffect(() => {
    clientIdRef.current = clientId;
  }, [clientId]);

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

  const completeDiscordAuth = useCallback(
    (sessionToken: string | null, user: DiscordUserProfile | null) => {
      stopPolling();
      sessionTokenRef.current = sessionToken;
      if (user) {
        setDiscordUser(user);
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
        // Ignore cross-origin close restrictions
      }
      popupRef.current = null;
    },
    [stopPolling]
  );

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    try {
      localStorage.setItem('nomus_discord_rpc_enabled', String(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const fetchServerStatus = useCallback(async () => {
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      return;
    }
    try {
      const headers: Record<string, string> = {};
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      const resp = await fetch('/api/discord/status', {
        headers,
        credentials: 'include',
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        oauthConfigured: boolean;
        clientId?: string | null;
        callbackUrl: string;
        connected: boolean;
        user: DiscordUserProfile | null;
      };
      setOauthConfigured(Boolean(data.oauthConfigured));
      setClientId(typeof data.clientId === 'string' && data.clientId ? data.clientId : null);
      setCallbackUrl(data.callbackUrl || `${window.location.origin}/api/discord/callback`);
      setConnected(Boolean(data.connected));
      setDiscordUser(data.user ?? null);
    } catch {
      // Ignore network errors while offline
    }
  }, []);

  const checkLocalBridge = useCallback(
    async (manual = false): Promise<boolean> => {
      if (manual) {
        setCheckingBridge(true);
        setBridgeStatusNote(null);
      }
      try {
        const resp = await fetch(`${LOCAL_BRIDGE_URL}/health`, {
          signal: AbortSignal.timeout(1500),
        });
        if (!resp.ok) {
          setIpcBridgeConnected(false);
          setIpcReady(false);
          setIpcUsername(null);
          if (!isDesktopApp) writeBridgeKnownFlag(false);
          if (manual) {
            setBridgeStatusNote(
              'Local bridge is not running on this PC yet. Run the 1-Click Auto-Start Bridge (.bat) below or use AXIAR Desktop (.exe) for automatic connection.'
            );
          }
          return false;
        }
        const data = (await resp.json()) as {
          ok?: boolean;
          ipcReady?: boolean;
          clientIdConfigured?: boolean;
          clientId?: string | null;
          username?: string | null;
        };
        const isUp = Boolean(data.ok);
        setIpcBridgeConnected(isUp);
        setIpcReady(Boolean(data.ipcReady));
        setIpcUsername(typeof data.username === 'string' && data.username ? data.username : null);
        if (isUp) {
          writeBridgeKnownFlag(true);
          awaitingBridgeRef.current = false;
          setBridgeStatusNote(
            data.ipcReady
              ? `Connected to Discord Desktop${data.username ? ` (@${data.username})` : ''}!`
              : 'Bridge connected! Open Discord Desktop app to show live listening activity.'
          );
        }
        if (typeof data.clientId === 'string' && data.clientId && !clientIdRef.current) {
          setClientId(data.clientId);
        }
        // If bridge is running without a Client ID yet and AXIAR server provided one, sync it automatically
        if (isUp && !data.clientIdConfigured && clientIdRef.current) {
          void fetch(`${LOCAL_BRIDGE_URL}/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId: clientIdRef.current }),
          }).catch(() => {});
        }
        return isUp;
      } catch {
        setIpcBridgeConnected(false);
        setIpcReady(false);
        setIpcUsername(null);
        if (!isDesktopApp) writeBridgeKnownFlag(false);
        if (manual) {
          setBridgeStatusNote(
            'Bridge not detected on 127.0.0.1:64630. Double-click "Start-AXIAR-Discord-Bridge.bat" once (auto-starts silently on Windows) or use AXIAR Desktop (.exe).'
          );
        }
        return false;
      } finally {
        if (manual) setCheckingBridge(false);
      }
    },
    [isDesktopApp]
  );

  // Called when a Web user clicks the 1-Click Auto-Start Bridge (.bat) button
  const watchForBridge = useCallback(() => {
    awaitingBridgeRef.current = true;
    setBridgeStatusNote(
      'Run the downloaded "Start-AXIAR-Discord-Bridge.bat" file — AXIAR will auto-connect as soon as it starts!'
    );
  }, []);

  // Load initial server status; ONLY auto-probe localhost:64630 when in AXIAR Desktop (.exe)
  // OR when the user previously connected the local bridge (eliminates browser ERR_CONNECTION_REFUSED spam!)
  useEffect(() => {
    void fetchServerStatus();

    if (isDesktopApp) {
      let attempts = 0;
      let retryTimer: number | null = null;
      const tryConnect = async () => {
        const ok = await checkLocalBridge(false);
        attempts += 1;
        if (!ok && attempts < 6) {
          retryTimer = window.setTimeout(() => void tryConnect(), 2500);
        }
      };
      void tryConnect();
      return () => {
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        stopPolling();
      };
    }

    if (readBridgeKnownFlag()) {
      void checkLocalBridge(false);
    }

    return () => {
      stopPolling();
    };
  }, [fetchServerStatus, checkLocalBridge, stopPolling, isDesktopApp]);

  // Auto-detect the bridge the instant the user returns to AXIAR after running the 1-Click .bat starter
  useEffect(() => {
    if (isDesktopApp) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && awaitingBridgeRef.current && !ipcBridgeConnected) {
        void checkLocalBridge(false);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [isDesktopApp, ipcBridgeConnected, checkLocalBridge]);

  // Keep health synced while the local bridge is active (faster when waiting for Discord Desktop handshake)
  useEffect(() => {
    if (!enabled) return;
    if (!ipcBridgeConnected) {
      if (!isDesktopApp) return;
      const retryInterval = window.setInterval(() => {
        void checkLocalBridge(false);
      }, 15_000);
      return () => window.clearInterval(retryInterval);
    }
    const intervalMs = ipcReady ? 25_000 : 6_000;
    const timer = window.setInterval(() => {
      void checkLocalBridge(false);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [enabled, ipcBridgeConnected, ipcReady, isDesktopApp, checkLocalBridge]);

  // Listen for Discord OAuth popup completion via postMessage AND BroadcastChannel
  useEffect(() => {
    const handleAuthPayload = (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return;
      const data = payload as {
        type?: string;
        sessionToken?: string;
        user?: DiscordUserProfile;
      };
      if (data.type === 'NOMUS_DISCORD_AUTH_SUCCESS') {
        completeDiscordAuth(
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
      handleAuthPayload(event.data);
    };

    window.addEventListener('message', onMessage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(DISCORD_AUTH_CHANNEL);
        channel.onmessage = (event: MessageEvent) => handleAuthPayload(event.data);
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('message', onMessage);
      channel?.close();
    };
  }, [completeDiscordAuth]);

  const cancelConnect = useCallback(() => {
    stopPolling();
    setConnecting(false);
    setPendingAuthUrl(null);
    setError(null);
    try {
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
    } catch {
      // Ignore
    }
    popupRef.current = null;
  }, [stopPolling]);

  const connectDiscord = useCallback(async () => {
    stopPolling();
    setError(null);
    setPendingAuthUrl(null);
    setConnecting(true);

    let popup: Window | null = null;
    try {
      popup = window.open(
        'about:blank',
        'nomus_discord_oauth',
        'width=560,height=720,menubar=no,toolbar=no,status=no'
      );
      if (popup) {
        popupRef.current = popup;
      }
    } catch {
      popup = null;
    }

    try {
      const resp = await fetch('/api/discord/auth-url', { credentials: 'include' });
      const data = (await resp.json()) as {
        url?: string;
        state?: string;
        error?: string;
        callbackUrl?: string;
      };
      if (!resp.ok || !data.url || !data.state) {
        try {
          popup?.close();
        } catch {
          // Ignore
        }
        popupRef.current = null;
        setError(
          data.error ||
            'Discord OAuth credentials are not configured yet on the server. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in Secrets.'
        );
        setConnecting(false);
        return;
      }

      if (data.callbackUrl) {
        setCallbackUrl(data.callbackUrl);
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
        setError(
          'Your browser blocked the Discord popup. Click "Open Discord Authorization" below to finish connecting.'
        );
      }

      const oauthState = data.state;
      const pollOnce = async () => {
        try {
          const pollResp = await fetch(
            `/api/discord/poll?state=${encodeURIComponent(oauthState)}`,
            { cache: 'no-store', credentials: 'include' }
          );
          if (!pollResp.ok) return;
          const pollData = (await pollResp.json()) as {
            status?: 'pending' | 'completed' | 'error' | 'expired' | 'invalid';
            sessionToken?: string;
            user?: DiscordUserProfile;
            error?: string;
          };

          if (pollData.status === 'completed' && pollData.user) {
            completeDiscordAuth(pollData.sessionToken ?? null, pollData.user);
          } else if (pollData.status === 'error') {
            stopPolling();
            setPendingAuthUrl(null);
            setConnecting(false);
            setError(pollData.error || 'Discord authorization failed.');
          } else if (pollData.status === 'expired' || pollData.status === 'invalid') {
            stopPolling();
            setPendingAuthUrl(null);
            setConnecting(false);
          }
        } catch {
          // Retry on next poll tick
        }
      };

      pollIntervalRef.current = window.setInterval(() => {
        void pollOnce();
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
      setError('Could not start Discord authorization right now.');
      setConnecting(false);
    }
  }, [completeDiscordAuth, stopPolling]);

  const disconnectDiscord = useCallback(async () => {
    stopPolling();
    try {
      const headers: Record<string, string> = {};
      if (sessionTokenRef.current) {
        headers.Authorization = `Bearer ${sessionTokenRef.current}`;
      }
      await fetch('/api/discord/disconnect', {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch {
      // Clear local state regardless
    }
    sessionTokenRef.current = null;
    setConnected(false);
    setDiscordUser(null);
    setPendingAuthUrl(null);
    setConnecting(false);
    setError(null);
  }, [stopPolling]);

  // Build exact current Discord activity payload
  const currentActivity = useMemo(
    () =>
      buildDiscordListeningActivity({
        enabled,
        track: currentTrack,
        isPlaying,
        currentTimeSec: currentTime,
        durationSec: duration,
        fpsTarget,
        originUrl: typeof window !== 'undefined' && window.location.protocol !== 'file:' ? window.location.origin : '',
      }),
    [enabled, currentTrack, isPlaying, Math.floor(currentTime / 5), duration, fpsTarget]
  );

  // Sync activity updates & clear activity when paused/stopped/disabled
  const pushPresence = useCallback(
    async (activity: DiscordActivityPayload | null) => {
      const payloadObj = activity
        ? { action: 'update', activity, clientId: clientIdRef.current || undefined }
        : { action: 'clear', activity: null, clientId: clientIdRef.current || undefined };
      const body = JSON.stringify(payloadObj);

      if (
        (sessionTokenRef.current || connected) &&
        typeof window !== 'undefined' &&
        window.location.protocol !== 'file:'
      ) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (sessionTokenRef.current) {
          headers.Authorization = `Bearer ${sessionTokenRef.current}`;
        }
        void fetch('/api/discord/presence', {
          method: 'POST',
          headers,
          credentials: 'include',
          body,
        }).catch(() => {});
      }

      if (ipcBridgeConnected) {
        void fetch(`${LOCAL_BRIDGE_URL}/presence`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
          .then(async (r) => {
            if (r.ok) {
              const d = (await r.json()) as { ipcReady?: boolean; username?: string | null };
              if (typeof d.ipcReady === 'boolean') setIpcReady(d.ipcReady);
              if (typeof d.username === 'string' && d.username) setIpcUsername(d.username);
            }
          })
          .catch(() => {
            setIpcBridgeConnected(false);
            setIpcReady(false);
            setIpcUsername(null);
          });
      }
    },
    [connected, ipcBridgeConnected]
  );

  useEffect(() => {
    const seekBucket = Math.floor(currentTime / 5);
    const bridgeTag = ipcBridgeConnected ? 'B1' : 'B0';
    const syncKey = currentActivity
      ? `${bridgeTag}|${currentActivity.details}|${currentActivity.state}|${seekBucket}`
      : `${bridgeTag}|CLEARED`;

    if (
      syncKey === lastSyncKeyRef.current &&
      Math.abs(seekBucket - lastSeekBucketRef.current) < 2
    ) {
      return;
    }
    lastSyncKeyRef.current = syncKey;
    lastSeekBucketRef.current = seekBucket;
    void pushPresence(currentActivity);
  }, [currentActivity, currentTime, ipcBridgeConnected, pushPresence]);

  // Clear Discord activity cleanly when window closes
  useEffect(() => {
    const onBeforeUnload = () => {
      if (ipcBridgeConnected && navigator.sendBeacon) {
        navigator.sendBeacon(
          `${LOCAL_BRIDGE_URL}/presence`,
          new Blob([JSON.stringify({ action: 'clear', activity: null })], {
            type: 'application/json',
          })
        );
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [ipcBridgeConnected]);

  return {
    enabled,
    setEnabled,
    oauthConfigured,
    clientId,
    callbackUrl,
    connected,
    discordUser,
    connecting,
    pendingAuthUrl,
    ipcBridgeConnected,
    ipcReady,
    ipcUsername,
    checkingBridge,
    bridgeStatusNote,
    isDesktopApp,
    currentActivity,
    error,
    connectDiscord,
    cancelConnect,
    disconnectDiscord,
    checkLocalBridge,
    watchForBridge,
  };
}
