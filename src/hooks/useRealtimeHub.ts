import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AppNotification,
  ChatMessage,
  FeedbackEntry,
  HostListenersSnapshot,
  ListenerPresence,
  ListenerPresenceTrack,
  QualityTier,
  ThemeId,
} from '../types/music';
import { getApiBaseOrigin, resolveApiUrl } from '../utils/apiBase';
import {
  publishLivePresenceFirestore,
  removeLivePresenceFirestore,
  subscribeLivePresenceFirestore,
} from '../services/presenceService';

export type RealtimeHubEvent =
  | { type: 'chat:public'; message: ChatMessage }
  | { type: 'chat:private'; message: ChatMessage }
  | { type: 'feedback:new'; entry: FeedbackEntry }
  | { type: 'feedback:updated'; entry: FeedbackEntry }
  | { type: 'notification:new'; notification: AppNotification }
  | { type: 'host:listeners'; snapshot: HostListenersSnapshot };

export type RealtimeEventListener = (event: RealtimeHubEvent) => void;

export interface PresenceReportPayload {
  displayName?: string;
  accountType?: 'google' | 'local' | 'guest';
  platform?: 'windows-exe' | 'web-desktop' | 'mobile';
  theme?: ThemeId;
  qualityTier?: QualityTier;
  languages?: string[];
  isPlaying?: boolean;
  currentTrack?: ListenerPresenceTrack | null;
}

export interface RealtimeHubController {
  connected: boolean;
  onlineCount: number;
  liveListeners: ListenerPresence[];
  hostListeners: HostListenersSnapshot | null;
  subscribe: (listener: RealtimeEventListener) => () => void;
  sendPresence: (payload: PresenceReportPayload) => void;
  refreshHostListeners: () => Promise<HostListenersSnapshot | null>;
}

const CLOUD_WS_ORIGIN =
  'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

