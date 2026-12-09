import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AlbumCollection,
  AppNotification,
  ChatMessage,
  ChatSharedTrack,
  FeedbackEntry,
  Genre,
  HostListenersSnapshot,
  ImportedExternalPlaylist,
  ListenerPresence,
  ListenerPresenceTrack,
  PrivateChatThreadSummary,
  SpotifyArtistSummary,
  SpotifySavedAlbum,
  SpotifySyncSummary,
  SpotifyUserProfile,
  Track,
} from '../src/types/music';
import { cleanExternalTrackMeta } from '../src/utils/externalPlaylist';
import {
  buildLanguageAwareSearchQuery,
  formatLanguageNames,
  getSearchStorefrontForLanguages,
  getSeedArtistsForLanguages,
  normalizeLanguageList,
  scoreTrackForLanguages,
} from '../src/utils/languageConfig';
import {
  extractYouTubeCandidatesFromHtml,
  scoreSearchQueryRelevance,
} from '../src/utils/streamMatcher';

const HOST_EMAIL = 'pratyaksh.tyagi24@gmail.com';
const SPOTIFY_SESSION_COOKIE = 'axiar_spotify_sid';
const SPOTIFY_AUTH_CHANNEL = 'axiar_spotify_auth_v1';

const ALLOWED_GENRES = new Set<string>([
  'Electronic',
  'Lo-Fi',
  'Hip-Hop',
  'Pop',
  'Ambient',
  'Rock',
  'Indie',
  'R&B',
  'House',
  'Acoustic',
  'Other',
]);

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string | null;
  isHost: boolean;
}

interface SpotifySession {
  user: SpotifyUserProfile;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

interface PendingSpotifyOAuth {
  createdAt: number;
  redirectUri: string;
  status: 'pending' | 'completed' | 'error';
  sessionToken?: string;
  user?: SpotifyUserProfile;
  error?: string;
}

interface AuthedWsClient {
  ws: WebSocket;
  sessionId: string;
  user: VerifiedFirebaseUser | null;
  presence: ListenerPresence;
}

export interface V7FeatureHooks {
  broadcastReleaseNotification: (title: string, message: string, actionView?: 'community' | 'discover') => void;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function normalizeGenre(raw?: string): Genre {
  if (!raw) return 'Other';
  const low = raw.toLowerCase();
  if (low.includes('hip') || low.includes('rap')) return 'Hip-Hop';
  if (low.includes('pop') || low.includes('bollywood') || low.includes('indian') || low.includes('punjabi')) return 'Pop';
  if (low.includes('electronic') || low.includes('edm') || low.includes('dance')) return 'Electronic';
  if (low.includes('house')) return 'House';
  if (low.includes('lo-fi') || low.includes('lofi') || low.includes('chill')) return 'Lo-Fi';
  if (low.includes('r&b') || low.includes('soul')) return 'R&B';
  if (low.includes('rock') || low.includes('metal') || low.includes('punk')) return 'Rock';
  if (low.includes('indie') || low.includes('alternative')) return 'Indie';
  if (low.includes('ambient') || low.includes('soundtrack') || low.includes('classical')) return 'Ambient';
  if (low.includes('acoustic') || low.includes('folk') || low.includes('singer')) return 'Acoustic';
  if (ALLOWED_GENRES.has(raw)) return raw as Genre;
  return 'Other';
}

function readJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonAtomic(dir: string, filePath: string, data: unknown): void {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    // Ignore disk persistence errors
  }
}

function extractBearer(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 && token.length <= 8192 ? token : null;
}

function getCookie(req: express.Request, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

function sanitizeSharedTrack(raw: unknown): ChatSharedTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 120);
  const title = sanitizeText(obj.title, 120);
  const artist = sanitizeText(obj.artist, 100);
  if (!id || !title || !artist) return null;

  const rawCover = typeof obj.coverUrl === 'string' ? obj.coverUrl.trim().slice(0, 600) : '';
  const coverUrl =
    /^https?:\/\//i.test(rawCover) || rawCover.startsWith('/') ? rawCover : '';
  const rawAudioUrl = typeof obj.audioUrl === 'string' ? obj.audioUrl.trim().slice(0, 600) : '';
  const audioUrl =
    /^https?:\/\//i.test(rawAudioUrl) || rawAudioUrl.startsWith('/') ? rawAudioUrl : '';
  const audioTypeRaw = typeof obj.audioType === 'string' ? obj.audioType : 'youtube';
  const audioType =
    audioTypeRaw === 'builtin' ||
    audioTypeRaw === 'chunks' ||
    audioTypeRaw === 'url' ||
    audioTypeRaw === 'youtube'
      ? audioTypeRaw
      : 'youtube';
  const durationSec = Math.max(1, Math.min(3600, Math.round(Number(obj.durationSec) || 180)));
  const youtubeVideoId =
    typeof obj.youtubeVideoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(obj.youtubeVideoId)
      ? obj.youtubeVideoId
      : undefined;
  const externalSource =
    obj.externalSource === 'spotify' || obj.externalSource === 'youtube'
      ? obj.externalSource
      : undefined;

  return {
    id,
    title,
    artist,
    coverUrl,
    audioType,
    audioUrl,
    durationSec,
    genre: normalizeGenre(typeof obj.genre === 'string' ? obj.genre : undefined),
    album: sanitizeText(obj.album, 100) || 'Single',
    youtubeVideoId,
    externalSource,
  };
}

function mapSpotifyTrackItem(rawTrack: Record<string, unknown>, idx: number, prefix: string): Track | null {
  if (!rawTrack || typeof rawTrack !== 'object') return null;
  const name = sanitizeText(rawTrack.name, 120);
  if (!name) return null;
  const artistsArr = Array.isArray(rawTrack.artists) ? rawTrack.artists : [];
  const artistNames = artistsArr
    .map((a) => (a && typeof a === 'object' ? sanitizeText((a as { name?: unknown }).name, 60) : ''))
    .filter(Boolean);
  const artist = artistNames.join(', ') || 'Unknown Artist';
  const albumObj = (rawTrack.album && typeof rawTrack.album === 'object'
    ? (rawTrack.album as { name?: unknown; images?: Array<{ url?: string }> })
    : {}) as { name?: unknown; images?: Array<{ url?: string }> };
  const album = sanitizeText(albumObj.name, 100) || 'Spotify';
  const coverUrl =
    (Array.isArray(albumObj.images) && albumObj.images[0]?.url && /^https?:\/\//i.test(albumObj.images[0].url)
      ? albumObj.images[0].url
      : '') || '';
  const durationMs = Number(rawTrack.duration_ms);
  const durationSec = Number.isFinite(durationMs) && durationMs > 0 ? Math.max(15, Math.round(durationMs / 1000)) : 200;
  const spId = sanitizeText(rawTrack.id, 64) || `${idx}_${crypto.randomBytes(3).toString('hex')}`;

  return {
    id: `sp_${prefix}_${spId}`,
    title: name,
    artist,
    album,
    genre: 'Pop',
    durationSec,
    coverUrl,
    audioType: 'youtube',
    audioUrl: '',
    chunkCount: 0,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 0,
    uploaderUid: 'spotify',
    uploaderName: 'Spotify Sync',
    isPublic: false,
    playCount: 0,
    createdAtMs: Date.now() - idx * 500,
    externalSource: 'spotify',
  };
}