function buildWebSocketUrl(): string {
  const apiBase = getApiBaseOrigin();
  if (apiBase) {
    return `${apiBase.replace(/^http/i, 'ws')}/ws/axiar`;
  }
  if (typeof window === 'undefined') {
    return 'ws://127.0.0.1:3000/ws/axiar';
  }
  if (window.axiarDesktop?.isElectron) {
    return `${CLOUD_WS_ORIGIN.replace(/^http/i, 'ws')}/ws/axiar`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/axiar`;
}

function mergePresenceLists(
  wsListeners: ListenerPresence[],
  cloudListeners: ListenerPresence[]
): ListenerPresence[] {
  const byKey = new Map<string, ListenerPresence>();

  // Put cloud Firestore listeners first (they carry exact Listen Along timestamps)
  for (const item of cloudListeners) {
    const key = item.uid ? `uid:${item.uid}` : item.sessionId;
    byKey.set(key, item);
  }

  // Merge WS listeners, enriching email for Host view when same uid exists
  for (const item of wsListeners) {
    const key = item.uid ? `uid:${item.uid}` : item.sessionId;
    const existing = byKey.get(key);
    if (existing) {
      byKey.set(key, {
        ...existing,
        email: item.email || existing.email,
        connectedAtMs: Math.min(existing.connectedAtMs, item.connectedAtMs || existing.connectedAtMs),
        lastActiveMs: Math.max(existing.lastActiveMs, item.lastActiveMs || existing.lastActiveMs),
        isPlaying: existing.isPlaying || item.isPlaying,
        currentTrack: existing.currentTrack || item.currentTrack,
      });
    } else {
      byKey.set(key, item);
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
    return b.lastActiveMs - a.lastActiveMs;
  });
}

export function useRealtimeHub(user: User | null, isHost = false): RealtimeHubController {
  const [wsConnected, setWsConnected] = useState(false);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [wsOnlineCount, setWsOnlineCount] = useState(1);
  const [wsHostListeners, setWsHostListeners] = useState<HostListenersSnapshot | null>(null);
  const [cloudListeners, setCloudListeners] = useState<ListenerPresence[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const userRef = useRef<User | null>(user);
  const isHostRef = useRef<boolean>(isHost);
  const prevUidRef = useRef<string | null>(null);
  const latestPresenceRef = useRef<PresenceReportPayload | null>(null);
  const lastCloudWriteKeyRef = useRef<string>('');
  const lastCloudWriteMsRef = useRef<number>(0);
  const listenersRef = useRef<Set<RealtimeEventListener>>(new Set());

  userRef.current = user;
  isHostRef.current = isHost;

  const subscribe = useCallback((listener: RealtimeEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const flushCloudPresence = useCallback((force = false) => {
    const activeUser = userRef.current;
    const payload = latestPresenceRef.current;
    if (!activeUser || !activeUser.emailVerified || !payload) return;

    const now = Date.now();
    const stateKey = [
      activeUser.uid,
      payload.displayName || '',
      payload.platform || 'web-desktop',
      payload.isPlaying ? '1' : '0',
      payload.currentTrack?.id || '',
      payload.currentTrack?.title || '',
      payload.theme || '',
      payload.qualityTier || '',
    ].join('|');

    const changed = stateKey !== lastCloudWriteKeyRef.current;
    const heartbeatDue = now - lastCloudWriteMsRef.current >= 45_000;
    if (!force && !changed && !heartbeatDue) return;

    lastCloudWriteKeyRef.current = stateKey;
    lastCloudWriteMsRef.current = now;

    void publishLivePresenceFirestore(activeUser, isHostRef.current, {
      displayName: payload.displayName || activeUser.displayName || 'AXIAR Listener',
      platform: payload.platform || 'web-desktop',
      theme: payload.theme || 'liquid-glass',
      qualityTier: payload.qualityTier || 'high',
      languages: payload.languages || ['hindi'],
      isPlaying: Boolean(payload.isPlaying),
      currentTrack: payload.currentTrack || null,
    });
  }, []);

  const flushPresence = useCallback(
    (ws: WebSocket | null) => {
      if (ws && ws.readyState === WebSocket.OPEN && latestPresenceRef.current) {
        try {
          ws.send(JSON.stringify({ type: 'presence', ...latestPresenceRef.current }));
        } catch {
          // Ignore transient WS send errors
        }
      }
      flushCloudPresence(false);
    },
    [flushCloudPresence]
  );

  const sendPresence = useCallback(
    (payload: PresenceReportPayload) => {
      latestPresenceRef.current = payload;
      flushPresence(wsRef.current);
    },
    [flushPresence]
  );

  // Global Firestore Live Presence Subscription (works identically on Windows PC .exe, Web & Mobile!)
  useEffect(() => {
    const unsub = subscribeLivePresenceFirestore(
      (list) => {
        setCloudListeners(list);
        setCloudConnected(true);
      },
      () => {
        setCloudConnected(false);
      }
    );
    return () => unsub();
  }, []);

  // Periodic 45-second Firestore presence heartbeat while signed in & tab open
  useEffect(() => {
    if (!user?.uid) {
      if (prevUidRef.current) {
        void removeLivePresenceFirestore(prevUidRef.current);
        prevUidRef.current = null;
      }
      return;
    }
    prevUidRef.current = user.uid;
    flushCloudPresence(true);

    const timer = window.setInterval(() => {
      flushCloudPresence(true);
    }, 45_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [user, isHost, flushCloudPresence]);

  const sendAuthToken = useCallback(
    async (ws: WebSocket | null, targetUser: User | null) => {
      if (!ws || ws.readyState !== WebSocket.OPEN || !targetUser) return;
      try {
        const idToken = await targetUser.getIdToken();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'auth', idToken }));
          flushPresence(ws);
        }
      } catch {
        // Ignore auth token lookup errors
      }
    },
    [flushPresence]
  );

  const refreshHostListeners = useCallback(async (): Promise<HostListenersSnapshot | null> => {
    const activeUser = userRef.current;
    if (!activeUser) return null;
    flushCloudPresence(true);
    try {
      const idToken = await activeUser.getIdToken();
      const res = await fetch(resolveApiUrl('/api/host/listeners'), {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as HostListenersSnapshot;
      if (data && Array.isArray(data.listeners)) {
        setWsHostListeners(data);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }, [flushCloudPresence]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active || typeof WebSocket === 'undefined') return;
      try {
        const ws = new WebSocket(buildWebSocketUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) {
            ws.close();
            return;
          }
          attempt = 0;
          setWsConnected(true);
          flushPresence(ws);
          void sendAuthToken(ws, userRef.current);

          if (pingTimer) window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          if (!active || typeof event.data !== 'string') return;
          try {
            const payload = JSON.parse(event.data) as {
              type?: string;
              onlineCount?: number;
              message?: ChatMessage;
              entry?: FeedbackEntry;
              notification?: AppNotification;
              snapshot?: HostListenersSnapshot;
            };

            if (typeof payload.onlineCount === 'number' && payload.onlineCount >= 1) {
              setWsOnlineCount(payload.onlineCount);
            }

            if (payload.type === 'host:listeners' && payload.snapshot) {
              setWsHostListeners(payload.snapshot);
              const ev: RealtimeHubEvent = {
                type: 'host:listeners',
                snapshot: payload.snapshot,
              };
              listenersRef.current.forEach((fn) => fn(ev));
            } else if (payload.type === 'chat:public' && payload.message) {
              const ev: RealtimeHubEvent = { type: 'chat:public', message: payload.message };
              listenersRef.current.forEach((fn) => fn(ev));
            } else if (payload.type === 'chat:private' && payload.message) {
              const ev: RealtimeHubEvent = { type: 'chat:private', message: payload.message };
              listenersRef.current.forEach((fn) => fn(ev));
            } else if (payload.type === 'feedback:new' && payload.entry) {
              const ev: RealtimeHubEvent = { type: 'feedback:new', entry: payload.entry };
              listenersRef.current.forEach((fn) => fn(ev));
            } else if (payload.type === 'feedback:updated' && payload.entry) {
              const ev: RealtimeHubEvent = { type: 'feedback:updated', entry: payload.entry };
              listenersRef.current.forEach((fn) => fn(ev));
            } else if (payload.type === 'notification:new' && payload.notification) {
              const ev: RealtimeHubEvent = {
                type: 'notification:new',
                notification: payload.notification,
              };
              listenersRef.current.forEach((fn) => fn(ev));
            }
          } catch {
            // Ignore malformed WS frames
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimer) {
            window.clearInterval(pingTimer);
            pingTimer = null;
          }
          if (!active) return;
          const delayMs = Math.min(12000, 1200 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delayMs);
        };

        ws.onerror = () => {
          // Handled cleanly by onclose reconnect loop
        };
      } catch {
        // Ignore constructor failures when offline
      }
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      try {
        wsRef.current?.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    };
  }, [sendAuthToken, flushPresence]);

  // Re-authenticate live WS whenever Firebase user signs in or switches
  useEffect(() => {
    if (user && wsRef.current?.readyState === WebSocket.OPEN) {
      void sendAuthToken(wsRef.current, user);
    } else if (!user) {
      setWsHostListeners(null);
    }
  }, [user, sendAuthToken]);

  const liveListeners = useMemo(
    () => mergePresenceLists(wsHostListeners?.listeners || [], cloudListeners),
    [wsHostListeners, cloudListeners]
  );

  const onlineCount = useMemo(
    () => Math.max(1, wsOnlineCount, liveListeners.length),
    [wsOnlineCount, liveListeners.length]
  );

  const hostListeners = useMemo<HostListenersSnapshot | null>(() => {
    if (!wsHostListeners && cloudListeners.length === 0) return null;
    const activeListeners = liveListeners.filter((l) => l.isPlaying && l.currentTrack).length;
    return {
      totalOnline: Math.max(onlineCount, liveListeners.length),
      activeListeners,
      listeners: liveListeners,
      updatedAtMs: Math.max(wsHostListeners?.updatedAtMs || 0, Date.now()),
    };
  }, [wsHostListeners, cloudListeners.length, liveListeners, onlineCount]);

  return {
    connected: wsConnected || cloudConnected,
    onlineCount,
    liveListeners,
    hostListeners,
    subscribe,
    sendPresence,
    refreshHostListeners,
  };
}