export function registerV7Features(params: {
  app: express.Express;
  httpServer: http.Server;
  dataDir: string;
  firebaseWebApiKey: string;
  getAppBaseUrl: () => string;
  extractExternalPlaylist: (
    rawUrl: string
  ) => Promise<
    | {
        ok: true;
        playlist: {
          id: string;
          source: 'youtube' | 'spotify';
          sourceUrl: string;
          title: string;
          coverUrl: string;
          tracks: Array<{
            id: string;
            title: string;
            artist: string;
            album: string;
            durationSec: number;
            coverUrl: string;
            youtubeVideoId?: string;
            externalSource: 'youtube' | 'spotify';
          }>;
          importedAtMs: number;
        };
      }
    | { ok: false; status: number; error: string }
  >;
}): V7FeatureHooks {
  const { app, httpServer, dataDir, firebaseWebApiKey, getAppBaseUrl, extractExternalPlaylist } = params;

  const PUBLIC_CHAT_FILE = path.join(dataDir, 'v7-public-chat.json');
  const PRIVATE_CHAT_FILE = path.join(dataDir, 'v7-private-chat.json');
  const FEEDBACK_FILE = path.join(dataDir, 'v7-feedback.json');

  const spotifySessions = new Map<string, SpotifySession>();
  const pendingSpotifyStates = new Map<string, PendingSpotifyOAuth>();
  const globalSearchCache = new Map<string, { tracks: Track[]; cachedAt: number }>();

  // --- Firebase ID token verification for ALL authenticated listeners + Host flag ---
  async function verifyFirebaseUser(idToken: string | null): Promise<VerifiedFirebaseUser | null> {
    if (!firebaseWebApiKey || !idToken || idToken.length > 8192) return null;
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
          photoUrl?: string;
        }>;
      };
      const u = data.users?.[0];
      if (!u?.localId || !u.email) return null;
      const normalizedEmail = u.email.trim().toLowerCase();
      const emailVerified = Boolean(u.emailVerified);
      const isHost = emailVerified && normalizedEmail === HOST_EMAIL;
      const displayName =
        sanitizeText(u.displayName, 60) ||
        normalizedEmail.split('@')[0]?.slice(0, 40) ||
        'AXIAR Listener';
      const photoUrl =
        typeof u.photoUrl === 'string' && /^https?:\/\//i.test(u.photoUrl)
          ? u.photoUrl.slice(0, 400)
          : null;
      return {
        uid: u.localId,
        email: normalizedEmail,
        emailVerified,
        displayName,
        photoUrl,
        isHost,
      };
    } catch {
      return null;
    }
  }

  // --- Real-Time WebSocket Server (/ws/axiar) ---
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set<AuthedWsClient>();

  function sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastAll(payload: unknown): void {
    const serialized = JSON.stringify(payload);
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(serialized);
      }
    }
  }

  function buildHostListenersSnapshot(): HostListenersSnapshot {
    const listeners: ListenerPresence[] = [];
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue;
      listeners.push(c.presence);
    }
    listeners.sort((a, b) => {
      if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
      return b.lastActiveMs - a.lastActiveMs;
    });
    const activeListeners = listeners.filter((l) => l.isPlaying && Boolean(l.currentTrack)).length;
    return {
      totalOnline: listeners.length,
      activeListeners,
      listeners,
      updatedAtMs: Date.now(),
    };
  }

  let hostBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleHostListenersBroadcast(): void {
    if (hostBroadcastTimer) return;
    hostBroadcastTimer = setTimeout(() => {
      hostBroadcastTimer = null;
      let hasHost = false;
      for (const c of clients) {
        if (c.ws.readyState === WebSocket.OPEN && c.user?.isHost) {
          hasHost = true;
          break;
        }
      }
      if (!hasHost) return;
      const snapshot = buildHostListenersSnapshot();
      const serialized = JSON.stringify({ type: 'host:listeners', snapshot });
      for (const c of clients) {
        if (c.ws.readyState === WebSocket.OPEN && c.user?.isHost) {
          c.ws.send(serialized);
        }
      }
    }, 350);
  }

  function broadcastPresence(): void {
    broadcastAll({ type: 'presence:update', onlineCount: Math.max(1, clients.size) });
    scheduleHostListenersBroadcast();
  }

  function sendPrivateToThreadAndHost(threadUid: string, payload: unknown): void {
    const serialized = JSON.stringify(payload);
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN || !c.user) continue;
      if (c.user.isHost || c.user.uid === threadUid) {
        c.ws.send(serialized);
      }
    }
  }

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', 'http://127.0.0.1');
      if (url.pathname !== '/ws/axiar') return;
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const sessionId = `ws_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const now = Date.now();
    const entry: AuthedWsClient = {
      ws,
      sessionId,
      user: null,
      presence: {
        sessionId,
        uid: null,
        displayName: 'Guest Listener',
        email: null,
        accountType: 'guest',
        isHost: false,
        platform: 'web-desktop',
        theme: 'amoled-dark',
        qualityTier: 'high',
        languages: [],
        isPlaying: false,
        currentTrack: null,
        connectedAtMs: now,
        lastActiveMs: now,
      },
    };
    clients.add(entry);
    sendJson(ws, { type: 'ws:ready', onlineCount: Math.max(1, clients.size) });
    broadcastPresence();

    ws.on('message', async (raw) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        if (text.length > 16384) return;
        const msg = JSON.parse(text) as Record<string, unknown>;
        if (msg.type === 'auth' && typeof msg.idToken === 'string') {
          const verified = await verifyFirebaseUser(msg.idToken);
          entry.user = verified;
          if (verified) {
            entry.presence = {
              ...entry.presence,
              uid: verified.uid,
              displayName: verified.displayName,
              email: verified.email,
              accountType: 'google',
              isHost: verified.isHost,
              lastActiveMs: Date.now(),
            };
          }
          sendJson(ws, {
            type: 'auth:ack',
            authenticated: Boolean(verified),
            isHost: Boolean(verified?.isHost),
          });
          if (verified?.isHost) {
            sendJson(ws, { type: 'host:listeners', snapshot: buildHostListenersSnapshot() });
          }
          scheduleHostListenersBroadcast();
        } else if (msg.type === 'presence') {
          const rawPlatform = typeof msg.platform === 'string' ? msg.platform : '';
          const platform: ListenerPresence['platform'] =
            rawPlatform === 'windows-exe' || rawPlatform === 'mobile' ? rawPlatform : 'web-desktop';
          const localName = sanitizeText(msg.localDisplayName, 50);
          const localUid = sanitizeText(msg.localUid, 64);
          const theme = sanitizeText(msg.theme, 40) || entry.presence.theme;
          const qualityTier = sanitizeText(msg.qualityTier, 20) || entry.presence.qualityTier;
          const languages = Array.isArray(msg.languages)
            ? msg.languages
                .map((l) => sanitizeText(l, 24).toLowerCase())
                .filter(Boolean)
                .slice(0, 10)
            : entry.presence.languages;
          const isPlaying = Boolean(msg.isPlaying);

          let currentTrack: ListenerPresenceTrack | null = null;
          if (msg.currentTrack && typeof msg.currentTrack === 'object') {
            const tr = msg.currentTrack as Record<string, unknown>;
            const title = sanitizeText(tr.title, 120);
            const artist = sanitizeText(tr.artist, 100);
            if (title) {
              const rawCover = typeof tr.coverUrl === 'string' ? tr.coverUrl.trim().slice(0, 400) : '';
              currentTrack = {
                id: sanitizeText(tr.id, 90) || 'track',
                title,
                artist: artist || 'Unknown Artist',
                album: sanitizeText(tr.album, 100) || '',
                coverUrl: /^https?:\/\//i.test(rawCover) || rawCover.startsWith('/') ? rawCover : '',
              };
            }
          }

          const resolvedName = entry.user
            ? entry.user.displayName
            : localName || 'Guest Listener';
          const resolvedAccountType: ListenerPresence['accountType'] = entry.user
            ? 'google'
            : localName
              ? 'local'
              : 'guest';

          entry.presence = {
            ...entry.presence,
            uid: entry.user?.uid ?? (localUid || null),
            displayName: resolvedName,
            email: entry.user?.email ?? null,
            accountType: resolvedAccountType,
            isHost: Boolean(entry.user?.isHost),
            platform,
            theme,
            qualityTier,
            languages,
            isPlaying,
            currentTrack,
            lastActiveMs: Date.now(),
          };
          scheduleHostListenersBroadcast();
        } else if (msg.type === 'ping') {
          entry.presence.lastActiveMs = Date.now();
          sendJson(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      clients.delete(entry);
      broadcastPresence();
    });

    ws.on('error', () => {
      clients.delete(entry);
      scheduleHostListenersBroadcast();
    });
  });

  // ============================================================================
  // 1. GLOBAL SPOTIFY-GRADE LANGUAGE-AWARE MUSIC SEARCH (/api/music/search)
  // ============================================================================
  const globalAlbumSearchCache = new Map<string, { albums: AlbumCollection[]; cachedAt: number }>();

  app.get('/api/music/search', async (req, res) => {
    const query = sanitizeText(req.query.q, 140);
    if (query.length < 2) {
      res.json({ ok: true, query, tracks: [], source: 'empty' });
      return;
    }

    const rawLanguages = sanitizeText(req.query.languages, 220);
    const selectedLanguages = normalizeLanguageList(
      rawLanguages
        .split(',')
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean)
    );
    const storefront = getSearchStorefrontForLanguages(selectedLanguages);
    const { itunesTerm, youtubeQuery, enriched } = buildLanguageAwareSearchQuery(
      query,
      selectedLanguages
    );

    const spotifyToken = extractBearer(req) || getCookie(req, SPOTIFY_SESSION_COOKIE);
    const spSession = spotifyToken ? spotifySessions.get(spotifyToken) ?? null : null;

    const langKey = selectedLanguages.join(',') || 'default';
    const cacheKey = `v2:${spSession ? 'sp:' : 'pub:'}${langKey}:${query.toLowerCase()}`;
    const cached = globalSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
      res.json({ ok: true, query, tracks: cached.tracks, storefront, enriched, cached: true });
      return;
    }

    const collected: Track[] = [];
    const seenKeys = new Set<string>();
    const addTrack = (t: Track) => {
      const k = `${t.title.toLowerCase().replace(/[^a-z0-9]/g, '')}::${t.artist.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      if (!k || seenKeys.has(k)) return;
      seenKeys.add(k);
      collected.push(t);
    };

    // Run 5 music catalogs IN PARALLEL: Spotify (if connected) + Deezer (100M+ global catalog) + JioSaavn (Indian/Desi catalog) + Regional iTunes + YouTube Music!
    const spotifyPromise =
      spSession && spSession.expiresAt > Date.now()
        ? fetch(
            `https://api.spotify.com/v1/search?q=${encodeURIComponent(itunesTerm)}&type=track&market=${encodeURIComponent(storefront)}&limit=14`,
            {
              headers: { Authorization: `Bearer ${spSession.accessToken}` },
              signal: AbortSignal.timeout(3800),
            }
          )
            .then(async (r) =>
              r.ok ? ((await r.json()) as { tracks?: { items?: Array<Record<string, unknown>> } }) : null
            )
            .catch(() => null)
        : Promise.resolve(null);

    const deezerPromise = fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(itunesTerm)}&limit=18`,
      { signal: AbortSignal.timeout(4000) }
    )
      .then(async (r) =>
        r.ok ? ((await r.json()) as { data?: Array<Record<string, unknown>> }) : null
      )
      .catch(() => null);

    const saavnPromise = fetch(
      `https://saavn.dev/api/search/songs?query=${encodeURIComponent(itunesTerm)}&limit=12`,
      { signal: AbortSignal.timeout(3800) }
    )
      .then(async (r) =>
        r.ok
          ? ((await r.json()) as { data?: { results?: Array<Record<string, unknown>> } })
          : null
      )
      .catch(() => null);

    const itunesPromise = fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=${encodeURIComponent(storefront)}&media=music&entity=song&limit=18`,
      { signal: AbortSignal.timeout(4000) }
    )
      .then(async (r) =>
        r.ok ? ((await r.json()) as { results?: Array<Record<string, unknown>> }) : null
      )
      .catch(() => null);

    const ytPromise = fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': storefront === 'IN' ? 'en-IN,hi;q=0.9,en;q=0.8' : 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(4200),
      }
    )
      .then(async (r) => (r.ok ? r.text() : ''))
      .catch(() => '');

    const [spData, dzData, saavnData, itunesData, ytHtml] = await Promise.all([
      spotifyPromise,
      deezerPromise,
      saavnPromise,
      itunesPromise,
      ytPromise,
    ]);

    if (spData?.tracks?.items) {
      spData.tracks.items.forEach((item, idx) => {
        const mapped = mapSpotifyTrackItem(item, idx, 'search');
        if (mapped) addTrack(mapped);
      });
    }

    if (Array.isArray(dzData?.data)) {
      dzData.data.forEach((item, idx) => {
        const rawTitle = sanitizeText(item.title, 120);
        const artistObj = item.artist as { name?: string } | undefined;
        const albumObj = item.album as { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string } | undefined;
        const rawArtist = sanitizeText(artistObj?.name, 100);
        if (!rawTitle || !rawArtist) return;
        const coverUrl = String(albumObj?.cover_xl || albumObj?.cover_big || albumObj?.cover_medium || '');
        const durationSec = Math.max(20, Math.round(Number(item.duration) || 200));
        const dzId = sanitizeText(String(item.id || idx), 40);
        addTrack({
          id: `global_dz_${dzId}`,
          title: rawTitle,
          artist: rawArtist,
          album: sanitizeText(albumObj?.title, 100) || 'Single',
          genre: 'Pop',
          durationSec,
          coverUrl,
          audioType: 'youtube',
          audioUrl: '',
          chunkCount: 0,
          mimeType: 'audio/mpeg',
          fileSizeBytes: 0,
          uploaderUid: 'global_catalog',
          uploaderName: 'Global Catalog',
          isPublic: true,
          playCount: 0,
          createdAtMs: Date.now() - idx * 200,
          externalSource: 'spotify',
        });
      });
    }

    if (Array.isArray(saavnData?.data?.results)) {
      saavnData.data.results.forEach((item, idx) => {
        const rawTitle = sanitizeText(
          String(item.name || '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'"),
          120
        );
        const artistsGroup = item.artists as { primary?: Array<{ name?: string }> } | undefined;
        const primaryList = Array.isArray(artistsGroup?.primary)
          ? artistsGroup.primary.map((a) => a.name).filter(Boolean).join(', ')
          : String(item.primaryArtists || '');
        const rawArtist = sanitizeText(primaryList.replace(/&amp;/g, '&'), 100);
        if (!rawTitle || !rawArtist) return;
        const imgs = Array.isArray(item.image) ? (item.image as Array<{ url?: string; link?: string }>) : [];
        const coverUrl = String(imgs[imgs.length - 1]?.url || imgs[imgs.length - 1]?.link || '');
        const albumObj = item.album as { name?: string } | undefined;
        const durationSec = Math.max(20, Math.round(Number(item.duration) || 200));
        const sid = sanitizeText(String(item.id || idx), 40);
        addTrack({
          id: `global_sv_${sid}`,
          title: rawTitle,
          artist: rawArtist,
          album: sanitizeText(albumObj?.name, 100) || 'Single',
          genre: 'Pop',
          durationSec,
          coverUrl,
          audioType: 'youtube',
          audioUrl: '',
          chunkCount: 0,
          mimeType: 'audio/mpeg',
          fileSizeBytes: 0,
          uploaderUid: 'global_catalog',
          uploaderName: 'Indian & Global Catalog',
          isPublic: true,
          playCount: 0,
          createdAtMs: Date.now() - idx * 220,
          externalSource: 'spotify',
        });
      });
    }

    if (Array.isArray(itunesData?.results)) {
      itunesData.results.forEach((item, idx) => {
        const rawTitle = sanitizeText(item.trackName, 120);
        const rawArtist = sanitizeText(item.artistName, 100);
        if (!rawTitle || !rawArtist) return;
        const rawArt = typeof item.artworkUrl100 === 'string' ? item.artworkUrl100 : '';
        const coverUrl = rawArt ? rawArt.replace('100x100bb', '600x600bb') : '';
        const durationMs = Number(item.trackTimeMillis);
        const durationSec =
          Number.isFinite(durationMs) && durationMs > 0 ? Math.max(20, Math.round(durationMs / 1000)) : 200;
        const trackId = sanitizeText(String(item.trackId || idx), 40);

        addTrack({
          id: `global_it_${trackId}`,
          title: rawTitle,
          artist: rawArtist,
          album: sanitizeText(item.collectionName, 100) || 'Single',
          genre: normalizeGenre(typeof item.primaryGenreName === 'string' ? item.primaryGenreName : undefined),
          durationSec,
          coverUrl,
          audioType: 'youtube',
          audioUrl: '',
          chunkCount: 0,
          mimeType: 'audio/mpeg',
          fileSizeBytes: 0,
          uploaderUid: 'global_catalog',
          uploaderName: 'Global Catalog',
          isPublic: true,
          playCount: 0,
          createdAtMs: Date.now() - idx * 250,
          externalSource: 'spotify',
        });
      });
    }

    if (ytHtml) {
      const ytCandidates = extractYouTubeCandidatesFromHtml(ytHtml, 12);
      ytCandidates.forEach((cand, idx) => {
        const cleaned = cleanExternalTrackMeta(cand.videoTitle, cand.channelName);
        if (!cleaned.title) return;
        // Skip > 12-min full-album videos or tiny < 35s shorts from song search results
        if (cand.durationSec > 720 || (cand.durationSec > 0 && cand.durationSec < 35)) return;
        addTrack({
          id: `global_yt_${cand.videoId}`,
          title: cleaned.title,
          artist: cleaned.artist || cand.channelName || 'YouTube Music',
          album: 'YouTube Music',
          genre: 'Pop',
          durationSec: cand.durationSec > 0 ? cand.durationSec : 210,
          coverUrl: `https://i.ytimg.com/vi/${cand.videoId}/hqdefault.jpg`,
          audioType: 'youtube',
          audioUrl: `https://www.youtube.com/watch?v=${cand.videoId}`,
          chunkCount: 0,
          mimeType: 'audio/mpeg',
          fileSizeBytes: 0,
          uploaderUid: 'youtube_music',
          uploaderName: 'YouTube Music',
          isPublic: true,
          playCount: 0,
          createdAtMs: Date.now() - idx * 100,
          youtubeVideoId: cand.videoId,
          externalSource: 'youtube',
        });
      });
    }

    // Strict multi-token relevance + preferred-language scoring (eliminates unrelated fuzzy noise!)
    const scoredEntries = collected.map((track, idx) => {
      const rel = scoreSearchQueryRelevance(track, query);
      const langScore = scoreTrackForLanguages(track, selectedLanguages, query);
      const sourceBonus = track.youtubeVideoId ? 6 : 10; // slight preference for clean album metadata when equally relevant
      return {
        track,
        idx,
        matchedTokens: rel.matchedTokens,
        totalScore: rel.score * 2 + langScore + sourceBonus,
      };
    });

    const strongMatches = scoredEntries.filter((e) => e.matchedTokens > 0);
    const pool = strongMatches.length >= 2 ? strongMatches : scoredEntries;

    const finalTracks = pool
      .sort((a, b) => (b.totalScore !== a.totalScore ? b.totalScore - a.totalScore : a.idx - b.idx))
      .map((entry) => entry.track)
      .slice(0, 26);

    globalSearchCache.set(cacheKey, { tracks: finalTracks, cachedAt: Date.now() });
    if (globalSearchCache.size > 160) {
      const firstKey = globalSearchCache.keys().next().value;
      if (firstKey) globalSearchCache.delete(firstKey);
    }

    res.json({ ok: true, query, tracks: finalTracks, storefront, enriched });
  });

  // Global Album Search & Full Album Tracklist Lookup (Language-Aware + Cached)
  app.get('/api/music/albums', async (req, res) => {
    const query = sanitizeText(req.query.q, 120);
    if (query.length < 2) {
      res.json({ ok: true, query, albums: [] });
      return;
    }

    const rawLanguages = sanitizeText(req.query.languages, 220);
    const selectedLanguages = normalizeLanguageList(
      rawLanguages
        .split(',')
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean)
    );
    const storefront = getSearchStorefrontForLanguages(selectedLanguages);
    const cacheKey = `${storefront}:${query.toLowerCase()}`;
    const cached = globalAlbumSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
      res.json({ ok: true, query, albums: cached.albums, storefront, cached: true });
      return;
    }

    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=${encodeURIComponent(storefront)}&media=music&entity=album&limit=24`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4800) });
      if (!resp.ok) {
        res.json({ ok: true, query, albums: [] });
        return;
      }
      const data = (await resp.json()) as {
        results?: Array<{
          collectionId?: number;
          collectionName?: string;
          artistName?: string;
          artworkUrl100?: string;
          releaseDate?: string;
          primaryGenreName?: string;
          trackCount?: number;
          collectionViewUrl?: string;
        }>;
      };
      const seen = new Set<string>();
      const albums: AlbumCollection[] = [];
      for (const item of data.results || []) {
        if (!item.collectionId || !item.collectionName) continue;
        const key = String(item.collectionId);
        if (seen.has(key)) continue;
        seen.add(key);
        const cover = typeof item.artworkUrl100 === 'string'
          ? item.artworkUrl100.replace('100x100bb', '600x600bb')
          : '';
        albums.push({
          id: `alb_it_${item.collectionId}`,
          externalAlbumId: String(item.collectionId),
          title: sanitizeText(item.collectionName, 120) || 'Untitled Album',
          artist: sanitizeText(item.artistName, 100) || 'Unknown Artist',
          coverUrl: cover,
          releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
          genre: normalizeGenre(item.primaryGenreName),
          trackCount: Math.max(1, Number(item.trackCount) || 1),
          source: 'global',
          sourceUrl: item.collectionViewUrl || undefined,
          tracks: [],
        });
      }
      globalAlbumSearchCache.set(cacheKey, { albums, cachedAt: Date.now() });
      if (globalAlbumSearchCache.size > 120) {
        const firstKey = globalAlbumSearchCache.keys().next().value;
        if (firstKey) globalAlbumSearchCache.delete(firstKey);
      }
      res.json({ ok: true, query, albums, storefront });
    } catch {
      res.json({ ok: true, query, albums: [] });
    }
  });

  app.get('/api/music/album-tracks', async (req, res) => {
    const albumId = sanitizeText(req.query.id, 40).replace(/[^0-9]/g, '');
    const fallbackTitle = sanitizeText(req.query.title, 140);
    const fallbackArtist = sanitizeText(req.query.artist, 120);
    if (!albumId && !fallbackTitle) {
      res.status(400).json({ error: 'Valid album ID or title is required.' });
      return;
    }

    type ItunesRow = {
      wrapperType?: string;
      kind?: string;
      trackId?: number;
      collectionId?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      primaryGenreName?: string;
      trackTimeMillis?: number;
      artworkUrl100?: string;
      releaseDate?: string;
      copyright?: string;
      artistId?: number;
      trackCount?: number;
      collectionViewUrl?: string;
    };

    const fetchItunesLookup = async (id: string, country: 'IN' | 'US'): Promise<ItunesRow[]> => {
      try {
        const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&limit=60&country=${country}`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
        if (!resp.ok) return [];
        const data = (await resp.json()) as { results?: ItunesRow[] };
        return Array.isArray(data.results) ? data.results : [];
      } catch {
        return [];
      }
    };

    const fetchItunesSearch = async (term: string, entity: 'album' | 'song', country: 'IN' | 'US', limit = 16): Promise<ItunesRow[]> => {
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=${limit}&country=${country}`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(7000) });
        if (!resp.ok) return [];
        const data = (await resp.json()) as { results?: ItunesRow[] };
        return Array.isArray(data.results) ? data.results : [];
      } catch {
        return [];
      }
    };

    const cleanMatchText = (s: string) =>
      String(s || '')
        .toLowerCase()
        .replace(/\b(ep|single|album|deluxe|edition|explicit)\b/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const mapItunesTracks = (rows: ItunesRow[], resolvedId: string, fallbackAlbTitle: string, fallbackCover: string, meta?: ItunesRow): Track[] =>
      rows
        .filter((r) => r.wrapperType === 'track' && r.kind === 'song' && r.trackName)
        .map((r, idx) => ({
          id: `alb_tr_${r.trackId || `${resolvedId || 'alb'}_${idx}`}`,
          title: sanitizeText(r.trackName, 140) || `Track ${idx + 1}`,
          artist: sanitizeText(r.artistName || meta?.artistName || fallbackArtist, 120) || 'Unknown Artist',
          album: sanitizeText(r.collectionName, 120) || fallbackAlbTitle,
          genre: normalizeGenre(r.primaryGenreName || meta?.primaryGenreName),
          durationSec:
            typeof r.trackTimeMillis === 'number' && r.trackTimeMillis > 5000
              ? Math.max(15, Math.min(1800, Math.round(r.trackTimeMillis / 1000)))
              : 210,
          coverUrl:
            (typeof r.artworkUrl100 === 'string'
              ? r.artworkUrl100.replace('100x100bb', '600x600bb')
              : fallbackCover) || fallbackCover,
          audioType: 'youtube',
          audioUrl: '',
          chunkCount: 0,
          mimeType: 'audio/mpeg',
          fileSizeBytes: 0,
          uploaderUid: 'global_album',
          uploaderName: 'Global Catalog',
          isPublic: true,
          playCount: 0,
          createdAtMs: Date.now() - idx * 100,
        }));

    try {
      let resolvedAlbumId = albumId;
      let rows: ItunesRow[] = [];

      // 1) Direct iTunes ID lookup (India storefront first, then US storefront)
      if (resolvedAlbumId) {
        const [inRows, usRows] = await Promise.all([
          fetchItunesLookup(resolvedAlbumId, 'IN'),
          fetchItunesLookup(resolvedAlbumId, 'US'),
        ]);
        const inSongs = inRows.filter((r) => r.wrapperType === 'track' && r.kind === 'song');
        const usSongs = usRows.filter((r) => r.wrapperType === 'track' && r.kind === 'song');
        rows = inSongs.length >= usSongs.length ? inRows : usRows;
      }

      let albumMeta = rows.find((r) => r.wrapperType === 'collection');
      let albumTitle = sanitizeText(albumMeta?.collectionName, 120) || fallbackTitle || 'Album';
      let albumArtist = sanitizeText(albumMeta?.artistName, 100) || fallbackArtist || '';
      let albumCover =
        typeof albumMeta?.artworkUrl100 === 'string'
          ? albumMeta.artworkUrl100.replace('100x100bb', '600x600bb')
          : '';
      let tracks: Track[] = mapItunesTracks(rows, resolvedAlbumId, albumTitle, albumCover, albumMeta);

      // 2) Fallback: Search album by title + artist across IN & US storefronts
      if (tracks.length === 0 && (fallbackTitle || albumTitle)) {
        const cleanTitle = (fallbackTitle || albumTitle).replace(/\s*[-–—]\s*(EP|Single)\b/i, '').trim();
        const primaryArtist = (fallbackArtist || albumArtist).split(/[,&]|feat\.|ft\./i)[0]?.trim() || '';
        const searchTerm = [cleanTitle, primaryArtist].filter(Boolean).join(' ').trim();
        if (searchTerm.length >= 2) {
          const [inAlbs, usAlbs] = await Promise.all([
            fetchItunesSearch(searchTerm, 'album', 'IN', 10),
            fetchItunesSearch(searchTerm, 'album', 'US', 10),
          ]);
          const targetNorm = cleanMatchText(cleanTitle);
          const candidateAlbs = [...inAlbs, ...usAlbs].filter((a) => a.collectionId && a.collectionName);
          const bestAlb = candidateAlbs.find((a) => {
            const cNorm = cleanMatchText(a.collectionName || '');
            return cNorm === targetNorm || cNorm.includes(targetNorm) || targetNorm.includes(cNorm);
          }) || candidateAlbs[0];

          if (bestAlb?.collectionId && String(bestAlb.collectionId) !== resolvedAlbumId) {
            resolvedAlbumId = String(bestAlb.collectionId);
            const [inRows2, usRows2] = await Promise.all([
              fetchItunesLookup(resolvedAlbumId, 'IN'),
              fetchItunesLookup(resolvedAlbumId, 'US'),
            ]);
            const inSongs2 = inRows2.filter((r) => r.wrapperType === 'track' && r.kind === 'song');
            const usSongs2 = usRows2.filter((r) => r.wrapperType === 'track' && r.kind === 'song');
            const bestRows2 = inSongs2.length >= usSongs2.length ? inRows2 : usRows2;
            const meta2 = bestRows2.find((r) => r.wrapperType === 'collection') || bestAlb;
            albumMeta = meta2;
            albumTitle = sanitizeText(meta2.collectionName, 120) || albumTitle;
            albumArtist = sanitizeText(meta2.artistName, 100) || albumArtist;
            albumCover =
              typeof meta2.artworkUrl100 === 'string'
                ? meta2.artworkUrl100.replace('100x100bb', '600x600bb')
                : albumCover;
            tracks = mapItunesTracks(bestRows2, resolvedAlbumId, albumTitle, albumCover, meta2);
          }

          // 3) Fallback: iTunes Song Search matching album title or artist
          if (tracks.length === 0) {
            const [inSongsRes, usSongsRes] = await Promise.all([
              fetchItunesSearch(searchTerm, 'song', 'IN', 20),
              fetchItunesSearch(searchTerm, 'song', 'US', 20),
            ]);
            const combined = [...inSongsRes, ...usSongsRes];
            const seenTids = new Set<string>();
            const uniqueSongRows = combined.filter((r) => {
              const k = String(r.trackId || `${r.trackName}_${r.artistName}`);
              if (seenTids.has(k)) return false;
              seenTids.add(k);
              return Boolean(r.trackName);
            });
            const matchingAlbumSongs = uniqueSongRows.filter((r) => {
              const colNorm = cleanMatchText(r.collectionName || '');
              return targetNorm && colNorm && (colNorm.includes(targetNorm) || targetNorm.includes(colNorm));
            });
            const chosenRows = matchingAlbumSongs.length > 0 ? matchingAlbumSongs : uniqueSongRows.slice(0, 12);
            if (chosenRows.length > 0) {
              tracks = mapItunesTracks(
                chosenRows.map((r) => ({ ...r, wrapperType: 'track', kind: 'song' })),
                resolvedAlbumId || 'search',
                albumTitle,
                albumCover,
                albumMeta
              );
            }
          }

          // 4) Fallback: JioSaavn album / song catalog (ideal for Indian/Desi/Punjabi EPs like Racks & Bars - EP)
          if (tracks.length === 0) {
            try {
              const saavnSearch = await fetch(
                `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&p=1&q=${encodeURIComponent(searchTerm)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`,
                { signal: AbortSignal.timeout(6000) }
              );
              if (saavnSearch.ok) {
                const sData = (await saavnSearch.json()) as { results?: Array<{ id?: string; title?: string; image?: string }> };
                const firstAlb = Array.isArray(sData.results) ? sData.results[0] : null;
                if (firstAlb?.id) {
                  const detailResp = await fetch(
                    `https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&albumid=${encodeURIComponent(firstAlb.id)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`,
                    { signal: AbortSignal.timeout(6000) }
                  );
                  if (detailResp.ok) {
                    const detail = (await detailResp.json()) as {
                      title?: string;
                      image?: string;
                      list?: Array<{
                        id?: string;
                        title?: string;
                        image?: string;
                        more_info?: {
                          duration?: string | number;
                          album?: string;
                          artistMap?: { primary_artists?: Array<{ name?: string }> };
                        };
                      }>;
                    };
                    const saavnSongs = Array.isArray(detail.list) ? detail.list : [];
                    if (saavnSongs.length > 0) {
                      albumCover = albumCover || String(detail.image || firstAlb.image || '').replace('150x150', '500x500');
                      tracks = saavnSongs.map((s, idx) => {
                        const artists = (s.more_info?.artistMap?.primary_artists || [])
                          .map((a) => a.name)
                          .filter(Boolean)
                          .join(', ');
                        const dur = Number(s.more_info?.duration) || 195;
                        return {
                          id: `alb_sv_${s.id || `${firstAlb.id}_${idx}`}`,
                          title: sanitizeText(String(s.title || `Track ${idx + 1}`).replace(/&quot;/g, '"').replace(/&amp;/g, '&'), 140),
                          artist: sanitizeText(artists || albumArtist || fallbackArtist, 120) || 'Unknown Artist',
                          album: sanitizeText(s.more_info?.album || albumTitle, 120) || albumTitle,
                          genre: 'Hip-Hop',
                          durationSec: Math.max(20, Math.min(1200, dur)),
                          coverUrl: String(s.image || albumCover || '').replace('150x150', '500x500'),
                          audioType: 'youtube',
                          audioUrl: '',
                          chunkCount: 0,
                          mimeType: 'audio/mpeg',
                          fileSizeBytes: 0,
                          uploaderUid: 'global_album',
                          uploaderName: 'Global Catalog',
                          isPublic: true,
                          playCount: 0,
                          createdAtMs: Date.now() - idx * 100,
                        } satisfies Track;
                      });
                    }
                  }
                }
              }
            } catch {
              // ignore JioSaavn fallback network error
            }
          }
        }
      }

      const resolvedArtist = albumArtist || tracks[0]?.artist || fallbackArtist || 'Unknown Artist';

      // Fetch "More by [Artist]" discography shelf in parallel
      let moreByArtist: AlbumCollection[] = [];
      try {
        const primaryArtist = resolvedArtist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || resolvedArtist;
        if (primaryArtist && primaryArtist.toLowerCase() !== 'various artists' && primaryArtist.toLowerCase() !== 'unknown artist') {
          const discUrl = albumMeta?.artistId
            ? `https://itunes.apple.com/lookup?id=${encodeURIComponent(String(albumMeta.artistId))}&entity=album&limit=14&country=IN`
            : `https://itunes.apple.com/search?term=${encodeURIComponent(primaryArtist)}&media=music&entity=album&limit=14&country=IN`;
          const discResp = await fetch(discUrl, { signal: AbortSignal.timeout(5500) });
          if (discResp.ok) {
            const discData = (await discResp.json()) as { results?: ItunesRow[] };
            const seenDisc = new Set<string>([resolvedAlbumId]);
            for (const item of discData.results || []) {
              if (!item.collectionId || !item.collectionName) continue;
              const cid = String(item.collectionId);
              if (seenDisc.has(cid)) continue;
              seenDisc.add(cid);
              moreByArtist.push({
                id: `alb_it_${item.collectionId}`,
                externalAlbumId: cid,
                title: sanitizeText(item.collectionName, 120) || 'Album',
                artist: sanitizeText(item.artistName, 100) || primaryArtist,
                coverUrl:
                  typeof item.artworkUrl100 === 'string'
                    ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                    : '',
                releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
                releaseDate: typeof item.releaseDate === 'string' ? item.releaseDate : undefined,
                genre: normalizeGenre(item.primaryGenreName),
                trackCount: Math.max(1, Number(item.trackCount) || 1),
                source: 'global',
                sourceUrl: item.collectionViewUrl || undefined,
                tracks: [],
              });
              if (moreByArtist.length >= 12) break;
            }
          }
        }
      } catch {
        moreByArtist = [];
      }

      res.json({
        ok: true,
        album: {
          id: `alb_it_${resolvedAlbumId || 'resolved'}`,
          externalAlbumId: resolvedAlbumId || undefined,
          title: albumTitle,
          artist: resolvedArtist,
          coverUrl: albumCover || tracks[0]?.coverUrl || '',
          releaseYear: typeof albumMeta?.releaseDate === 'string' ? albumMeta.releaseDate.slice(0, 4) : undefined,
          releaseDate: typeof albumMeta?.releaseDate === 'string' ? albumMeta.releaseDate : undefined,
          copyright: sanitizeText(albumMeta?.copyright, 180) || undefined,
          genre: normalizeGenre(albumMeta?.primaryGenreName),
          trackCount: tracks.length,
          source: 'global',
          tracks,
          moreByArtist,
        },
        tracks,
        moreByArtist,
      });
    } catch {
      res.status(502).json({ error: 'Could not load album tracklist right now.' });
    }
  });

  // Smart Personalized Recommendations ("Made For You" — works with Spotify seeds, liked songs, or global hits)
  const DEFAULT_REC_ARTISTS = [
    'Arijit Singh',
    'The Weeknd',
    'Pritam',
    'Diljit Dosanjh',
    'AP Dhillon',
    'Karan Aujla',
    'Shreya Ghoshal',
    'Taylor Swift',
    'A.R. Rahman',
    'Travis Scott',
    'Billie Eilish',
    'Atif Aslam',
    'Sajid-Wajid',
    'Vishal-Shekhar',
    'Metro Boomin',
    'Coldplay',
  ];

  app.get('/api/music/recommendations', async (req, res) => {
    const rawArtists = sanitizeText(req.query.artists, 400);
    const rawLanguages = sanitizeText(req.query.languages, 220);
    const rawExclude = sanitizeText(req.query.exclude, 600);
    const seedNum = Number(req.query.seed) || 0;
    const limit = Math.max(8, Math.min(36, Number(req.query.limit) || 24));

    const parsedArtists = rawArtists
      .split(',')
      .map((a) => a.trim())
      .filter((a) => a.length >= 2 && a.toLowerCase() !== 'unknown artist' && a.toLowerCase() !== 'spotify artist');

    const selectedLanguages = normalizeLanguageList(
      rawLanguages
        .split(',')
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean)
    );

    const excludeSet = new Set(
      rawExclude
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );

    const languageSeedPool = selectedLanguages.length > 0 ? getSeedArtistsForLanguages(selectedLanguages) : [];
    const uniqueSeeds = Array.from(new Set(parsedArtists));
    const personalized = uniqueSeeds.length > 0 || selectedLanguages.length > 0;
    let seedArtists: string[] = [];

    if (selectedLanguages.length > 0 && uniqueSeeds.length > 0) {
      // Blend user's preferred language top artists + their Spotify/library seeds
      const langOffset = Math.abs(seedNum * 2) % Math.max(1, languageSeedPool.length);
      const pickedLang = [
        languageSeedPool[langOffset % languageSeedPool.length],
        languageSeedPool[(langOffset + 1) % languageSeedPool.length],
      ].filter(Boolean);
      const artistOffset = Math.abs(seedNum) % uniqueSeeds.length;
      const pickedUser = [
        uniqueSeeds[artistOffset % uniqueSeeds.length],
        uniqueSeeds[(artistOffset + 1) % uniqueSeeds.length],
      ].filter(Boolean);
      seedArtists = Array.from(new Set([...pickedLang, ...pickedUser])).slice(0, 4);
    } else if (selectedLanguages.length > 0) {
      const start = Math.abs(seedNum * 2) % Math.max(1, languageSeedPool.length);
      for (let i = 0; i < 4 && i < languageSeedPool.length; i++) {
        seedArtists.push(languageSeedPool[(start + i) % languageSeedPool.length]);
      }
      seedArtists = Array.from(new Set(seedArtists));
    } else if (uniqueSeeds.length > 0) {
      const rotated =
        uniqueSeeds.length > 4
          ? [...uniqueSeeds.slice(seedNum % uniqueSeeds.length), ...uniqueSeeds.slice(0, seedNum % uniqueSeeds.length)]
          : uniqueSeeds;
      seedArtists = rotated.slice(0, 4);
    } else {
      const start = Math.abs(seedNum * 3) % DEFAULT_REC_ARTISTS.length;
      for (let i = 0; i < 4; i++) {
        seedArtists.push(DEFAULT_REC_ARTISTS[(start + i * 2) % DEFAULT_REC_ARTISTS.length]);
      }
    }

    try {
      const perArtistBuckets = await Promise.all(
        seedArtists.map(async (artistName) => {
          const [songsRes, albumsRes] = await Promise.allSettled([
            fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&media=music&entity=song&limit=10`,
              { signal: AbortSignal.timeout(6500) }
            ).then((r) => (r.ok ? r.json() : { results: [] })),
            fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&media=music&entity=album&limit=4`,
              { signal: AbortSignal.timeout(6500) }
            ).then((r) => (r.ok ? r.json() : { results: [] })),
          ]);

          const songs: Track[] = [];
          if (songsRes.status === 'fulfilled' && Array.isArray(songsRes.value?.results)) {
            for (const item of songsRes.value.results) {
              if (!item.trackName || !item.artistName) continue;
              const title = sanitizeText(item.trackName, 140);
              const artist = sanitizeText(item.artistName, 120);
              if (!title || excludeSet.has(title.toLowerCase())) continue;
              songs.push({
                id: `rec_it_${item.trackId || crypto.randomBytes(4).toString('hex')}`,
                title,
                artist,
                album: sanitizeText(item.collectionName, 120) || 'Single',
                genre: normalizeGenre(item.primaryGenreName),
                durationSec:
                  typeof item.trackTimeMillis === 'number' && item.trackTimeMillis > 5000
                    ? Math.max(15, Math.min(1200, Math.round(item.trackTimeMillis / 1000)))
                    : 210,
                coverUrl:
                  typeof item.artworkUrl100 === 'string'
                    ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                    : '',
                audioType: 'youtube',
                audioUrl: '',
                chunkCount: 0,
                mimeType: 'audio/mpeg',
                fileSizeBytes: 0,
                uploaderUid: 'axiar_recs',
                uploaderName: 'AXIAR Mix',
                isPublic: true,
                playCount: 0,
                createdAtMs: Date.now(),
              });
            }
          }

          const albums: AlbumCollection[] = [];
          if (albumsRes.status === 'fulfilled' && Array.isArray(albumsRes.value?.results)) {
            for (const item of albumsRes.value.results) {
              if (!item.collectionId || !item.collectionName) continue;
              albums.push({
                id: `alb_it_${item.collectionId}`,
                externalAlbumId: String(item.collectionId),
                title: sanitizeText(item.collectionName, 120) || 'Album',
                artist: sanitizeText(item.artistName, 100) || artistName,
                coverUrl:
                  typeof item.artworkUrl100 === 'string'
                    ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                    : '',
                releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
                releaseDate: typeof item.releaseDate === 'string' ? item.releaseDate : undefined,
                genre: normalizeGenre(item.primaryGenreName),
                trackCount: Math.max(1, Number(item.trackCount) || 1),
                source: 'global',
                sourceUrl: item.collectionViewUrl || undefined,
                tracks: [],
              });
            }
          }

          return { songs, albums };
        })
      );

      // Interleave songs across artists so the feed feels like a true radio/Made-For-You mix
      const recommendations: Track[] = [];
      const seenTracks = new Set<string>();
      for (let round = 0; round < 10 && recommendations.length < limit; round++) {
        for (const bucket of perArtistBuckets) {
          const song = bucket.songs[round];
          if (!song) continue;
          const key = `${song.title.toLowerCase()}::${song.artist.toLowerCase()}`;
          if (seenTracks.has(key)) continue;
          seenTracks.add(key);
          recommendations.push(song);
          if (recommendations.length >= limit) break;
        }
      }

      const recommendedAlbums: AlbumCollection[] = [];
      const seenAlbums = new Set<string>();
      for (let round = 0; round < 4 && recommendedAlbums.length < 12; round++) {
        for (const bucket of perArtistBuckets) {
          const alb = bucket.albums[round];
          if (!alb || seenAlbums.has(alb.id)) continue;
          seenAlbums.add(alb.id);
          recommendedAlbums.push(alb);
          if (recommendedAlbums.length >= 12) break;
        }
      }

      const langSummary = selectedLanguages.length > 0 ? formatLanguageNames(selectedLanguages) : '';
      res.json({
        ok: true,
        personalized,
        languages: selectedLanguages,
        seedArtists,
        reason: langSummary
          ? `${langSummary} mix · featuring ${seedArtists.slice(0, 3).join(', ')}`
          : personalized
            ? `Tailored from ${seedArtists.slice(0, 3).join(', ')} & your library`
            : `Global & Indian hits featuring ${seedArtists.slice(0, 3).join(', ')}`,
        recommendations,
        recommendedAlbums,
      });
    } catch {
      res.json({
        ok: true,
        personalized: false,
        seedArtists,
        reason: 'Global music mix',
        recommendations: [],
        recommendedAlbums: [],
      });
    }
  });

  // Curated Recommendation & Live Top 50 Chart Playlist Resolver (auto-updates daily!)
  const curatedPlaylistServerCache = new Map<string, { at: number; tracks: Track[] }>();
  const fetchLiveTop50Rss = async (
    country: 'in' | 'us',
    sourceTag: 'spotify' | 'youtube'
  ): Promise<Track[]> => {
    try {
      const resp = await fetch(`https://itunes.apple.com/${country}/rss/topsongs/limit=50/json`, {
        signal: AbortSignal.timeout(7000),
      });
      if (!resp.ok) return [];
      const data = (await resp.json()) as {
        feed?: {
          entry?: Array<{
            id?: { attributes?: { ['im:id']?: string } };
            ['im:name']?: { label?: string };
            ['im:artist']?: { label?: string };
            ['im:collection']?: { ['im:name']?: { label?: string } };
            ['im:image']?: Array<{ label?: string }>;
            category?: { attributes?: { label?: string } };
          }>;
        };
      };
      const entries = Array.isArray(data?.feed?.entry) ? data.feed.entry : [];
      return entries
        .filter((e) => e['im:name']?.label && e['im:artist']?.label)
        .map((e, idx) => {
          const imgs = Array.isArray(e['im:image']) ? e['im:image'] : [];
          const rawArt = imgs[imgs.length - 1]?.label || imgs[0]?.label || '';
          const art = rawArt.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
          const tid = e.id?.attributes?.['im:id'] || `${country}_${idx}`;
          return {
            id: `chart_${country}_${tid}`,
            title: sanitizeText(e['im:name']?.label, 140),
            artist: sanitizeText(e['im:artist']?.label, 120),
            album: sanitizeText(e['im:collection']?.['im:name']?.label, 120) || 'Top 50 Chart',
            durationSec: 210,
            genre: normalizeGenre(e.category?.attributes?.label),
            coverUrl: art,
            audioType: 'youtube' as const,
            audioUrl: '',
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'axiar_charts',
            uploaderName: sourceTag === 'youtube' ? 'YT Music & Spotify' : 'Spotify Top 50',
            isPublic: true,
            playCount: Math.max(1000, (55 - idx) * 1850),
            createdAtMs: Date.now() - idx * 400,
            externalSource: sourceTag,
          } satisfies Track;
        });
    } catch {
      return [];
    }
  };

  app.get('/api/music/curated-playlist', async (req, res) => {
    const rawQueries = sanitizeText(req.query.queries, 640);
    const rawLanguages = sanitizeText(req.query.languages, 160);
    const chartFeed = sanitizeText(req.query.chartFeed, 40).toLowerCase();
    const limit = Math.max(8, Math.min(50, Number(req.query.limit) || 24));
    const queries = rawQueries
      .split('|')
      .map((q) => q.trim())
      .filter((q) => q.length >= 2)
      .slice(0, 8);

    if (queries.length === 0 && !chartFeed) {
      res.json({ ok: true, tracks: [] });
      return;
    }

    const cacheKey = `${chartFeed}__${queries.join('|').toLowerCase()}__${rawLanguages.toLowerCase()}__${limit}`;
    const cached = curatedPlaylistServerCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) {
      res.json({ ok: true, tracks: cached.tracks, cached: true });
      return;
    }

    try {
      const wantInChart =
        chartFeed === 'spotify-vol1' ||
        chartFeed === 'ytmusic-vol2' ||
        chartFeed === 'hindi-top-50';
      const wantUsChart =
        chartFeed === 'spotify-vol1' ||
        chartFeed === 'ytmusic-vol2' ||
        chartFeed === 'english-top-50';

      const sourceTag: 'spotify' | 'youtube' = chartFeed === 'ytmusic-vol2' ? 'youtube' : 'spotify';
      const perQueryLimit = limit >= 40 ? 18 : 12;
      const storefront =
        chartFeed === 'english-top-50'
          ? 'US'
          : rawLanguages.toLowerCase().includes('hindi') ||
              rawLanguages.toLowerCase().includes('punjabi') ||
              chartFeed === 'hindi-top-50' ||
              chartFeed === 'punjabi-top-50'
            ? 'IN'
            : 'IN';

      const [inChartTracks, usChartTracks, ...queryBuckets] = await Promise.all([
        wantInChart ? fetchLiveTop50Rss('in', sourceTag) : Promise.resolve([] as Track[]),
        wantUsChart ? fetchLiveTop50Rss('us', sourceTag) : Promise.resolve([] as Track[]),
        ...queries.map(async (q, qIdx) => {
          try {
            const cCode = chartFeed === 'spotify-vol1' || chartFeed === 'ytmusic-vol2'
              ? qIdx % 2 === 0
                ? 'IN'
                : 'US'
              : storefront;
            const resp = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${perQueryLimit}&country=${cCode}`,
              { signal: AbortSignal.timeout(7000) }
            );
            if (!resp.ok) return [] as Track[];
            const data = (await resp.json()) as { results?: Array<Record<string, unknown>> };
            const rows = Array.isArray(data.results) ? data.results : [];
            return rows
              .filter((r) => typeof r.trackName === 'string' && typeof r.artistName === 'string')
              .map((r, idx) => {
                const art = String(r.artworkUrl100 || r.artworkUrl60 || '').replace(/100x100bb/i, '600x600bb');
                const ms = Number(r.trackTimeMillis) || 210000;
                return {
                  id: `curated_it_${String(r.trackId || `${qIdx}_${idx}_${Date.now()}`)}`,
                  title: String(r.trackName),
                  artist: String(r.artistName),
                  album: String(r.collectionName || 'Single'),
                  durationSec: Math.max(30, Math.round(ms / 1000)),
                  genre: normalizeGenre(
                    typeof r.primaryGenreName === 'string' ? r.primaryGenreName : undefined
                  ),
                  coverUrl: art,
                  audioType: 'youtube' as const,
                  audioUrl: '',
                  chunkCount: 0,
                  mimeType: 'audio/mpeg',
                  fileSizeBytes: 0,
                  uploaderUid: 'axiar_curated',
                  uploaderName: sourceTag === 'youtube' ? 'YT Music & Spotify' : 'AXIAR Curated',
                  isPublic: true,
                  playCount: Math.max(500, (30 - idx) * 900),
                  createdAtMs: Date.now() - idx * 500,
                  externalSource: sourceTag,
                } satisfies Track;
              });
          } catch {
            return [] as Track[];
          }
        }),
      ]);

      const merged: Track[] = [];
      const seen = new Set<string>();
      const pushUnique = (item?: Track) => {
        if (!item || merged.length >= limit) return;
        const cleanT = item.title.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
        const cleanA = item.artist.toLowerCase().split(/[,&]/)[0]?.trim() || item.artist.toLowerCase().trim();
        const key = `${cleanT}__${cleanA}`;
        if (seen.has(key)) return;
        seen.add(key);
        merged.push(item);
      };

      // Interleave live Top 50 charts first so Top 50 Vol 1 / Vol 2 always have the latest fresh hits
      if (chartFeed === 'spotify-vol1') {
        for (let i = 0; i < 30 && merged.length < limit; i++) {
          pushUnique(inChartTracks[i]);
          pushUnique(usChartTracks[i]);
        }
      } else if (chartFeed === 'ytmusic-vol2') {
        for (let i = 0; i < 30 && merged.length < limit; i++) {
          pushUnique(usChartTracks[i + 10] || usChartTracks[i]);
          pushUnique(inChartTracks[i + 12] || inChartTracks[i]);
        }
      } else if (chartFeed === 'hindi-top-50') {
        for (let i = 0; i < 28 && merged.length < limit; i++) {
          pushUnique(inChartTracks[i]);
        }
      } else if (chartFeed === 'english-top-50') {
        for (let i = 0; i < 35 && merged.length < limit; i++) {
          pushUnique(usChartTracks[i]);
        }
      }

      // Fill remaining slots round-robin from curated artist/genre buckets up to exact target (e.g. 50)
      for (let round = 0; round < perQueryLimit && merged.length < limit; round++) {
        for (const bucket of queryBuckets) {
          pushUnique(bucket[round]);
          if (merged.length >= limit) break;
        }
      }

      if (curatedPlaylistServerCache.size > 60) {
        const firstKey = curatedPlaylistServerCache.keys().next().value;
        if (firstKey) curatedPlaylistServerCache.delete(firstKey);
      }
      curatedPlaylistServerCache.set(cacheKey, { at: Date.now(), tracks: merged });
      res.json({ ok: true, tracks: merged, total: merged.length });
    } catch {
      res.json({ ok: true, tracks: [] });
    }
  });

  // ============================================================================
  // 2. SPOTIFY OAUTH2 + FULL ACCOUNT / FEED / PLAYLIST SYNC
  // ============================================================================
  function getSpotifyConfig() {
    const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
    const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
    const baseUrl = getAppBaseUrl();
    return {
      clientId,
      clientSecret,
      oauthConfigured: Boolean(clientId && clientSecret),
      callbackUrl: `${baseUrl}/api/spotify/callback`,
    };
  }

  function extractSpotifySessionToken(req: express.Request): string | null {
    return extractBearer(req) || getCookie(req, SPOTIFY_SESSION_COOKIE);
  }

  async function refreshSpotifySessionIfNeeded(session: SpotifySession): Promise<boolean> {
    if (session.expiresAt > Date.now() + 60_000) return true;
    const cfg = getSpotifyConfig();
    if (!cfg.oauthConfigured || !session.refreshToken) return false;
    try {
      const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
      const resp = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.refreshToken,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) return false;
      const data = (await resp.json()) as {
        access_token?: string;
        expires_in?: number;
        refresh_token?: string;
      };
      if (!data.access_token) return false;
      session.accessToken = data.access_token;
      session.expiresAt = Date.now() + Math.max(300, Number(data.expires_in) || 3600) * 1000;
      if (data.refresh_token) session.refreshToken = data.refresh_token;
      return true;
    } catch {
      return false;
    }
  }

  app.get('/api/spotify/status', (req, res) => {
    const cfg = getSpotifyConfig();
    const token = extractSpotifySessionToken(req);
    const session = token ? spotifySessions.get(token) ?? null : null;
    res.json({
      oauthConfigured: cfg.oauthConfigured,
      callbackUrl: cfg.callbackUrl,
      connected: Boolean(session),
      user: session?.user ?? null,
    });
  });

  app.get('/api/spotify/auth-url', (_req, res) => {
    const cfg = getSpotifyConfig();
    if (!cfg.oauthConfigured) {
      res.status(503).json({
        error:
          'Spotify OAuth is not configured on the server yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings -> Secrets, or use Instant Profile / Playlist Sync below!',
        callbackUrl: cfg.callbackUrl,
      });
      return;
    }

    const state = crypto.randomBytes(20).toString('hex');
    pendingSpotifyStates.set(state, {
      createdAt: Date.now(),
      redirectUri: cfg.callbackUrl,
      status: 'pending',
    });

    const paramsObj = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.clientId,
      redirect_uri: cfg.callbackUrl,
      state,
      scope:
        'user-read-private user-library-read playlist-read-private playlist-read-collaborative user-top-read user-read-recently-played user-follow-read',
      show_dialog: 'true',
    });

    res.json({
      url: `https://accounts.spotify.com/authorize?${paramsObj.toString()}`,
      state,
      callbackUrl: cfg.callbackUrl,
    });
  });

  app.get('/api/spotify/poll', (req, res) => {
    const state = sanitizeText(req.query.state, 80);
    const pending = pendingSpotifyStates.get(state);
    if (!pending) {
      res.json({ status: 'invalid' });
      return;
    }
    if (Date.now() - pending.createdAt > 10 * 60 * 1000) {
      pendingSpotifyStates.delete(state);
      res.json({ status: 'expired' });
      return;
    }
    if (pending.status === 'completed' && pending.sessionToken && pending.user) {
      const payload = {
        status: 'completed',
        sessionToken: pending.sessionToken,
        user: pending.user,
      };
      pendingSpotifyStates.delete(state);
      res.json(payload);
      return;
    }
    if (pending.status === 'error') {
      const err = pending.error || 'Spotify authorization failed.';
      pendingSpotifyStates.delete(state);
      res.json({ status: 'error', error: err });
      return;
    }
    res.json({ status: 'pending' });
  });

  app.get(['/api/spotify/callback', '/api/spotify/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';

    const pending = pendingSpotifyStates.get(state);
    if (!pending) {
      res.status(400).send('<p>Invalid or expired Spotify authorization session. Close this window and retry.</p>');
      return;
    }

    if (errParam || !code) {
      pending.status = 'error';
      pending.error = errParam ? `Spotify cancelled: ${errParam}` : 'Missing Spotify authorization code.';
      res.status(400).send('<p>Spotify sign-in was cancelled. You can close this window.</p>');
      return;
    }

    const cfg = getSpotifyConfig();
    if (!cfg.oauthConfigured) {
      pending.status = 'error';
      pending.error = 'Spotify OAuth credentials are not configured.';
      res.status(503).send('<p>Spotify OAuth credentials not configured.</p>');
      return;
    }

    try {
      const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
      const tokenResp = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: pending.redirectUri,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!tokenResp.ok) {
        pending.status = 'error';
        pending.error = 'Could not exchange Spotify authorization code.';
        res.status(502).send('<p>Spotify token exchange failed. Check Redirect URI in Spotify Dashboard.</p>');
        return;
      }

      const tokenJson = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!tokenJson.access_token) {
        pending.status = 'error';
        pending.error = 'Spotify did not return an access token.';
        res.status(502).send('<p>Spotify access token missing.</p>');
        return;
      }

      const meResp = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!meResp.ok) {
        pending.status = 'error';
        pending.error = 'Could not load Spotify profile.';
        res.status(502).send('<p>Could not read Spotify profile.</p>');
        return;
      }

      const me = (await meResp.json()) as {
        id?: string;
        display_name?: string;
        email?: string;
        product?: string;
        external_urls?: { spotify?: string };
        images?: Array<{ url?: string }>;
      };

      const profile: SpotifyUserProfile = {
        id: sanitizeText(me.id, 80) || 'spotify_user',
        displayName: sanitizeText(me.display_name, 80) || 'Spotify Listener',
        email: typeof me.email === 'string' ? me.email : null,
        avatarUrl:
          Array.isArray(me.images) && me.images[0]?.url && /^https?:\/\//i.test(me.images[0].url)
            ? me.images[0].url
            : null,
        product: typeof me.product === 'string' ? me.product : null,
        profileUrl:
          me.external_urls?.spotify && /^https?:\/\//i.test(me.external_urls.spotify)
            ? me.external_urls.spotify
            : null,
      };

      const sessionToken = crypto.randomBytes(28).toString('hex');
      spotifySessions.set(sessionToken, {
        user: profile,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token || null,
        expiresAt: Date.now() + Math.max(300, Number(tokenJson.expires_in) || 3600) * 1000,
      });

      pending.status = 'completed';
      pending.sessionToken = sessionToken;
      pending.user = profile;

      res.setHeader(
        'Set-Cookie',
        `${SPOTIFY_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=2592000`
      );

      const safePayload = JSON.stringify({
        type: 'AXIAR_SPOTIFY_AUTH_SUCCESS',
        sessionToken,
        user: profile,
      }).replace(/</g, '\\u003c');

      res.send(`<!doctype html><html><body style="background:#070b14;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;">
        <div>
          <h2 style="color:#1DB954;margin:0 0 8px;">Spotify Connected to AXIAR v7.0</h2>
          <p style="color:#cbd5e1;font-size:13px;">Importing your liked songs, playlists, and feed...</p>
        </div>
        <script>
          const payload = ${safePayload};
          try {
            if (typeof BroadcastChannel !== 'undefined') {
              const ch = new BroadcastChannel('${SPOTIFY_AUTH_CHANNEL}');
              ch.postMessage(payload);
              ch.close();
            }
          } catch {}
          try {
            if (window.opener) {
              window.opener.postMessage(payload, '*');
            }
          } catch {}
          setTimeout(() => { try { window.close(); } catch {} }, 450);
        </script>
      </body></html>`);
    } catch {
      pending.status = 'error';
      pending.error = 'Unexpected error connecting Spotify.';
      res.status(500).send('<p>Could not finish Spotify sign-in. Close this tab and try again.</p>');
    }
  });

  app.get('/api/spotify/sync', async (req, res) => {
    const token = extractSpotifySessionToken(req);
    const session = token ? spotifySessions.get(token) ?? null : null;
    if (!session) {
      res.status(401).json({ error: 'Connect your Spotify account first.' });
      return;
    }

    const ok = await refreshSpotifySessionIfNeeded(session);
    if (!ok) {
      res.status(401).json({ error: 'Spotify session expired. Please reconnect Spotify.' });
      return;
    }

    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const spGet = async <T,>(endpoint: string): Promise<T | null> => {
      try {
        const r = await fetch(`https://api.spotify.com/v1${endpoint}`, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) return null;
        return (await r.json()) as T;
      } catch {
        return null;
      }
    };

    const [
      savedPage1,
      savedPage2,
      topShortJson,
      topMedJson,
      recentJson,
      playlistsJson,
      savedAlbumsJson,
      topArtistsJson,
      followedArtistsJson,
    ] = await Promise.all([
      spGet<{ items?: Array<{ track?: Record<string, unknown> }> }>('/me/tracks?limit=50&offset=0'),
      spGet<{ items?: Array<{ track?: Record<string, unknown> }> }>('/me/tracks?limit=50&offset=50'),
      spGet<{ items?: Array<Record<string, unknown>> }>('/me/top/tracks?limit=30&time_range=short_term'),
      spGet<{ items?: Array<Record<string, unknown>> }>('/me/top/tracks?limit=30&time_range=medium_term'),
      spGet<{ items?: Array<{ track?: Record<string, unknown> }> }>('/me/player/recently-played?limit=40'),
      spGet<{
        items?: Array<{
          id?: string;
          name?: string;
          images?: Array<{ url?: string }>;
          external_urls?: { spotify?: string };
        }>;
      }>('/me/playlists?limit=15'),
      spGet<{
        items?: Array<{
          album?: {
            id?: string;
            name?: string;
            release_date?: string;
            total_tracks?: number;
            artists?: Array<{ name?: string }>;
            images?: Array<{ url?: string }>;
            external_urls?: { spotify?: string };
            tracks?: { items?: Array<Record<string, unknown>> };
          };
        }>;
      }>('/me/albums?limit=25'),
      spGet<{
        items?: Array<{
          id?: string;
          name?: string;
          genres?: string[];
          images?: Array<{ url?: string }>;
          followers?: { total?: number };
          external_urls?: { spotify?: string };
        }>;
      }>('/me/top/artists?limit=20'),
      spGet<{
        artists?: {
          items?: Array<{
            id?: string;
            name?: string;
            genres?: string[];
            images?: Array<{ url?: string }>;
            followers?: { total?: number };
            external_urls?: { spotify?: string };
          }>;
        };
      }>('/me/following?type=artist&limit=25'),
    ]);

    const likedTracks = [...(savedPage1?.items || []), ...(savedPage2?.items || [])]
      .map((entry, idx) => (entry.track ? mapSpotifyTrackItem(entry.track, idx, 'liked') : null))
      .filter((t): t is Track => Boolean(t));

    const seenTopIds = new Set<string>();
    const topTracks = [...(topShortJson?.items || []), ...(topMedJson?.items || [])]
      .map((item, idx) => mapSpotifyTrackItem(item, idx, 'top'))
      .filter((t): t is Track => {
        if (!t || seenTopIds.has(t.id)) return false;
        seenTopIds.add(t.id);
        return true;
      });

    const recentTracks = (recentJson?.items || [])
      .map((entry, idx) => (entry.track ? mapSpotifyTrackItem(entry.track, idx, 'recent') : null))
      .filter((t): t is Track => Boolean(t));

    const rawPlaylists = (playlistsJson?.items || []).slice(0, 12);
    const playlistTracksResults = await Promise.all(
      rawPlaylists.map(async (pl) => {
        if (!pl.id) return null;
        const tracksData = await spGet<{ items?: Array<{ track?: Record<string, unknown> }> }>(
          `/playlists/${encodeURIComponent(pl.id)}/tracks?limit=50`
        );
        const tracks = (tracksData?.items || [])
          .map((it, i) => (it.track ? mapSpotifyTrackItem(it.track, i, `pl_${pl.id}`) : null))
          .filter((t): t is Track => Boolean(t));
        const coverUrl =
          (Array.isArray(pl.images) && pl.images[0]?.url && /^https?:\/\//i.test(pl.images[0].url)
            ? pl.images[0].url
            : tracks[0]?.coverUrl) || '';
        const playlistObj: ImportedExternalPlaylist = {
          id: `sp_pl_${pl.id}`,
          source: 'spotify',
          sourceUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`,
          title: sanitizeText(pl.name, 120) || 'Spotify Playlist',
          coverUrl,
          tracks,
          importedAtMs: Date.now(),
        };
        return playlistObj;
      })
    );

    const playlists = playlistTracksResults.filter(
      (p): p is ImportedExternalPlaylist => Boolean(p && p.tracks.length > 0)
    );

    const savedAlbums: SpotifySavedAlbum[] = (savedAlbumsJson?.items || [])
      .map((entry, aIdx) => {
        const alb = entry.album;
        if (!alb || !alb.id || !alb.name) return null;
        const albumCover =
          (Array.isArray(alb.images) && alb.images[0]?.url && /^https?:\/\//i.test(alb.images[0].url)
            ? alb.images[0].url
            : '') || '';
        const albumArtist =
          (Array.isArray(alb.artists) ? alb.artists.map((a) => a.name).filter(Boolean).join(', ') : '') ||
          'Spotify Artist';
        const albumTracks: Track[] = (alb.tracks?.items || [])
          .map((tr, tIdx) => {
            const enriched = {
              ...tr,
              album: {
                name: alb.name,
                images: alb.images || [],
              },
            };
            return mapSpotifyTrackItem(enriched, tIdx + aIdx * 30, `alb_${alb.id}`);
          })
          .filter((t): t is Track => Boolean(t));
        const obj: SpotifySavedAlbum = {
          id: `sp_alb_${alb.id}`,
          title: sanitizeText(alb.name, 120) || 'Spotify Album',
          artist: sanitizeText(albumArtist, 100) || 'Spotify Artist',
          coverUrl: albumCover,
          releaseDate: typeof alb.release_date === 'string' ? alb.release_date : undefined,
          totalTracks: Math.max(albumTracks.length, Number(alb.total_tracks) || 0),
          sourceUrl: alb.external_urls?.spotify || `https://open.spotify.com/album/${alb.id}`,
          tracks: albumTracks,
        };
        return obj;
      })
      .filter((a): a is SpotifySavedAlbum => Boolean(a));

    const artistMap = new Map<string, SpotifyArtistSummary>();
    const rawArtists = [
      ...(topArtistsJson?.items || []),
      ...(followedArtistsJson?.artists?.items || []),
    ];
    for (const art of rawArtists) {
      if (!art?.id || !art?.name || artistMap.has(art.id)) continue;
      artistMap.set(art.id, {
        id: `sp_art_${art.id}`,
        name: sanitizeText(art.name, 100) || 'Artist',
        avatarUrl:
          (Array.isArray(art.images) && art.images[0]?.url && /^https?:\/\//i.test(art.images[0].url)
            ? art.images[0].url
            : '') || '',
        genres: Array.isArray(art.genres) ? art.genres.slice(0, 4).map((g) => sanitizeText(g, 32)).filter(Boolean) : [],
        followers: typeof art.followers?.total === 'number' ? art.followers.total : undefined,
        sourceUrl: art.external_urls?.spotify || `https://open.spotify.com/artist/${art.id}`,
      });
    }
    const topArtists = Array.from(artistMap.values()).slice(0, 30);

    const summary: SpotifySyncSummary = {
      profile: session.user,
      likedTracks,
      topTracks,
      recentTracks,
      playlists,
      savedAlbums,
      topArtists,
      syncedAtMs: Date.now(),
    };

    res.json({ ok: true, sync: summary });
  });

  app.post('/api/spotify/disconnect', (req, res) => {
    const token = extractSpotifySessionToken(req);
    if (token) spotifySessions.delete(token);
    res.setHeader(
      'Set-Cookie',
      `${SPOTIFY_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`
    );
    res.json({ ok: true });
  });

  // Auto-import public Spotify profile (all public playlists) OR single Spotify/YT Music link
  app.post('/api/spotify/import-profile', async (req, res) => {
    let rawUrl = sanitizeText((req.body as { url?: unknown })?.url, 1000);
    if (!rawUrl) {
      res.status(400).json({ error: 'Paste a public Spotify profile, playlist, album, or YouTube Music link.' });
      return;
    }

    const spUriMatch = /^spotify:(?:user:[^:]+:)?(playlist|album|track|artist|user):([a-zA-Z0-9_.-]{4,80})$/i.exec(
      rawUrl
    );
    if (spUriMatch) {
      rawUrl = `https://open.spotify.com/${spUriMatch[1].toLowerCase()}/${spUriMatch[2]}`;
    } else if (
      !/^https?:\/\//i.test(rawUrl) &&
      /^(open\.spotify\.com|play\.spotify\.com|spotify\.link|spoti\.fi|spotify\.app\.link|(www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i.test(
        rawUrl
      )
    ) {
      rawUrl = `https://${rawUrl}`;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Please enter a valid Spotify or YouTube Music URL.' });
      return;
    }

    if (/^(spotify\.link|spoti\.fi|spotify\.app\.link)$/i.test(parsed.hostname)) {
      try {
        const redir = await fetch(parsed.toString(), {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (redir.url) {
          rawUrl = redir.url;
          parsed = new URL(redir.url);
        }
      } catch {
        // Proceed with original URL
      }
    }

    const host = parsed.hostname.toLowerCase();
    // Handle Spotify User Profile URL (e.g. https://open.spotify.com/user/... or /intl-en/user/...)
    if (host === 'open.spotify.com' && /^\/(?:intl-[a-z-]+\/)?user\/[a-zA-Z0-9._-]+/i.test(parsed.pathname)) {
      try {
        const resp = await fetch(parsed.toString(), {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(9000),
        });
        if (!resp.ok) {
          res.status(404).json({ error: 'Could not read that Spotify profile. Make sure it has public playlists.' });
          return;
        }
        const html = await resp.text();
        const playlistIds = Array.from(
          new Set(Array.from(html.matchAll(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{16,30})/g), (m) => m[1]))
        ).slice(0, 6);

        if (playlistIds.length === 0) {
          res.status(404).json({
            error:
              'No public playlists were visible on that profile page. Paste a direct Spotify playlist link instead!',
          });
          return;
        }

        const importedPlaylists: ImportedExternalPlaylist[] = [];
        for (const pid of playlistIds) {
          const ext = await extractExternalPlaylist(`https://open.spotify.com/playlist/${pid}`);
          if (ext.ok && ext.playlist.tracks.length > 0) {
            importedPlaylists.push({
              ...ext.playlist,
              tracks: ext.playlist.tracks.map((t, i) => ({
                id: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album || ext.playlist.title,
                genre: 'Pop',
                durationSec: t.durationSec || 200,
                coverUrl: t.coverUrl || ext.playlist.coverUrl,
                audioType: 'youtube',
                audioUrl: t.youtubeVideoId ? `https://www.youtube.com/watch?v=${t.youtubeVideoId}` : '',
                chunkCount: 0,
                mimeType: 'audio/mpeg',
                fileSizeBytes: 0,
                uploaderUid: 'spotify_profile',
                uploaderName: 'Spotify Sync',
                isPublic: false,
                playCount: 0,
                createdAtMs: Date.now() - i * 300,
                youtubeVideoId: t.youtubeVideoId,
                externalSource: 'spotify',
              })),
            });
          }
        }

        if (importedPlaylists.length === 0) {
          res.status(404).json({ error: 'Could not import public playlists from that profile.' });
          return;
        }

        res.json({ ok: true, playlists: importedPlaylists });
        return;
      } catch {
        res.status(502).json({ error: 'Failed to load that Spotify profile right now.' });
        return;
      }
    }

    // Standard Spotify / YouTube Music playlist, album, or track import
    const extracted = await extractExternalPlaylist(rawUrl);
    if (!extracted.ok) {
      res.status(extracted.status).json({ error: extracted.error });
      return;
    }

    const normalized: ImportedExternalPlaylist = {
      ...extracted.playlist,
      tracks: extracted.playlist.tracks.map((t, i) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album || extracted.playlist.title,
        genre: 'Pop',
        durationSec: t.durationSec || 200,
        coverUrl: t.coverUrl || extracted.playlist.coverUrl,
        audioType: 'youtube',
        audioUrl: t.youtubeVideoId ? `https://www.youtube.com/watch?v=${t.youtubeVideoId}` : '',
        chunkCount: 0,
        mimeType: 'audio/mpeg',
        fileSizeBytes: 0,
        uploaderUid: extracted.playlist.source === 'spotify' ? 'spotify_sync' : 'yt_sync',
        uploaderName: extracted.playlist.source === 'spotify' ? 'Spotify Sync' : 'YT Music Sync',
        isPublic: false,
        playCount: 0,
        createdAtMs: Date.now() - i * 300,
        youtubeVideoId: t.youtubeVideoId,
        externalSource: t.externalSource,
      })),
    };

    res.json({ ok: true, playlists: [normalized] });
  });

  // Helper: Resolve either verified Firebase user OR Quick Local Profile (strictly non-Host)
  async function resolveChatActor(req: express.Request): Promise<VerifiedFirebaseUser | null> {
    const firebaseUser = await verifyFirebaseUser(extractBearer(req));
    if (firebaseUser) return firebaseUser;

    const body = (req.body || {}) as { localProfile?: { id?: unknown; displayName?: unknown } };
    const rawId = sanitizeText(
      body.localProfile?.id || req.headers['x-axiar-local-uid'] || req.query.localUid,
      96
    ).replace(/[^a-zA-Z0-9_-]/g, '');
    const rawName = sanitizeText(
      body.localProfile?.displayName || req.headers['x-axiar-local-name'] || req.query.localName,
      60
    );

    if (rawId && rawName) {
      return {
        uid: rawId.startsWith('local_') ? rawId : `local_${rawId}`,
        email: '',
        emailVerified: false,
        displayName: rawName,
        photoUrl: null,
        isHost: false,
      };
    }
    return null;
  }

  // ============================================================================
  // 3. REAL-TIME PUBLIC LOUNGE CHAT, PRIVATE 1-ON-1 HOST CHAT & FEEDBACK
  // ============================================================================
  app.get('/api/chat/public', (_req, res) => {
    const messages = readJsonArray<ChatMessage>(PUBLIC_CHAT_FILE).slice(-80);
    res.json({ ok: true, messages, onlineCount: Math.max(1, clients.size) });
  });

  app.post('/api/chat/public', async (req, res) => {
    const user = await resolveChatActor(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in with Google or a Quick Profile to chat in the AXIAR Public Lounge.' });
      return;
    }

    const body = (req.body || {}) as { text?: unknown; sharedTrack?: unknown };
    const text = sanitizeText(body.text, 600);
    const sharedTrack = sanitizeSharedTrack(body.sharedTrack);
    if (!text && !sharedTrack) {
      res.status(400).json({ error: 'Enter a message or share a track.' });
      return;
    }

    const msg: ChatMessage = {
      id: `pub_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      room: 'public',
      senderUid: user.uid,
      senderName: user.displayName,
      senderPhotoUrl: user.photoUrl,
      isHost: user.isHost,
      text: text || `Shared a track: ${sharedTrack?.title}`,
      sharedTrack,
      createdAtMs: Date.now(),
    };

    const existing = readJsonArray<ChatMessage>(PUBLIC_CHAT_FILE);
    const next = [...existing, msg].slice(-120);
    writeJsonAtomic(dataDir, PUBLIC_CHAT_FILE, next);

    broadcastAll({ type: 'chat:public', message: msg });
    if (user.isHost) {
      const notif: AppNotification = {
        id: `notif_pub_${msg.id}`,
        title: 'Host message in Public Lounge',
        message: `${user.displayName}: ${msg.text.slice(0, 90)}`,
        category: 'chat',
        createdAtMs: Date.now(),
        read: false,
        actionView: 'connect',
      };
      broadcastAll({ type: 'notification:new', notification: notif });
    }

    res.status(201).json({ ok: true, message: msg });
  });

  // Private 1-on-1 Chat with Host (strictly isolated per user; Host sees all threads)
  app.get('/api/chat/private', async (req, res) => {
    const user = await resolveChatActor(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in with Google or a Quick Profile to start a private chat with the Host.' });
      return;
    }

    const allPrivate = readJsonArray<ChatMessage>(PRIVATE_CHAT_FILE);

    if (user.isHost) {
      const threadMap = new Map<string, PrivateChatThreadSummary>();
      for (const m of allPrivate) {
        if (!m.threadUid) continue;
        const existing = threadMap.get(m.threadUid);
        const listenerName = !m.isHost ? m.senderName : existing?.userName || 'AXIAR Listener';
        const listenerPhoto = !m.isHost ? m.senderPhotoUrl : existing?.userPhotoUrl || null;
        threadMap.set(m.threadUid, {
          threadUid: m.threadUid,
          userName: listenerName,
          userPhotoUrl: listenerPhoto,
          lastMessage: m.text,
          lastMessageAtMs: m.createdAtMs,
          messageCount: (existing?.messageCount || 0) + 1,
        });
      }
      const threads = Array.from(threadMap.values()).sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      const requestedThread = sanitizeText(req.query.threadUid, 128) || threads[0]?.threadUid || '';
      const messages = requestedThread
        ? allPrivate.filter((m) => m.threadUid === requestedThread).slice(-100)
        : [];
      res.json({ ok: true, isHost: true, threads, activeThreadUid: requestedThread, messages });
      return;
    }

    // Non-host listener strictly sees ONLY their own private thread
    const messages = allPrivate.filter((m) => m.threadUid === user.uid).slice(-100);
    res.json({ ok: true, isHost: false, threads: [], activeThreadUid: user.uid, messages });
  });

  app.post('/api/chat/private', async (req, res) => {
    const user = await resolveChatActor(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in with Google or a Quick Profile to message the Host privately.' });
      return;
    }

    const body = (req.body || {}) as { text?: unknown; threadUid?: unknown; sharedTrack?: unknown };
    const text = sanitizeText(body.text, 800);
    const sharedTrack = sanitizeSharedTrack(body.sharedTrack);
    if (!text && !sharedTrack) {
      res.status(400).json({ error: 'Enter a message or attach a song.' });
      return;
    }

    const targetThreadUid = user.isHost ? sanitizeText(body.threadUid, 128) : user.uid;
    if (!targetThreadUid) {
      res.status(400).json({ error: 'Select a listener conversation to reply to.' });
      return;
    }

    const msg: ChatMessage = {
      id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      room: 'private',
      threadUid: targetThreadUid,
      senderUid: user.uid,
      senderName: user.displayName,
      senderPhotoUrl: user.photoUrl,
      isHost: user.isHost,
      text: text || `Shared a track: ${sharedTrack?.title}`,
      sharedTrack,
      createdAtMs: Date.now(),
    };

    const allPrivate = readJsonArray<ChatMessage>(PRIVATE_CHAT_FILE);
    const next = [...allPrivate, msg].slice(-400);
    writeJsonAtomic(dataDir, PRIVATE_CHAT_FILE, next);

    sendPrivateToThreadAndHost(targetThreadUid, { type: 'chat:private', message: msg });

    const notif: AppNotification = {
      id: `notif_dm_${msg.id}`,
      title: user.isHost ? 'Private reply from Host (Pratyaksh)' : `Private message from ${user.displayName}`,
      message: msg.text.slice(0, 100),
      category: 'chat',
      createdAtMs: Date.now(),
      read: false,
      actionView: 'connect',
    };
    sendPrivateToThreadAndHost(targetThreadUid, { type: 'notification:new', notification: notif });

    res.status(201).json({ ok: true, message: msg });
  });

  // Public & Private Feedback + Song Requests
  app.get('/api/feedback', async (req, res) => {
    const user = await resolveChatActor(req);
    const all = readJsonArray<FeedbackEntry>(FEEDBACK_FILE);
    const visible = all
      .filter((item) => {
        if (item.visibility === 'public') return true;
        if (!user) return false;
        return user.isHost || item.authorUid === user.uid;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 80);

    res.json({ ok: true, items: visible });
  });

  app.post('/api/feedback', async (req, res) => {
    const user = await resolveChatActor(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in with Google or a Quick Profile to submit feedback.' });
      return;
    }

    const body = (req.body || {}) as {
      visibility?: unknown;
      category?: unknown;
      rating?: unknown;
      message?: unknown;
    };
    const visibility = body.visibility === 'private' ? 'private' : 'public';
    const rawCat = typeof body.category === 'string' ? body.category : 'feedback';
    const category =
      rawCat === 'song-request' || rawCat === 'bug' || rawCat === 'feature' ? rawCat : 'feedback';
    const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 5)));
    const message = sanitizeText(body.message, 800);
    if (message.length < 2) {
      res.status(400).json({ error: 'Please write a short message before submitting.' });
      return;
    }

    const entry: FeedbackEntry = {
      id: `fb_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      visibility,
      category,
      rating,
      message,
      authorUid: user.uid,
      authorName: user.displayName,
      authorPhotoUrl: user.photoUrl,
      isHost: user.isHost,
      hostReply: null,
      hostReplyAtMs: null,
      createdAtMs: Date.now(),
    };

    const existing = readJsonArray<FeedbackEntry>(FEEDBACK_FILE);
    const next = [entry, ...existing].slice(0, 150);
    writeJsonAtomic(dataDir, FEEDBACK_FILE, next);

    if (visibility === 'public') {
      broadcastAll({ type: 'feedback:new', entry });
    } else {
      sendPrivateToThreadAndHost(user.uid, { type: 'feedback:new', entry });
    }

    // Notify Host of incoming feedback
    const notif: AppNotification = {
      id: `notif_fb_${entry.id}`,
      title: `New ${visibility} ${category === 'song-request' ? 'song request' : 'feedback'} (${rating}★)`,
      message: `${user.displayName}: ${message.slice(0, 90)}`,
      category: 'chat',
      createdAtMs: Date.now(),
      read: false,
      actionView: 'connect',
    };
    sendPrivateToThreadAndHost(user.uid, { type: 'notification:new', notification: notif });

    res.status(201).json({ ok: true, entry });
  });

  app.post('/api/feedback/:id/reply', async (req, res) => {
    const user = await verifyFirebaseUser(extractBearer(req));
    if (!user || !user.isHost) {
      res.status(403).json({ error: 'Only the verified AXIAR Host can reply to feedback items.' });
      return;
    }

    const id = sanitizeText(req.params.id, 80);
    const reply = sanitizeText((req.body as { reply?: unknown })?.reply, 600);
    if (!reply) {
      res.status(400).json({ error: 'Reply text cannot be empty.' });
      return;
    }

    const list = readJsonArray<FeedbackEntry>(FEEDBACK_FILE);
    const target = list.find((item) => item.id === id);
    if (!target) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }

    target.hostReply = reply;
    target.hostReplyAtMs = Date.now();
    writeJsonAtomic(dataDir, FEEDBACK_FILE, list);

    if (target.visibility === 'public') {
      broadcastAll({ type: 'feedback:updated', entry: target });
    } else {
      sendPrivateToThreadAndHost(target.authorUid, { type: 'feedback:updated', entry: target });
    }

    const notif: AppNotification = {
      id: `notif_fbreply_${target.id}_${Date.now()}`,
      title: 'Host replied to your feedback',
      message: reply.slice(0, 100),
      category: 'chat',
      createdAtMs: Date.now(),
      read: false,
      actionView: 'connect',
    };
    sendPrivateToThreadAndHost(target.authorUid, { type: 'notification:new', notification: notif });

    res.json({ ok: true, entry: target });
  });

  // ============================================================================
  // 5. HOST-ONLY LIVE LISTENER TELEMETRY (/api/host/listeners)
  // Strictly restricted to the verified Host account (pratyaksh.tyagi24@gmail.com)
  // ============================================================================
  app.get('/api/host/listeners', async (req, res) => {
    const user = await verifyFirebaseUser(extractBearer(req));
    if (!user || !user.isHost) {
      res.status(403).json({ error: 'Restricted: Host account verification required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, snapshot: buildHostListenersSnapshot() });
  });

  return {
    broadcastReleaseNotification(title, message, actionView = 'community') {
      const notif: AppNotification = {
        id: `notif_rel_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        title,
        message,
        category: 'release',
        createdAtMs: Date.now(),
        read: false,
        actionView,
      };
      broadcastAll({ type: 'notification:new', notification: notif });
    },
  };
}
