import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { cleanExternalTrackMeta, parseExternalPlaylistUrl } from './src/utils/externalPlaylist';
import {
  extractYouTubeCandidatesFromHtml,
  scoreSaavnCandidate,
  scoreStreamCandidate,
} from './src/utils/streamMatcher';
import { registerV7Features, type V7FeatureHooks } from './server/v7Features';

let v7Hooks: V7FeatureHooks | null = null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral in-memory Discord OAuth session store (tokens never persisted to localStorage or disk)
interface DiscordUserProfile {
  id: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
}

interface DiscordSession {
  user: DiscordUserProfile;
  accessToken: string;
  expiresAt: number;
  lastActivity: DiscordActivityPayload | null;
}

interface DiscordActivityPayload {
  type: 2;
  name: string;
  details: string;
  state: string;
  timestamps?: { start?: number; end?: number };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
}

interface PendingDiscordOAuth {
  createdAt: number;
  redirectUri: string;
  status: 'pending' | 'completed' | 'error';
  sessionToken?: string;
  user?: DiscordUserProfile;
  error?: string;
}

interface HostServerTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  coverUrl: string;
  audioType: 'url';
  audioUrl: string;
  chunkCount: 0;
  mimeType: string;
  fileSizeBytes: number;
  uploaderUid: string;
  uploaderName: string;
  isPublic: true;
  playCount: number;
  createdAtMs: number;
  storedFileName?: string;
}

const HOST_EMAIL = 'pratyaksh.tyagi24@gmail.com';
const HOST_UPLOADS_DIR = path.resolve(__dirname, '.nomus-host-uploads');
const HOST_CATALOG_FILE = path.join(HOST_UPLOADS_DIR, 'catalog.json');
const HOST_PLAYLISTS_FILE = path.join(HOST_UPLOADS_DIR, 'playlists.json');

interface HostPublicPlaylistTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  coverUrl: string;
  youtubeVideoId?: string;
  externalSource: 'youtube' | 'spotify';
}

interface HostPublicPlaylist {
  id: string;
  source: 'youtube' | 'spotify';
  sourceUrl: string;
  title: string;
  coverUrl: string;
  tracks: HostPublicPlaylistTrack[];
  publishedBy: string;
  publishedAtMs: number;
}
const ALLOWED_GENRES = new Set([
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

let firebaseWebApiKey = '';
try {
  const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
  firebaseWebApiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '';
} catch {
  firebaseWebApiKey = '';
}

function ensureHostUploadsDir(): void {
  if (!fs.existsSync(HOST_UPLOADS_DIR)) {
    fs.mkdirSync(HOST_UPLOADS_DIR, { recursive: true });
  }
}

function readHostCatalog(): HostServerTrack[] {
  try {
    if (!fs.existsSync(HOST_CATALOG_FILE)) return [];
    const raw = fs.readFileSync(HOST_CATALOG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HostServerTrack[]) : [];
  } catch {
    return [];
  }
}

function resolveConfinedHostPath(fileName: string): string | null {
  const safeBase = path.basename(fileName);
  if (!safeBase || safeBase !== fileName) return null;
  const resolved = path.resolve(HOST_UPLOADS_DIR, safeBase);
  if (!resolved.startsWith(HOST_UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

function writeHostCatalog(tracks: HostServerTrack[]): void {
  ensureHostUploadsDir();
  const tmpFile = `${HOST_CATALOG_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(tracks, null, 2), 'utf8');
  fs.renameSync(tmpFile, HOST_CATALOG_FILE);
}

function readHostPlaylists(): HostPublicPlaylist[] {
  try {
    if (!fs.existsSync(HOST_PLAYLISTS_FILE)) return [];
    const raw = fs.readFileSync(HOST_PLAYLISTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HostPublicPlaylist[]) : [];
  } catch {
    return [];
  }
}

function writeHostPlaylists(playlists: HostPublicPlaylist[]): void {
  ensureHostUploadsDir();
  const tmpFile = `${HOST_PLAYLISTS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(playlists, null, 2), 'utf8');
  fs.renameSync(tmpFile, HOST_PLAYLISTS_FILE);
}

interface PendingChunkedUpload {
  uploadId: string;
  trackId: string;
  tempFilePath: string;
  finalFileName: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  coverUrl: string;
  mimeType: string;
  uploaderUid: string;
  uploaderName: string;
  totalChunks: number;
  receivedChunks: number;
  bytesWritten: number;
  createdAt: number;
}

const pendingChunkedUploads = new Map<string, PendingChunkedUpload>();
const streamLookupCache = new Map<string, { videoId: string; videoIds: string[]; coverUrl: string; cachedAt: number }>();

function cleanupExpiredChunkedUploads(): void {
  const now = Date.now();
  for (const [uploadId, session] of pendingChunkedUploads.entries()) {
    if (now - session.createdAt > 15 * 60 * 1000) {
      pendingChunkedUploads.delete(uploadId);
      try {
        if (fs.existsSync(session.tempFilePath)) fs.unlinkSync(session.tempFilePath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

async function verifyHostFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; displayName: string } | null> {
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
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.email || !user.emailVerified) return null;
    if (user.email.trim().toLowerCase() !== HOST_EMAIL) return null;
    return {
      uid: user.localId,
      email: user.email.trim().toLowerCase(),
      displayName: (user.displayName || 'Pratyaksh').trim().slice(0, 60),
    };
  } catch {
    return null;
  }
}

function extFromAudioMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('flac')) return 'flac';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('webm')) return 'webm';
  return 'mp3';
}

const DISCORD_SESSION_COOKIE = 'axiar_discord_sid';
const DISCORD_SESSIONS_FILE = path.join(HOST_UPLOADS_DIR, '.discord-sessions.json');
const discordSessions = new Map<string, DiscordSession>();
const pendingOAuthStates = new Map<string, PendingDiscordOAuth>();

function loadPersistedDiscordSessions(): void {
  try {
    if (!fs.existsSync(DISCORD_SESSIONS_FILE)) return;
    const raw = fs.readFileSync(DISCORD_SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, DiscordSession>;
    const now = Date.now();
    for (const [token, session] of Object.entries(parsed)) {
      if (session && session.user && typeof session.expiresAt === 'number' && session.expiresAt > now) {
        discordSessions.set(token, session);
      }
    }
  } catch {
    // Ignore corrupted or missing session store
  }
}

function persistDiscordSessions(): void {
  try {
    ensureHostUploadsDir();
    const obj: Record<string, DiscordSession> = {};
    const now = Date.now();
    for (const [token, session] of discordSessions.entries()) {
      if (session.expiresAt > now) {
        obj[token] = session;
      }
    }
    const tmp = `${DISCORD_SESSIONS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, DISCORD_SESSIONS_FILE);
  } catch {
    // Ignore persistence failures
  }
}

loadPersistedDiscordSessions();

function getCookieValue(req: express.Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

function extractDiscordSessionToken(req: express.Request): string | null {
  return extractBearerToken(req) || getCookieValue(req, DISCORD_SESSION_COOKIE);
}

function setDiscordSessionCookie(res: express.Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${DISCORD_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=2592000`
  );
}

function clearDiscordSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${DISCORD_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`
  );
}

function cleanupExpiredState(): void {
  const now = Date.now();
  let sessionsChanged = false;
  for (const [state, meta] of pendingOAuthStates.entries()) {
    if (now - meta.createdAt > 10 * 60 * 1000) {
      pendingOAuthStates.delete(state);
    }
  }
  for (const [token, session] of discordSessions.entries()) {
    if (now > session.expiresAt) {
      discordSessions.delete(token);
      sessionsChanged = true;
    }
  }
  if (sessionsChanged) {
    persistDiscordSessions();
  }
}

function getAppBaseUrl(): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl;
  }
  return `http://localhost:${PORT}`;
}

function getDiscordConfig() {
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const callbackUrl = `${getAppBaseUrl()}/api/discord/callback`;
  return {
    clientId,
    clientSecret,
    callbackUrl,
    configured: Boolean(clientId && clientSecret),
  };
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function sanitizeQueryParam(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/[\r\n\t]+/g, ' ').slice(0, maxLen);
}

function buildDiscordCompanionScript(clientIdPlaceholder: string): string {
  const safeClientId = clientIdPlaceholder.replace(/[^0-9]/g, '');

  return `#!/usr/bin/env node
/**
 * AXIAR Official Discord Rich Presence Local IPC Bridge (Zero Dependencies)
 * Uses built-in Node.js modules (node:http, node:net, node:os, node:path, node:crypto)
 * — NO npm packages required.
 *
 * Usage:
 *   node axiar-discord-rpc.mjs [YOUR_DISCORD_CLIENT_ID]
 */
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = 64630;
let activeClientId = process.argv[2] || process.env.DISCORD_CLIENT_ID || '${safeClientId}';

let ipcSocket = null;
let ipcReady = false;
let ipcUser = null;
let ipcBuffer = Buffer.alloc(0);
let reconnectTimer = null;
let currentPresence = null;

function isValidClientId(id) {
  return typeof id === 'string' && /^\\d{17,20}$/.test(id.trim());
}

function encodeIpcFrame(op, payloadObj) {
  const jsonBuf = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(jsonBuf.length, 4);
  return Buffer.concat([header, jsonBuf]);
}

function getDiscordIpcPath(index = 0) {
  if (process.platform === 'win32') {
    return \`\\\\\\\\.\\\\pipe\\\\discord-ipc-\${index}\`;
  }
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || os.tmpdir();
  return path.join(base, \`discord-ipc-\${index}\`);
}

function sanitizeActivity(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const activity = { type: typeof raw.type === 'number' ? raw.type : 2 };
  if (typeof raw.details === 'string' && raw.details.trim()) activity.details = raw.details.trim().slice(0, 128);
  if (typeof raw.state === 'string' && raw.state.trim()) activity.state = raw.state.trim().slice(0, 128);
  if (raw.timestamps && typeof raw.timestamps === 'object') {
    const ts = {};
    const s = Number(raw.timestamps.start);
    const e = Number(raw.timestamps.end);
    if (Number.isFinite(s) && s > 0) ts.start = s > 1e12 ? Math.floor(s / 1000) : Math.floor(s);
    if (Number.isFinite(e) && e > 0) ts.end = e > 1e12 ? Math.floor(e / 1000) : Math.floor(e);
    if (Object.keys(ts).length > 0) activity.timestamps = ts;
  }
  if (raw.assets && typeof raw.assets === 'object') {
    const assets = {};
    if (typeof raw.assets.large_image === 'string' && raw.assets.large_image.trim()) assets.large_image = raw.assets.large_image.trim().slice(0, 256);
    if (typeof raw.assets.large_text === 'string' && raw.assets.large_text.trim()) assets.large_text = raw.assets.large_text.trim().slice(0, 128);
    if (typeof raw.assets.small_image === 'string' && raw.assets.small_image.trim()) assets.small_image = raw.assets.small_image.trim().slice(0, 256);
    if (typeof raw.assets.small_text === 'string' && raw.assets.small_text.trim()) assets.small_text = raw.assets.small_text.trim().slice(0, 128);
    if (Object.keys(assets).length > 0) activity.assets = assets;
  }
  return activity;
}

function scheduleReconnect(delayMs = 4000) {
  if (reconnectTimer || !isValidClientId(activeClientId)) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectDiscordIpc(0);
  }, delayMs);
}

function connectDiscordIpc(index = 0) {
  if (!isValidClientId(activeClientId)) return;
  if (index > 9) {
    ipcReady = false;
    scheduleReconnect(5000);
    return;
  }
  const pipePath = getDiscordIpcPath(index);
  const socket = net.createConnection(pipePath);

  socket.on('connect', () => {
    ipcSocket = socket;
    ipcBuffer = Buffer.alloc(0);
    console.log('[AXIAR Discord RPC] Connected to Discord IPC:', pipePath);
    socket.write(encodeIpcFrame(0, { v: 1, client_id: activeClientId }));
  });

  socket.on('data', (chunk) => {
    ipcBuffer = Buffer.concat([ipcBuffer, chunk]);
    while (ipcBuffer.length >= 8) {
      const op = ipcBuffer.readInt32LE(0);
      const len = ipcBuffer.readInt32LE(4);
      if (len < 0 || len > 1024 * 1024) {
        ipcBuffer = Buffer.alloc(0);
        break;
      }
      if (ipcBuffer.length < 8 + len) break;
      const bodyStr = ipcBuffer.subarray(8, 8 + len).toString('utf8');
      ipcBuffer = ipcBuffer.subarray(8 + len);
      try {
        const msg = JSON.parse(bodyStr);
        if (op === 1 && msg.evt === 'READY') {
          ipcReady = true;
          ipcUser = msg.data?.user || null;
          console.log('[AXIAR Discord RPC] Handshake READY for user:', ipcUser?.username || 'Discord User');
          if (currentPresence) {
            sendActivityToDiscord(currentPresence);
          }
        }
      } catch {
        // Ignore partial frames
      }
    }
  });

  socket.on('error', () => {
    socket.destroy();
    if (!ipcReady) {
      connectDiscordIpc(index + 1);
    }
  });

  socket.on('close', () => {
    if (ipcSocket === socket) {
      ipcReady = false;
      ipcUser = null;
      ipcSocket = null;
      scheduleReconnect(4000);
    }
  });
}

function sendActivityToDiscord(activity) {
  currentPresence = activity;
  if (!ipcSocket || !ipcReady) return false;
  const frame = encodeIpcFrame(1, {
    cmd: 'SET_ACTIVITY',
    args: {
      pid: process.pid,
      activity: sanitizeActivity(activity) || undefined,
    },
    nonce: crypto.randomUUID(),
  });
  ipcSocket.write(frame);
  return true;
}

const server = http.createServer((req, res) => {
  const allowedOrigin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      ipcReady,
      clientIdConfigured: isValidClientId(activeClientId),
      clientId: isValidClientId(activeClientId) ? activeClientId : null,
      username: ipcUser?.username || null,
    }));
    return;
  }

  if (req.method === 'POST' && (req.url === '/presence' || req.url === '/config')) {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 32_768) req.destroy();
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        if (isValidClientId(body.clientId) && body.clientId.trim() !== activeClientId) {
          activeClientId = body.clientId.trim();
          if (ipcSocket) ipcSocket.destroy();
          ipcReady = false;
          connectDiscordIpc(0);
        }
        if (req.url === '/config') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, ipcReady, clientIdConfigured: isValidClientId(activeClientId), username: ipcUser?.username || null }));
          return;
        }
        if (body.action === 'clear' || !body.activity) {
          const sent = sendActivityToDiscord(null);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, cleared: true, ipcReady, sent, username: ipcUser?.username || null }));
          return;
        }
        const sent = sendActivityToDiscord(body.activity);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, updated: true, ipcReady, sent, username: ipcUser?.username || null }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`[AXIAR Discord RPC] Local bridge listening on http://127.0.0.1:\${PORT}\`);
  if (!isValidClientId(activeClientId)) {
    console.log('[AXIAR Discord RPC] Waiting for Discord Client ID (pass as argument 1 or open AXIAR to sync automatically).');
  } else {
    connectDiscordIpc(0);
  }
});
`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  // Allow standalone Windows Desktop (.exe) clients and verified web origins to reach /api/* cleanly
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const isAuthenticatedPath =
      req.path.startsWith('/chat') ||
      req.path.startsWith('/feedback') ||
      req.path.startsWith('/spotify') ||
      req.path.startsWith('/discord');
    const isAllowedWebOrigin =
      typeof origin === 'string' &&
      (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin));

    if (isAllowedWebOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    } else if (!isAuthenticatedPath) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const smallJsonParser = express.json({ limit: '128kb' });
  // Bypass the small global JSON body limit on host audio upload routes so chunked/file uploads never hit HTTP 413
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/host/tracks')) {
      next();
      return;
    }
    smallJsonParser(req, res, next);
  });

  // --- Real Lyrics API Proxy via LRCLIB (https://lrclib.net) ---
  app.get('/api/lyrics', async (req, res) => {
    const title = sanitizeQueryParam(req.query.title, 160);
    const artist = sanitizeQueryParam(req.query.artist, 140);
    const album = sanitizeQueryParam(req.query.album, 140);
    const rawDuration = Number(req.query.duration);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 && rawDuration <= 3600 ? Math.round(rawDuration) : null;

    if (!title) {
      res.status(400).json({ found: false, error: 'Track title is required.' });
      return;
    }

    const headers = {
      'User-Agent': 'AXIAR/2.0.0 (https://axiar.app)',
      Accept: 'application/json',
    };

    try {
      // 1. Try exact match endpoint first when artist is present
      if (artist) {
        const exactParams = new URLSearchParams({
          track_name: title,
          artist_name: artist,
        });
        if (album && album.toLowerCase() !== 'single') {
          exactParams.set('album_name', album);
        }
        if (duration) {
          exactParams.set('duration', String(duration));
        }

        const exactResp = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
          headers,
          signal: AbortSignal.timeout(7000),
        });

        if (exactResp.ok) {
          const item = (await exactResp.json()) as {
            trackName?: string;
            artistName?: string;
            albumName?: string;
            duration?: number;
            instrumental?: boolean;
            syncedLyrics?: string | null;
            plainLyrics?: string | null;
          };

          if (item.syncedLyrics || item.plainLyrics || item.instrumental) {
            res.json({
              found: true,
              syncedLyrics: item.syncedLyrics ?? null,
              plainLyrics: item.plainLyrics ?? null,
              instrumental: Boolean(item.instrumental),
              matchedTrack: item.trackName ?? title,
              matchedArtist: item.artistName ?? artist,
              matchedAlbum: item.albumName ?? album,
              source: 'LRCLIB',
            });
            return;
          }
        }
      }

      // 2. Fallback to LRCLIB search API
      const searchParams = new URLSearchParams();
      searchParams.set('track_name', title);
      if (artist) {
        searchParams.set('artist_name', artist);
      }

      let searchResp = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
        headers,
        signal: AbortSignal.timeout(7000),
      });

      let candidates: Array<{
        trackName?: string;
        artistName?: string;
        albumName?: string;
        duration?: number;
        instrumental?: boolean;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }> = [];

      if (searchResp.ok) {
        const parsed = await searchResp.json();
        if (Array.isArray(parsed)) {
          candidates = parsed;
        }
      }

      // 3. Broad query fallback (q=title artist) if structured search returned empty
      if (candidates.length === 0) {
        const broadParams = new URLSearchParams({
          q: artist ? `${title} ${artist}` : title,
        });
        searchResp = await fetch(`https://lrclib.net/api/search?${broadParams.toString()}`, {
          headers,
          signal: AbortSignal.timeout(7000),
        });
        if (searchResp.ok) {
          const parsed = await searchResp.json();
          if (Array.isArray(parsed)) {
            candidates = parsed;
          }
        }
      }

      // Prefer a candidate with synced lyrics, then plain lyrics, then instrumental
      const best =
        candidates.find((c) => Boolean(c.syncedLyrics)) ||
        candidates.find((c) => Boolean(c.plainLyrics)) ||
        candidates.find((c) => Boolean(c.instrumental)) ||
        null;

      if (!best) {
        res.json({
          found: false,
          syncedLyrics: null,
          plainLyrics: null,
          instrumental: false,
          source: 'LRCLIB',
        });
        return;
      }

      res.json({
        found: true,
        syncedLyrics: best.syncedLyrics ?? null,
        plainLyrics: best.plainLyrics ?? null,
        instrumental: Boolean(best.instrumental),
        matchedTrack: best.trackName ?? title,
        matchedArtist: best.artistName ?? artist,
        matchedAlbum: best.albumName ?? album,
        source: 'LRCLIB',
      });
    } catch {
      res.status(502).json({
        found: false,
        syncedLyrics: null,
        plainLyrics: null,
        instrumental: false,
        source: 'LRCLIB',
        error: 'Unable to reach LRCLIB lyrics service right now.',
      });
    }
  });

  // --- Verified Host-Only Server Catalog & Streaming Endpoints (Fallback when Firestore daily write quota is capped) ---
  app.get('/api/host/tracks', (_req, res) => {
    const tracks = readHostCatalog()
      .map(({ storedFileName: _ignored, ...pub }) => pub)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ tracks });
  });

  app.get('/api/host/media/:filename', (req, res) => {
    const rawName = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9_-]+\.(mp3|wav|ogg|m4a|flac|webm)$/.test(rawName)) {
      res.status(400).send('Invalid media filename.');
      return;
    }
    const filePath = resolveConfinedHostPath(rawName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).send('Audio stream not found.');
      return;
    }

    const ext = path.extname(rawName).slice(1).toLowerCase();
    const mimeMap: Record<string, string> = {
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
      m4a: 'audio/mp4',
      flac: 'audio/flac',
      webm: 'audio/webm',
    };
    const contentType = mimeMap[ext] || 'audio/mpeg';
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && end < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.setHeader('Content-Type', contentType);
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.setHeader('Content-Length', String(total));
    res.setHeader('Content-Type', contentType);
    fs.createReadStream(filePath).pipe(res);
  });

  // Chunked Host Upload Step 1: Initialize upload session (host-only, up to 15 MB)
  app.post('/api/host/tracks/upload-init', express.json({ limit: '512kb' }), async (req, res) => {
    cleanupExpiredChunkedUploads();
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({
        error: 'Only the verified AXIAR host account (pratyaksh.tyagi24@gmail.com) can upload songs.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const title = sanitizeQueryParam(body.title, 120);
    const artist = sanitizeQueryParam(body.artist, 100);
    const album = sanitizeQueryParam(body.album, 100) || 'Single';
    const genre = typeof body.genre === 'string' && ALLOWED_GENRES.has(body.genre) ? body.genre : 'Other';
    const rawDuration = Number(body.durationSec);
    const durationSec = Number.isFinite(rawDuration) ? Math.max(1, Math.min(3600, Math.round(rawDuration))) : 180;
    const coverUrl =
      typeof body.coverUrl === 'string' && body.coverUrl.length > 0
        ? body.coverUrl.slice(0, 120000)
        : '/src/assets/images/cover_midnight_pulse_1796145402680.jpg';
    const rawMime = sanitizeQueryParam(body.mimeType, 64);
    const mimeType = /^audio\//i.test(rawMime) ? rawMime : 'audio/mpeg';
    const totalChunks = Math.round(Number(body.totalChunks));
    const hasTotalBytes = body.totalBytes !== undefined && body.totalBytes !== null;
    const totalBytes = hasTotalBytes ? Math.round(Number(body.totalBytes)) : totalChunks * 512 * 1024;

    if (!title || !artist) {
      res.status(400).json({ error: 'Song title and artist name are required.' });
      return;
    }
    if (!Number.isFinite(totalChunks) || totalChunks < 1 || totalChunks > 48) {
      res.status(400).json({ error: 'Invalid upload chunk count.' });
      return;
    }
    if (
      hasTotalBytes &&
      (!Number.isFinite(totalBytes) || totalBytes <= 0 || totalBytes > 15 * 1024 * 1024)
    ) {
      res.status(400).json({ error: 'Audio file must be between 1 byte and 15 MB.' });
      return;
    }

    const trackId = `host_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const uploadId = `upl_${crypto.randomBytes(12).toString('hex')}`;
    const ext = extFromAudioMime(mimeType);
    const finalFileName = `${trackId}.${ext}`;
    const tempFileName = `${uploadId}.part`;

    ensureHostUploadsDir();
    const tempFilePath = resolveConfinedHostPath(tempFileName);
    if (!tempFilePath) {
      res.status(500).json({ error: 'Could not allocate temporary upload file.' });
      return;
    }
    fs.writeFileSync(tempFilePath, Buffer.alloc(0));

    pendingChunkedUploads.set(uploadId, {
      uploadId,
      trackId,
      tempFilePath,
      finalFileName,
      title,
      artist,
      album,
      genre,
      durationSec,
      coverUrl,
      mimeType,
      uploaderUid: verifiedHost.uid,
      uploaderName: verifiedHost.displayName,
      totalChunks,
      receivedChunks: 0,
      bytesWritten: 0,
      createdAt: Date.now(),
    });

    res.status(201).json({ ok: true, uploadId, trackId });
  });

  // Chunked Host Upload Step 2: Append one 512 KB base64 chunk (never trips proxy body caps)
  app.post('/api/host/tracks/upload-chunk', express.json({ limit: '2mb' }), async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({ error: 'Only the verified AXIAR host account can upload songs.' });
      return;
    }

    const body = (req.body || {}) as { uploadId?: unknown; index?: unknown; dataBase64?: unknown };
    const uploadId = sanitizeQueryParam(body.uploadId, 64);
    const index = Math.round(Number(body.index));
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';

    const session = pendingChunkedUploads.get(uploadId);
    if (!session || session.uploaderUid !== verifiedHost.uid) {
      res.status(404).json({ error: 'Upload session not found or expired. Please retry.' });
      return;
    }
    if (index !== session.receivedChunks || index >= session.totalChunks) {
      res.status(400).json({ error: `Unexpected chunk index ${index} (expected ${session.receivedChunks}).` });
      return;
    }

    const chunkBuf = Buffer.from(dataBase64, 'base64');
    if (chunkBuf.length === 0 || session.bytesWritten + chunkBuf.length > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'Audio chunk invalid or exceeds 15 MB ceiling.' });
      return;
    }

    fs.appendFileSync(session.tempFilePath, chunkBuf);
    session.receivedChunks += 1;
    session.bytesWritten += chunkBuf.length;

    res.json({
      ok: true,
      receivedChunks: session.receivedChunks,
      totalChunks: session.totalChunks,
      bytesWritten: session.bytesWritten,
    });
  });

  // Chunked Host Upload Step 3: Verify disk file & atomically publish into catalog.json
  app.post('/api/host/tracks/upload-complete', express.json({ limit: '64kb' }), async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({ error: 'Only the verified AXIAR host account can publish tracks.' });
      return;
    }

    const uploadId = sanitizeQueryParam((req.body as { uploadId?: unknown })?.uploadId, 64);
    const session = pendingChunkedUploads.get(uploadId);
    if (!session || session.uploaderUid !== verifiedHost.uid) {
      res.status(404).json({ error: 'Upload session not found or already finalized.' });
      return;
    }

    if (session.receivedChunks !== session.totalChunks || session.bytesWritten <= 0) {
      res.status(400).json({
        error: `Upload incomplete (${session.receivedChunks}/${session.totalChunks} chunks received).`,
      });
      return;
    }

    const finalPath = resolveConfinedHostPath(session.finalFileName);
    if (!finalPath) {
      res.status(500).json({ error: 'Invalid destination media path.' });
      return;
    }

    fs.renameSync(session.tempFilePath, finalPath);
    const stat = fs.statSync(finalPath);
    if (!stat.isFile() || stat.size !== session.bytesWritten) {
      pendingChunkedUploads.delete(uploadId);
      res.status(500).json({ error: 'Disk verification failed after upload. Please retry.' });
      return;
    }

    const record: HostServerTrack = {
      id: session.trackId,
      title: session.title,
      artist: session.artist,
      album: session.album,
      genre: session.genre,
      durationSec: session.durationSec,
      coverUrl: session.coverUrl,
      audioType: 'url',
      audioUrl: `/api/host/media/${session.finalFileName}`,
      chunkCount: 0,
      mimeType: session.mimeType,
      fileSizeBytes: stat.size,
      uploaderUid: session.uploaderUid,
      uploaderName: session.uploaderName,
      isPublic: true,
      playCount: 0,
      createdAtMs: Date.now(),
      storedFileName: session.finalFileName,
    };

    const existing = readHostCatalog();
    writeHostCatalog([record, ...existing]);
    pendingChunkedUploads.delete(uploadId);

    const { storedFileName: _ignored, ...publicTrack } = record;
    res.status(201).json({ ok: true, track: publicTrack });
  });

  // Single-request Host Track Publish (Direct HTTPS URL or audio file up to 15 MB)
  app.post('/api/host/tracks', express.json({ limit: '25mb' }), async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }

    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({
        error: 'Only the verified AXIAR host account (pratyaksh.tyagi24@gmail.com) can publish tracks.',
      });
      return;
    }

    const body = (req.body || {}) as {
      title?: unknown;
      artist?: unknown;
      album?: unknown;
      genre?: unknown;
      durationSec?: unknown;
      coverUrl?: unknown;
      mode?: unknown;
      audioUrl?: unknown;
      audioBase64?: unknown;
      mimeType?: unknown;
    };

    const title = sanitizeQueryParam(body.title, 120);
    const artist = sanitizeQueryParam(body.artist, 100);
    const album = sanitizeQueryParam(body.album, 100) || 'Single';
    const genre = typeof body.genre === 'string' && ALLOWED_GENRES.has(body.genre) ? body.genre : 'Other';
    const rawDuration = Number(body.durationSec);
    const durationSec = Number.isFinite(rawDuration) ? Math.max(1, Math.min(3600, Math.round(rawDuration))) : 180;
    const coverUrl =
      typeof body.coverUrl === 'string' && body.coverUrl.length > 0
        ? body.coverUrl.slice(0, 120000)
        : '/src/assets/images/cover_midnight_pulse_1796145402680.jpg';

    if (!title || !artist) {
      res.status(400).json({ error: 'Song title and artist name are required.' });
      return;
    }

    const trackId = `host_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const mode = body.mode === 'url' ? 'url' : 'file';

    let finalAudioUrl = '';
    let mimeType = 'audio/mpeg';
    let fileSizeBytes = 0;
    let storedFileName: string | undefined;

    if (mode === 'url') {
      const cleanUrl = sanitizeQueryParam(body.audioUrl, 2000);
      if (!/^https:\/\/.+/.test(cleanUrl)) {
        res.status(400).json({ error: 'Direct audio URL must start with https://.' });
        return;
      }
      finalAudioUrl = cleanUrl;
    } else {
      if (typeof body.audioBase64 !== 'string' || body.audioBase64.length === 0) {
        res.status(400).json({ error: 'Audio file data is required.' });
        return;
      }
      const rawBuf = Buffer.from(body.audioBase64, 'base64');
      if (rawBuf.length === 0 || rawBuf.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Audio file must be between 1 byte and 15 MB.' });
        return;
      }
      const rawMime = sanitizeQueryParam(body.mimeType, 64);
      mimeType = /^audio\//i.test(rawMime) ? rawMime : 'audio/mpeg';
      const ext = extFromAudioMime(mimeType);
      storedFileName = `${trackId}.${ext}`;
      ensureHostUploadsDir();
      const destPath = resolveConfinedHostPath(storedFileName);
      if (!destPath) {
        res.status(500).json({ error: 'Could not resolve media storage path.' });
        return;
      }
      fs.writeFileSync(destPath, rawBuf);
      const stat = fs.statSync(destPath);
      if (!stat.isFile() || stat.size !== rawBuf.length) {
        res.status(500).json({ error: 'Audio file write verification failed.' });
        return;
      }
      finalAudioUrl = `/api/host/media/${storedFileName}`;
      fileSizeBytes = stat.size;
    }

    const record: HostServerTrack = {
      id: trackId,
      title,
      artist,
      album,
      genre,
      durationSec,
      coverUrl,
      audioType: 'url',
      audioUrl: finalAudioUrl,
      chunkCount: 0,
      mimeType,
      fileSizeBytes,
      uploaderUid: verifiedHost.uid,
      uploaderName: verifiedHost.displayName,
      isPublic: true,
      playCount: 0,
      createdAtMs: Date.now(),
      storedFileName,
    };

    const existing = readHostCatalog();
    writeHostCatalog([record, ...existing]);

    v7Hooks?.broadcastReleaseNotification(
      `New Host Drop: ${record.title}`,
      `${record.artist} is now live on AXIAR Releases!`,
      'community'
    );

    const { storedFileName: _ignored, ...publicTrack } = record;
    res.status(201).json({ ok: true, track: publicTrack });
  });

  app.delete('/api/host/tracks/:trackId', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({ error: 'Only the verified AXIAR host account can delete tracks.' });
      return;
    }

    const trackId = sanitizeQueryParam(req.params.trackId, 128);
    if (!/^[a-zA-Z0-9_-]+$/.test(trackId)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }

    const catalog = readHostCatalog();
    const target = catalog.find((t) => t.id === trackId);
    if (!target) {
      res.status(404).json({ error: 'Track not found.' });
      return;
    }

    if (target.storedFileName) {
      const mediaPath = resolveConfinedHostPath(target.storedFileName);
      if (mediaPath && fs.existsSync(mediaPath)) {
        try {
          fs.unlinkSync(mediaPath);
        } catch {
          // Ignore file unlink errors
        }
      }
    }

    writeHostCatalog(catalog.filter((t) => t.id !== trackId));
    res.json({ ok: true, deletedId: trackId });
  });

  // --- Shared Spotify & YouTube Music Public Playlist Extractor ---
  async function extractExternalPlaylist(rawUrl: string): Promise<{
    ok: true;
    playlist: {
      source: 'youtube' | 'spotify';
      sourceUrl: string;
      title: string;
      coverUrl: string;
      tracks: HostPublicPlaylistTrack[];
    };
  } | { ok: false; status: number; error: string }> {
    let workingUrl = rawUrl.trim();
    // Follow Spotify short share links (spotify.link / spoti.fi / spotify.app.link) before parsing
    if (/^(?:https?:\/\/)?(?:spotify\.link|spoti\.fi|spotify\.app\.link)\//i.test(workingUrl)) {
      try {
        const fullShort = /^https?:\/\//i.test(workingUrl) ? workingUrl : `https://${workingUrl}`;
        const redir = await fetch(fullShort, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (redir.url) workingUrl = redir.url;
      } catch {
        // Fall through to standard parser
      }
    }

    const parsed = parseExternalPlaylistUrl(workingUrl);
    if (!parsed) {
      return {
        ok: false,
        status: 400,
        error:
          'Please paste a valid public YouTube Music (music.youtube.com), YouTube (youtube.com / youtu.be), or Spotify (open.spotify.com) link.',
      };
    }

    const browserHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    try {
      if (parsed.source === 'youtube') {
        const importedTracks: HostPublicPlaylistTrack[] = [];
        let playlistTitle = 'YouTube Music Playlist';
        let playlistCover = '';

        if (parsed.playlistId) {
          const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(parsed.playlistId)}`;
          const pageResp = await fetch(ytUrl, {
            headers: browserHeaders,
            signal: AbortSignal.timeout(9000),
          });
          if (pageResp.ok) {
            const html = await pageResp.text();
            const titleMatch = /<meta property="og:title" content="([^"]+)"/i.exec(html);
            if (titleMatch?.[1]) {
              playlistTitle = titleMatch[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
            }
            const imgMatch = /<meta property="og:image" content="([^"]+)"/i.exec(html);
            if (imgMatch?.[1]) playlistCover = imgMatch[1];

            const dataMatch = /var ytInitialData\s*=\s*(\{.+?\});<\/script>/s.exec(html);
            if (dataMatch?.[1]) {
              try {
                const ytData = JSON.parse(dataMatch[1]) as unknown;
                const seenIds = new Set<string>();
                const walk = (node: unknown) => {
                  if (!node || typeof node !== 'object') return;
                  if (Array.isArray(node)) {
                    for (const child of node) walk(child);
                    return;
                  }
                  const obj = node as Record<string, unknown>;
                  const pv = obj.playlistVideoRenderer as Record<string, unknown> | undefined;
                  if (pv && typeof pv.videoId === 'string' && !seenIds.has(pv.videoId)) {
                    seenIds.add(pv.videoId);
                    const titleRuns = (pv.title as { runs?: Array<{ text?: string }>; simpleText?: string }) ?? {};
                    const rawTitle =
                      titleRuns.runs?.map((r) => r.text || '').join('') || titleRuns.simpleText || '';
                    const ownerRuns =
                      (pv.shortBylineText as { runs?: Array<{ text?: string }> })?.runs
                        ?.map((r) => r.text || '')
                        .join('') || 'YouTube Music';
                    const lengthSec = Number(pv.lengthSeconds) || 210;
                    const cleaned = cleanExternalTrackMeta(rawTitle, ownerRuns);
                    const thumb = `https://i.ytimg.com/vi/${encodeURIComponent(pv.videoId)}/hqdefault.jpg`;
                    if (!playlistCover) playlistCover = thumb;
                    importedTracks.push({
                      id: `yt_${pv.videoId}`,
                      title: cleaned.title,
                      artist: cleaned.artist,
                      album: playlistTitle,
                      durationSec: Math.max(15, Math.min(3600, Math.round(lengthSec))),
                      coverUrl: thumb,
                      youtubeVideoId: pv.videoId,
                      externalSource: 'youtube',
                    });
                  }
                  for (const val of Object.values(obj)) {
                    if (importedTracks.length >= 60) break;
                    walk(val);
                  }
                };
                walk(ytData);
              } catch {
                // Fall back to video/oEmbed if JSON parsing fails
              }
            }
          }
        }

        if (importedTracks.length === 0 && parsed.videoId) {
          const oembedResp = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.videoId}`)}&format=json`,
            { headers: browserHeaders, signal: AbortSignal.timeout(7000) }
          );
          if (oembedResp.ok) {
            const meta = (await oembedResp.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            const cleaned = cleanExternalTrackMeta(
              meta.title || 'YouTube Track',
              meta.author_name || 'YouTube Music'
            );
            playlistTitle = cleaned.title;
            playlistCover =
              meta.thumbnail_url || `https://i.ytimg.com/vi/${encodeURIComponent(parsed.videoId)}/hqdefault.jpg`;
            importedTracks.push({
              id: `yt_${parsed.videoId}`,
              title: cleaned.title,
              artist: cleaned.artist,
              album: 'YouTube Music',
              durationSec: 210,
              coverUrl: playlistCover,
              youtubeVideoId: parsed.videoId,
              externalSource: 'youtube',
            });
          }
        }

        if (importedTracks.length === 0) {
          return {
            ok: false,
            status: 404,
            error: 'Could not extract public tracks from that YouTube link. Make sure the playlist is Public or Unlisted.',
          };
        }

        return {
          ok: true,
          playlist: {
            source: 'youtube',
            sourceUrl: parsed.canonicalUrl,
            title: playlistTitle,
            coverUrl: playlistCover || importedTracks[0].coverUrl,
            tracks: importedTracks,
          },
        };
      }

      // Spotify Public Playlist / Album / Track Extraction via official Spotify Embed + oEmbed
      const spotifyType = parsed.spotifyType || 'playlist';
      const spotifyId = parsed.spotifyId || '';
      const embedUrl = `https://open.spotify.com/embed/${spotifyType}/${encodeURIComponent(spotifyId)}`;
      const embedResp = await fetch(embedUrl, {
        headers: browserHeaders,
        signal: AbortSignal.timeout(9000),
      });

      let playlistTitle = 'Spotify Playlist';
      let playlistCover = '';
      const tracks: HostPublicPlaylistTrack[] = [];

      if (embedResp.ok) {
        const html = await embedResp.text();
        const nextDataMatch = /<script id="__NEXT_DATA__" type="application\/json">(.+?)<\/script>/s.exec(html);
        if (nextDataMatch?.[1]) {
          try {
            const nextData = JSON.parse(nextDataMatch[1]) as {
              props?: {
                pageProps?: {
                  state?: {
                    data?: {
                      entity?: {
                        name?: string;
                        title?: string;
                        coverArt?: { sources?: Array<{ url?: string }> };
                        visualIdentity?: { image?: Array<{ url?: string }> };
                        artists?: Array<{ name?: string }>;
                        duration?: number;
                        trackList?: Array<{
                          uri?: string;
                          uid?: string;
                          title?: string;
                          subtitle?: string;
                          duration?: number;
                        }>;
                      };
                    };
                  };
                };
              };
            };
            const entity = nextData.props?.pageProps?.state?.data?.entity;
            if (entity) {
              playlistTitle = entity.name || entity.title || playlistTitle;
              playlistCover =
                entity.coverArt?.sources?.[0]?.url ||
                entity.visualIdentity?.image?.[0]?.url ||
                playlistCover;

              if (Array.isArray(entity.trackList) && entity.trackList.length > 0) {
                for (const item of entity.trackList.slice(0, 60)) {
                  const cleaned = cleanExternalTrackMeta(item.title || '', item.subtitle || '');
                  const rawId = (item.uid || item.uri || crypto.randomBytes(4).toString('hex'))
                    .replace(/[^a-zA-Z0-9_-]/g, '')
                    .slice(-22);
                  tracks.push({
                    id: `sp_${rawId}`,
                    title: cleaned.title,
                    artist: cleaned.artist,
                    album: playlistTitle,
                    durationSec: item.duration ? Math.max(15, Math.round(item.duration / 1000)) : 200,
                    coverUrl: playlistCover,
                    externalSource: 'spotify',
                  });
                }
              } else if (spotifyType === 'track' && (entity.name || entity.title)) {
                const artistNames =
                  entity.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Spotify Artist';
                const cleaned = cleanExternalTrackMeta(entity.name || entity.title || '', artistNames);
                tracks.push({
                  id: `sp_${spotifyId}`,
                  title: cleaned.title,
                  artist: cleaned.artist,
                  album: 'Spotify Single',
                  durationSec: entity.duration ? Math.max(15, Math.round(entity.duration / 1000)) : 200,
                  coverUrl: playlistCover,
                  externalSource: 'spotify',
                });
              }
            }
            if (tracks.length === 0) {
              const initStateMatch = /<script id="initial-state"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
              if (initStateMatch?.[1]) {
                try {
                  const decoded = Buffer.from(initStateMatch[1].trim(), 'base64').toString('utf8');
                  const parsedState = JSON.parse(decoded) as {
                    data?: { entity?: Record<string, unknown> };
                    entities?: { items?: Record<string, Record<string, unknown>> };
                  };
                  const entity =
                    parsedState?.data?.entity ||
                    parsedState?.entities?.items?.[Object.keys(parsedState?.entities?.items || {})[0]];
                  if (entity) {
                    playlistTitle = String(entity.name || entity.title || playlistTitle);
                    const list = Array.isArray(entity.trackList) ? entity.trackList : [];
                    for (const item of list.slice(0, 60)) {
                      const rec = item as { uri?: string; uid?: string; title?: string; subtitle?: string; duration?: number };
                      const cleaned = cleanExternalTrackMeta(rec.title || '', rec.subtitle || '');
                      const rawId = (rec.uid || rec.uri || crypto.randomBytes(4).toString('hex'))
                        .replace(/[^a-zA-Z0-9_-]/g, '')
                        .slice(-22);
                      tracks.push({
                        id: `sp_${rawId}`,
                        title: cleaned.title,
                        artist: cleaned.artist,
                        album: playlistTitle,
                        durationSec: rec.duration ? Math.max(15, Math.round(rec.duration / 1000)) : 200,
                        coverUrl: playlistCover,
                        externalSource: 'spotify',
                      });
                    }
                  }
                } catch {
                  // Fall through to oEmbed + page meta fallback
                }
              }
            }
          } catch {
            // Fall through to Spotify oEmbed fallback
          }
        }
      }

      if (tracks.length === 0) {
        try {
          const oembedResp = await fetch(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}`,
            { headers: browserHeaders, signal: AbortSignal.timeout(7000) }
          );
          if (oembedResp.ok) {
            const meta = (await oembedResp.json()) as { title?: string; thumbnail_url?: string };
            playlistTitle = meta.title || playlistTitle;
            playlistCover = meta.thumbnail_url || playlistCover;
          }
        } catch {
          // Continue to page HTML fallback
        }

        try {
          const pageResp = await fetch(parsed.canonicalUrl, {
            headers: browserHeaders,
            signal: AbortSignal.timeout(9000),
          });
          if (pageResp.ok) {
            const pageHtml = await pageResp.text();
            const ogTitle = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
            const ogDesc = /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
            const ogImg = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
            if (ogTitle && playlistTitle === 'Spotify Playlist') {
              playlistTitle = ogTitle.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
            }
            if (ogImg && !playlistCover) playlistCover = ogImg;

            if (spotifyType === 'track') {
              const rawTitle = (ogTitle || playlistTitle).replace(/&amp;/g, '&').replace(/&#39;/g, "'");
              const artistGuess = ogDesc ? ogDesc.split('·')[0]?.trim() || 'Spotify' : 'Spotify';
              const cleaned = cleanExternalTrackMeta(rawTitle, artistGuess);
              tracks.push({
                id: `sp_${spotifyId}`,
                title: cleaned.title,
                artist: cleaned.artist,
                album: 'Spotify Track',
                durationSec: 200,
                coverUrl: playlistCover,
                externalSource: 'spotify',
              });
            } else {
              const songIds = Array.from(
                new Set(
                  Array.from(
                    pageHtml.matchAll(/<meta[^>]+name="music:song"[^>]+content="https:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+)"/gi),
                    (m) => m[1]
                  )
                )
              ).slice(0, 18);
              const metas = await Promise.all(
                songIds.map(async (tid) => {
                  try {
                    const oe = await fetch(
                      `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${tid}`)}`,
                      { headers: browserHeaders, signal: AbortSignal.timeout(5000) }
                    );
                    if (!oe.ok) return null;
                    const j = (await oe.json()) as { title?: string; thumbnail_url?: string };
                    if (!j?.title) return null;
                    const cleaned = cleanExternalTrackMeta(j.title, '');
                    return {
                      id: `sp_${tid}`,
                      title: cleaned.title,
                      artist: cleaned.artist,
                      album: playlistTitle,
                      durationSec: 200,
                      coverUrl: j.thumbnail_url || playlistCover,
                      externalSource: 'spotify' as const,
                    };
                  } catch {
                    return null;
                  }
                })
              );
              for (const m of metas) {
                if (m) tracks.push(m);
              }
            }
          }
        } catch {
          // Ignore page HTML fallback errors
        }
      }

      if (tracks.length === 0) {
        return {
          ok: false,
          status: 404,
          error:
            'Could not read tracks from this Spotify link. Ensure the playlist is set to Public in Spotify.',
        };
      }

      return {
        ok: true,
        playlist: {
          source: 'spotify',
          sourceUrl: parsed.canonicalUrl,
          title: playlistTitle,
          coverUrl: playlistCover,
          tracks,
        },
      };
    } catch {
      return {
        ok: false,
        status: 502,
        error: 'Unable to reach Spotify or YouTube right now. Please try again in a moment.',
      };
    }
  }

  // --- Host-Published Public Spotify / YouTube Music Playlists (Everyone can play; Host-only publish/delete) ---
  app.get('/api/host/playlists', (_req, res) => {
    const playlists = readHostPlaylists().sort((a, b) => b.publishedAtMs - a.publishedAtMs);
    res.json({ playlists });
  });

  app.post('/api/host/playlists', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({
        error: 'Only the verified AXIAR host account (pratyaksh.tyagi24@gmail.com) can publish public playlists.',
      });
      return;
    }

    const rawUrl = sanitizeQueryParam((req.body as { url?: unknown })?.url, 1000);
    const customTitle = sanitizeQueryParam((req.body as { title?: unknown })?.title, 120);
    const extracted = await extractExternalPlaylist(rawUrl);
    if (!extracted.ok) {
      res.status(extracted.status).json({ error: extracted.error });
      return;
    }

    const record: HostPublicPlaylist = {
      id: `hostpl_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      source: extracted.playlist.source,
      sourceUrl: extracted.playlist.sourceUrl,
      title: customTitle || extracted.playlist.title,
      coverUrl: extracted.playlist.coverUrl,
      tracks: extracted.playlist.tracks,
      publishedBy: verifiedHost.displayName,
      publishedAtMs: Date.now(),
    };

    const existing = readHostPlaylists().filter((p) => p.sourceUrl !== record.sourceUrl);
    writeHostPlaylists([record, ...existing]);
    v7Hooks?.broadcastReleaseNotification(
      `New Host Playlist: ${record.title}`,
      `${record.tracks.length} playable tracks added by Pratyaksh — listen now!`,
      'discover'
    );
    res.status(201).json({ ok: true, playlist: record });
  });

  app.delete('/api/host/playlists/:playlistId', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken) {
      res.status(401).json({ error: 'Host authentication token is required.' });
      return;
    }
    const verifiedHost = await verifyHostFirebaseIdToken(idToken);
    if (!verifiedHost) {
      res.status(403).json({ error: 'Only the verified AXIAR host account can delete host playlists.' });
      return;
    }

    const playlistId = sanitizeQueryParam(req.params.playlistId, 128);
    if (!/^[a-zA-Z0-9_-]+$/.test(playlistId)) {
      res.status(400).json({ error: 'Invalid playlist ID.' });
      return;
    }

    const existing = readHostPlaylists();
    if (!existing.some((p) => p.id === playlistId)) {
      res.status(404).json({ error: 'Host playlist not found.' });
      return;
    }
    writeHostPlaylists(existing.filter((p) => p.id !== playlistId));
    res.json({ ok: true, deletedId: playlistId });
  });

  // --- Spotify & YouTube Music Public Playlist Import + Official Stream Resolver ---
  app.post('/api/playlist/import', async (req, res) => {
    const rawUrl = sanitizeQueryParam((req.body as { url?: unknown })?.url, 1000);
    const extracted = await extractExternalPlaylist(rawUrl);
    if (!extracted.ok) {
      res.status(extracted.status).json({ error: extracted.error });
      return;
    }
    res.json({ ok: true, playlist: extracted.playlist });
  });

  async function resolveBestYouTubeMatches(
    title: string,
    artist: string,
    durationSec = 0
  ): Promise<{ videoId: string; videoIds: string[]; coverUrl: string } | null> {
    const cleanDuration = Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0;
    const cacheKey = `v2::${title.toLowerCase()}::${artist.toLowerCase()}::${cleanDuration}`;
    const cached = streamLookupCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 6 * 60 * 60 * 1000) {
      return { videoId: cached.videoId, videoIds: cached.videoIds, coverUrl: cached.coverUrl };
    }

    const hasArtist = Boolean(artist && artist.toLowerCase() !== 'unknown artist');
    const primaryQuery = hasArtist ? `${title} ${artist} official audio` : `${title} official audio`;
    const fallbackQuery = hasArtist ? `${title} ${artist} topic` : `${title} audio`;

    const fetchYtCandidates = async (q: string) => {
      try {
        const resp = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            signal: AbortSignal.timeout(7500),
          }
        );
        if (!resp.ok) return [];
        const html = await resp.text();
        return extractYouTubeCandidatesFromHtml(html, 16);
      } catch {
        return [];
      }
    };

    const primaryCandidates = await fetchYtCandidates(primaryQuery);
    const candidateMap = new Map<string, { videoId: string; score: number }>();

    const evaluateList = (list: ReturnType<typeof extractYouTubeCandidatesFromHtml>) => {
      for (const c of list) {
        const score = scoreStreamCandidate(c, {
          targetTitle: title,
          targetArtist: artist,
          targetDurationSec: cleanDuration,
        });
        const prev = candidateMap.get(c.videoId);
        if (!prev || score > prev.score) {
          candidateMap.set(c.videoId, { videoId: c.videoId, score });
        }
      }
    };

    evaluateList(primaryCandidates);

    const bestPrimaryScore = Math.max(-999, ...Array.from(candidateMap.values()).map((v) => v.score));
    // If primary search didn't yield a strong exact match, run a 2nd Topic/Artist lookup!
    if (bestPrimaryScore < 55) {
      const secondaryCandidates = await fetchYtCandidates(fallbackQuery);
      evaluateList(secondaryCandidates);
    }

    const sorted = Array.from(candidateMap.values()).sort((a, b) => b.score - a.score);
    const videoIds = sorted.map((s) => s.videoId).slice(0, 6);
    const videoId = videoIds[0] ?? '';
    if (!videoId) return null;

    const coverUrl = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    streamLookupCache.set(cacheKey, { videoId, videoIds, coverUrl, cachedAt: Date.now() });
    return { videoId, videoIds, coverUrl };
  }

  app.get('/api/playlist/resolve-stream', async (req, res) => {
    const title = sanitizeQueryParam(req.query.title, 140);
    const artist = sanitizeQueryParam(req.query.artist, 120);
    const durationSec = Number(req.query.durationSec) || 0;
    if (!title) {
      res.status(400).json({ error: 'Track title is required.' });
      return;
    }

    try {
      const resolved = await resolveBestYouTubeMatches(title, artist, durationSec);
      if (!resolved) {
        res.status(404).json({ error: `No playable audio stream matched "${title}".` });
        return;
      }
      res.json({ ok: true, ...resolved });
    } catch {
      res.status(502).json({ error: 'Could not resolve external audio stream right now.' });
    }
  });

  // Direct Full-Song Audio Resolver with 15-min URL cache (powers Global Web Audio DSP & Offline Downloads)
  const directAudioUrlCache = new Map<
    string,
    { url: string; mimeType: string; source: string; cachedAt: number }
  >();

  async function resolveDirectFullAudioUrl(
    title: string,
    artist: string,
    rawVid: string,
    durationSec: number,
    bypassCache = false
  ): Promise<{ url: string; mimeType: string; source: string } | null> {
    const cleanDuration = Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0;
    const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}::${rawVid}::${cleanDuration}`;
    if (!bypassCache) {
      const cached = directAudioUrlCache.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
        return { url: cached.url, mimeType: cached.mimeType, source: cached.source };
      }
    }

    const saveCache = (entry: { url: string; mimeType: string; source: string }) => {
      directAudioUrlCache.set(cacheKey, { ...entry, cachedAt: Date.now() });
      if (directAudioUrlCache.size > 220) {
        const firstKey = directAudioUrlCache.keys().next().value;
        if (firstKey) directAudioUrlCache.delete(firstKey);
      }
      return entry;
    };

    // 1. Strict-scored JioSaavn 320kbps M4A (rejects wrong language dubs, wrong artists & short previews!)
    if (title) {
      // Clean YouTube re-uploader titles like "Kesariya - Arijit Singh • Brahmastra" / channel "CDA Records"
      const isLabelChannel =
        /\b(records|music|official|vevo|topic|lyrics|studios?|entertainment|series|sony|zee|yrf|tips|saregama|7clouds|vibes|tv|channel|media|hits|audio|video)\b/i.test(
          artist || ''
        ) || !artist || artist.toLowerCase() === 'unknown artist';
      let effTitle = title
        .replace(/[•|].*$/g, ' ')
        .replace(/\((?:official|full|lyric|lyrics|audio|video|hd|hq|4k|from\s+[^)]+)[^)]*\)/gi, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio)|full\s+song|lyrical\s+video|lyric\s+video)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      let effArtist = artist;
      if (effTitle.includes(' - ')) {
        const parts = effTitle.split(' - ').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          if (isLabelChannel) {
            effTitle = parts[0];
            effArtist = parts[1];
          } else {
            effTitle = parts[0];
          }
        }
      }
      if (!effTitle) effTitle = title;

      const queries: string[] = [];
      if (effArtist && !isLabelChannel) {
        queries.push(`${effTitle} ${effArtist}`.trim());
      } else if (effArtist && effArtist !== artist) {
        queries.push(`${effTitle} ${effArtist}`.trim());
      }
      if (!queries.includes(effTitle)) queries.push(effTitle);

      for (const q of queries) {
        const saavnEndpoints = [
          `https://saavn.dev/api/search/songs?query=${encodeURIComponent(q)}&limit=8`,
          `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(q)}&limit=8`,
        ];
        for (const ep of saavnEndpoints) {
          try {
            const sr = await fetch(ep, { signal: AbortSignal.timeout(4800) });
            if (!sr.ok) continue;
            const sj = (await sr.json()) as {
              data?: {
                results?: Array<{
                  name?: string;
                  language?: string;
                  duration?: number | string;
                  artists?: { primary?: Array<{ name?: string }> };
                  primaryArtists?: string;
                  downloadUrl?: Array<{ quality?: string; url?: string; link?: string }>;
                }>;
              };
            };
            const list = sj?.data?.results || [];
            let bestItem: (typeof list)[number] | null = null;
            let bestScore = -999;

            for (const item of list) {
              const rawName = String(item.name || '')
                .replace(/&quot;/g, '"')
                .replace(/&amp;/g, '&')
                .replace(/&#039;/g, "'");
              const artStr = Array.isArray(item.artists?.primary)
                ? item.artists!.primary!.map((a) => a.name).filter(Boolean).join(', ')
                : String(item.primaryArtists || '');
              const itemDur = Number(item.duration) || 0;
              const sc = scoreSaavnCandidate(
                {
                  name: rawName,
                  artists: artStr,
                  language: String(item.language || ''),
                  durationSec: itemDur,
                },
                {
                  targetTitle: effTitle,
                  targetArtist: isLabelChannel && effArtist === artist ? '' : effArtist,
                  targetDurationSec: cleanDuration,
                }
              );
              if (sc > bestScore) {
                bestScore = sc;
                bestItem = item;
              }
            }

            if (bestItem && bestScore >= 65) {
              const dlList = Array.isArray(bestItem.downloadUrl) ? bestItem.downloadUrl : [];
              const highest = dlList[dlList.length - 1];
              const dlUrl = highest?.url || highest?.link;
              if (dlUrl && /^https?:\/\//i.test(dlUrl)) {
                return saveCache({ url: dlUrl, mimeType: 'audio/mp4', source: 'saavn' });
              }
            }
          } catch {
            // Try next endpoint
          }
        }
      }
    }

    // 2. Exact YouTube videoId -> Innertube adaptive full-length audio stream
    let videoId = /^[a-zA-Z0-9_-]{11}$/.test(rawVid) ? rawVid : '';
    if (!videoId && title) {
      const resolved = await resolveBestYouTubeMatches(title, artist, cleanDuration);
      videoId = resolved?.videoId || '';
    }

    if (videoId) {
      const innertubeClients = [
        {
          clientName: 'IOS',
          clientVersion: '19.45.4',
          deviceModel: 'iPhone16,2',
          userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1 like Mac OS X;)',
        },
        {
          clientName: 'ANDROID',
          clientVersion: '19.44.38',
          androidSdkVersion: 34,
          userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip',
        },
      ];

      for (const cli of innertubeClients) {
        try {
          const itResp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': cli.userAgent,
            },
            body: JSON.stringify({
              videoId,
              context: {
                client: {
                  clientName: cli.clientName,
                  clientVersion: cli.clientVersion,
                  ...(cli.deviceModel ? { deviceModel: cli.deviceModel } : {}),
                  ...(cli.androidSdkVersion ? { androidSdkVersion: cli.androidSdkVersion } : {}),
                  hl: 'en',
                  gl: 'US',
                },
              },
            }),
            signal: AbortSignal.timeout(6500),
          });
          if (!itResp.ok) continue;
          const itJson = (await itResp.json()) as {
            streamingData?: {
              adaptiveFormats?: Array<{
                mimeType?: string;
                url?: string;
                bitrate?: number;
              }>;
            };
          };
          const audioFormats = (itJson?.streamingData?.adaptiveFormats || [])
            .filter((f) => typeof f.url === 'string' && /^audio\//i.test(f.mimeType || ''))
            .sort((a, b) => {
              const aMp4 = (a.mimeType || '').includes('mp4') ? 1 : 0;
              const bMp4 = (b.mimeType || '').includes('mp4') ? 1 : 0;
              if (aMp4 !== bMp4) return bMp4 - aMp4;
              return (b.bitrate || 0) - (a.bitrate || 0);
            });
          const chosen = audioFormats[0];
          if (chosen?.url) {
            const safeMime = (chosen.mimeType || 'audio/mp4').split(';')[0].trim();
            return saveCache({ url: chosen.url, mimeType: safeMime, source: `innertube:${cli.clientName}` });
          }
        } catch {
          // Try next Innertube client
        }
      }

      // 3. Public Piped mirrors
      const pipedHosts = [
        'https://pipedapi.kavin.rocks',
        'https://pipedapi.adminforge.de',
        'https://api.piped.private.coffee',
      ];
      for (const host of pipedHosts) {
        try {
          const pr = await fetch(`${host}/streams/${encodeURIComponent(videoId)}`, {
            signal: AbortSignal.timeout(5000),
          });
          if (!pr.ok) continue;
          const pj = (await pr.json()) as {
            audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
          };
          const streams = (pj.audioStreams || [])
            .filter((s) => typeof s.url === 'string')
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
          const bestAudio = streams.find((s) => (s.mimeType || '').includes('mp4')) || streams[0];
          if (bestAudio?.url) {
            const safeMime = (bestAudio.mimeType || 'audio/mp4').split(';')[0].trim();
            return saveCache({ url: bestAudio.url, mimeType: safeMime, source: 'piped' });
          }
        } catch {
          // Next mirror
        }
      }
    }

    return null;
  }

  // Live Same-Origin Range-Enabled Full Audio Stream Proxy (enables real 48kHz Dolby/8D/3D/EQ DSP on ALL global & Spotify songs!)
  app.get('/api/audio/stream', async (req, res) => {
    const title = sanitizeQueryParam(req.query.title, 140);
    const artist = sanitizeQueryParam(req.query.artist, 120);
    const rawVid = sanitizeQueryParam(req.query.videoId, 24);
    const durationSec = Number(req.query.durationSec) || 0;

    if (!title && !rawVid) {
      res.status(400).json({ error: 'Song title or video ID is required.' });
      return;
    }

    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';

    const pipeUpstream = async (target: { url: string; mimeType: string }): Promise<'ok' | 'expired' | 'failed'> => {
      try {
        const parsed = new URL(target.url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'failed';
        const upHeaders: Record<string, string> = {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Accept: '*/*',
        };
        if (rangeHeader) upHeaders.Range = rangeHeader;

        const upstream = await fetch(target.url, {
          headers: upHeaders,
          signal: AbortSignal.timeout(18000),
        });
        if (upstream.status === 403 || upstream.status === 410) return 'expired';
        if (!upstream.ok && upstream.status !== 206) return 'failed';

        const ct = upstream.headers.get('content-type') || target.mimeType || 'audio/mp4';
        const safeMime = /^audio\//i.test(ct) ? ct.split(';')[0].trim() : target.mimeType || 'audio/mp4';
        const contentLength = upstream.headers.get('content-length');
        const contentRange = upstream.headers.get('content-range');

        res.status(upstream.status === 206 ? 206 : 200);
        res.setHeader('Content-Type', safeMime);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'private, max-age=600');
        if (contentLength) res.setHeader('Content-Length', contentLength);
        if (contentRange) res.setHeader('Content-Range', contentRange);

        if (!upstream.body) {
          res.end();
          return 'ok';
        }
        const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
        req.on('close', () => {
          nodeStream.destroy();
        });
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        nodeStream.pipe(res);
        return 'ok';
      } catch {
        return 'failed';
      }
    };

    try {
      let resolved = await resolveDirectFullAudioUrl(title, artist, rawVid, durationSec, false);
      if (!resolved) {
        res.status(404).json({ error: 'Direct full audio stream unavailable for this track.' });
        return;
      }
      const status = await pipeUpstream(resolved);
      if (status === 'expired') {
        resolved = await resolveDirectFullAudioUrl(title, artist, rawVid, durationSec, true);
        if (resolved && (await pipeUpstream(resolved)) === 'ok') return;
        if (!res.headersSent) {
          res.status(502).json({ error: 'Stream link expired.' });
        }
        return;
      }
      if (status === 'failed' && !res.headersSent) {
        res.status(502).json({ error: 'Upstream audio stream unavailable.' });
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Could not stream audio right now.' });
      }
    }
  });

  // Universal Offline Song Audio Fetcher (enables real offline caching for ANY song on AXIAR!)
  app.get('/api/audio/offline-stream', async (req, res) => {
    const title = sanitizeQueryParam(req.query.title, 140);
    const artist = sanitizeQueryParam(req.query.artist, 120);
    const rawVid = sanitizeQueryParam(req.query.videoId, 24);
    const durationSec = Number(req.query.durationSec) || 0;
    const MAX_AUDIO_BYTES = 24 * 1024 * 1024;

    if (!title && !rawVid) {
      res.status(400).json({ error: 'Song title or video ID is required.' });
      return;
    }

    const streamUrlToClient = async (audioUrl: string, fallbackMime = 'audio/mpeg'): Promise<boolean> => {
      try {
        const parsed = new URL(audioUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        const upstream = await fetch(audioUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(22000),
        });
        if (!upstream.ok) return false;
        const cl = Number(upstream.headers.get('content-length') || 0);
        if (cl > MAX_AUDIO_BYTES) return false;
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.length < 4096 || buf.length > MAX_AUDIO_BYTES) return false;
        const ct = upstream.headers.get('content-type') || fallbackMime;
        const safeMime = /^audio\//i.test(ct) ? ct.split(';')[0].trim() : fallbackMime;
        res.setHeader('Content-Type', safeMime);
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.end(buf);
        return true;
      } catch {
        return false;
      }
    };

    try {
      const resolved = await resolveDirectFullAudioUrl(title, artist, rawVid, durationSec, false);
      if (resolved && (await streamUrlToClient(resolved.url, resolved.mimeType))) {
        return;
      }
      res.status(502).json({ error: `Could not fetch full offline audio for "${title || rawVid}" right now. Try again shortly.` });
    } catch {
      res.status(502).json({ error: 'Offline download temporarily unavailable.' });
    }
  });

  // --- Real Discord OAuth2 + Rich Presence Status Endpoints ---
  app.get('/api/discord/status', (req, res) => {
    cleanupExpiredState();
    const config = getDiscordConfig();
    const token = extractDiscordSessionToken(req);
    const session = token ? discordSessions.get(token) ?? null : null;

    res.json({
      oauthConfigured: config.configured,
      clientId: /^\d{17,20}$/.test(config.clientId) ? config.clientId : null,
      callbackUrl: config.callbackUrl,
      connected: Boolean(session),
      user: session?.user ?? null,
      lastActivity: session?.lastActivity ?? null,
    });
  });

  app.get('/api/discord/auth-url', (_req, res) => {
    cleanupExpiredState();
    const config = getDiscordConfig();
    if (!config.configured) {
      res.status(503).json({
        error:
          'Discord OAuth is not configured yet. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in AI Studio Secrets.',
        callbackUrl: config.callbackUrl,
      });
      return;
    }

    const state = crypto.randomBytes(24).toString('hex');
    pendingOAuthStates.set(state, {
      createdAt: Date.now(),
      redirectUri: config.callbackUrl,
      status: 'pending',
    });

    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.callbackUrl,
      response_type: 'code',
      scope: 'identify',
      state,
      prompt: 'consent',
    });

    res.json({
      url: `https://discord.com/oauth2/authorize?${params.toString()}`,
      state,
      callbackUrl: config.callbackUrl,
    });
  });

  // Reliable polling fallback when Discord COOP or iframe sandboxing severs window.opener
  app.get('/api/discord/poll', (req, res) => {
    cleanupExpiredState();
    const state = sanitizeQueryParam(req.query.state, 128);
    if (!state) {
      res.status(400).json({ status: 'invalid' });
      return;
    }

    const entry = pendingOAuthStates.get(state);
    if (!entry) {
      res.json({ status: 'expired' });
      return;
    }

    if (entry.status === 'pending') {
      res.json({ status: 'pending' });
      return;
    }

    // One-time claim: remove state immediately upon completion/error delivery
    pendingOAuthStates.delete(state);

    if (entry.status === 'error') {
      res.json({ status: 'error', error: entry.error || 'Discord sign-in failed.' });
      return;
    }

    res.json({
      status: 'completed',
      sessionToken: entry.sessionToken,
      user: entry.user,
    });
  });

  app.get(['/api/discord/callback', '/api/discord/callback/'], async (req, res) => {
    cleanupExpiredState();
    const code = sanitizeQueryParam(req.query.code, 256);
    const state = sanitizeQueryParam(req.query.state, 128);
    const oauthError = sanitizeQueryParam(req.query.error, 128);
    const oauthErrorDesc = sanitizeQueryParam(req.query.error_description, 240);

    const savedState = state ? pendingOAuthStates.get(state) : null;

    if (oauthError) {
      const cleanErr = oauthErrorDesc || oauthError;
      if (savedState) {
        savedState.status = 'error';
        savedState.error = `Discord authorization cancelled: ${cleanErr}`;
      }
      res.status(400).send(`<!doctype html><html><body style="background:#000;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
        <div>
          <p style="font-size:15px;font-weight:600;">Discord authorization was cancelled</p>
          <p style="font-size:13px;color:#9ca3af;margin-top:8px;">${cleanErr.replace(/[<>&"]/g, '')}</p>
          <p style="font-size:12px;color:#6b7280;margin-top:12px;">You may close this window and return to AXIAR.</p>
        </div>
        <script>setTimeout(() => window.close(), 1800);</script>
      </body></html>`);
      return;
    }

    if (!code || !savedState || savedState.status !== 'pending') {
      res.status(400).send(`<!doctype html><html><body style="background:#000;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
        <div>
          <p style="font-size:15px;font-weight:600;">Invalid or expired Discord authorization state</p>
          <p style="font-size:13px;color:#9ca3af;margin-top:8px;">Close this window and click Connect Discord in AXIAR Settings again.</p>
        </div>
      </body></html>`);
      return;
    }

    const config = getDiscordConfig();
    if (!config.configured) {
      savedState.status = 'error';
      savedState.error = 'Discord OAuth is not configured on the server.';
      res.status(503).send('Discord OAuth is not configured on the server.');
      return;
    }

    try {
      const tokenBody = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: savedState.redirectUri,
      });

      const tokenResp = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
        signal: AbortSignal.timeout(8000),
      });

      if (!tokenResp.ok) {
        let discordReason = `HTTP ${tokenResp.status}`;
        try {
          const errJson = (await tokenResp.json()) as { error?: string; error_description?: string };
          discordReason = errJson.error_description || errJson.error || discordReason;
        } catch {
          // Keep HTTP status reason
        }
        throw new Error(
          `Discord token exchange failed (${discordReason}). Verify your DISCORD_CLIENT_SECRET and ensure "${savedState.redirectUri}" is added under Discord OAuth2 Redirects.`
        );
      }

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (!tokenData.access_token) {
        throw new Error('Discord did not return an access token.');
      }

      const meResp = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!meResp.ok) {
        throw new Error(`Failed to fetch Discord user profile (HTTP ${meResp.status}).`);
      }

      const me = (await meResp.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      };

      const userProfile: DiscordUserProfile = {
        id: String(me.id),
        username: String(me.username),
        globalName: me.global_name ? String(me.global_name) : null,
        avatarUrl: me.avatar
          ? `https://cdn.discordapp.com/avatars/${encodeURIComponent(me.id)}/${encodeURIComponent(me.avatar)}.png?size=128`
          : null,
      };

      const sessionToken = crypto.randomBytes(32).toString('hex');
      discordSessions.set(sessionToken, {
        user: userProfile,
        accessToken: tokenData.access_token,
        expiresAt: Date.now() + Math.max(Number(tokenData.expires_in) || 3600, 86400 * 30) * 1000,
        lastActivity: null,
      });
      persistDiscordSessions();
      setDiscordSessionCookie(res, sessionToken);

      // Mark state completed so /api/discord/poll delivers the session even if window.opener is null
      savedState.status = 'completed';
      savedState.sessionToken = sessionToken;
      savedState.user = userProfile;

      const payloadJson = JSON.stringify({
        type: 'NOMUS_DISCORD_AUTH_SUCCESS',
        state,
        sessionToken,
        user: userProfile,
      }).replace(/</g, '\\u003c');

      res.send(`<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>AXIAR — Discord Connected</title></head>
  <body style="background:#000;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
    <div style="text-align:center;max-width:360px;">
      <svg width="48" height="48" viewBox="0 0 512 512" fill="none" style="margin:0 auto 14px;display:block;">
        <rect x="20" y="20" width="472" height="472" rx="112" fill="#000" stroke="#d4af5a" stroke-width="20"/>
        <path d="M136 392 L256 108 L376 392" stroke="#d4af5a" stroke-width="22"/>
        <rect x="250" y="208" width="12" height="148" rx="6" fill="#d4af5a"/>
        <rect x="228" y="238" width="10" height="98" rx="5" fill="#d4af5a"/>
        <rect x="274" y="238" width="10" height="98" rx="5" fill="#d4af5a"/>
      </svg>
      <p style="font-size:16px;font-weight:700;margin:0;">Discord connected to AXIAR</p>
      <p style="font-size:13px;color:#9ca3af;margin:8px 0 0;">Signed in as @${userProfile.username.replace(/[<>&"]/g, '')}. You can close this window and return to AXIAR.</p>
    </div>
    <script>
      const payload = ${payloadJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, '*');
        }
      } catch {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('nomus_discord_auth_v1');
          ch.postMessage(payload);
          ch.close();
        }
      } catch {}
      setTimeout(() => { try { window.close(); } catch {} }, 450);
    </script>
  </body>
</html>`);
    } catch (err) {
      const safeMsg = err instanceof Error ? err.message : 'Could not complete Discord sign-in.';
      savedState.status = 'error';
      savedState.error = safeMsg;

      res.status(500).send(`<!doctype html><html><body style="background:#000;color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
        <div style="max-width:420px;">
          <p style="font-size:15px;font-weight:700;color:#fb7185;">Could not complete Discord sign-in</p>
          <p style="font-size:13px;color:#d1d5db;margin-top:8px;line-height:1.5;">${safeMsg.replace(/[<>&"]/g, '')}</p>
          <p style="font-size:12px;color:#6b7280;margin-top:14px;">Close this window and check AXIAR Settings.</p>
        </div>
      </body></html>`);
    }
  });

  app.post('/api/discord/disconnect', (req, res) => {
    const token = extractDiscordSessionToken(req);
    if (token) {
      discordSessions.delete(token);
      persistDiscordSessions();
    }
    clearDiscordSessionCookie(res);
    res.json({ ok: true, connected: false });
  });

  app.post('/api/discord/presence', (req, res) => {
    const token = extractDiscordSessionToken(req);
    const session = token ? discordSessions.get(token) ?? null : null;
    const action = req.body?.action === 'clear' ? 'clear' : 'update';
    const activity = action === 'clear' ? null : (req.body?.activity as DiscordActivityPayload | null) ?? null;

    if (session) {
      session.lastActivity = activity;
    }

    res.json({
      ok: true,
      syncedAccount: Boolean(session),
      action,
      activity,
    });
  });

  // Downloadable zero-dependency official Discord Local IPC Bridge for Windows/macOS/Linux
  app.get('/api/discord/companion-script', (_req, res) => {
    const config = getDiscordConfig();
    const script = buildDiscordCompanionScript(config.clientId);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="axiar-discord-rpc.mjs"');
    res.send(script);
  });

  // Downloadable 1-click Windows standalone Desktop Widget launcher (.bat)
  app.get('/api/widget/windows-launcher', (_req, res) => {
    const widgetUrl = `${getAppBaseUrl()}/?widget=1`;
    const bat = [
      '@echo off',
      'title AXIAR Desktop Widget',
      'setlocal',
      `set "WIDGET_URL=${widgetUrl}"`,
      'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
      '  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%WIDGET_URL%" --window-size=380,260',
      '  exit /b',
      ')',
      'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
      '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%WIDGET_URL%" --window-size=380,260',
      '  exit /b',
      ')',
      'start "" "%WIDGET_URL%"',
      '',
    ].join('\r\n');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Launch-AXIAR-Widget.bat"');
    res.send(bat);
  });

  // Serve minimal Electron desktop wrapper files for the zero-prerequisite Windows PC Auto-Installer
  app.get('/api/download/desktop-file/:name', (req, res) => {
    const fileName = path.basename(String(req.params.name || ''));
    const publicBaseUrl = (
      process.env.SHARED_APP_URL ||
      'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app'
    ).replace(/\/+$/, '');

    if (fileName === 'package.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.json({
        name: 'axiar-desktop',
        version: '1.0.0',
        private: true,
        main: 'main.cjs',
        dependencies: {
          electron: '^34.0.0',
        },
      });
      return;
    }

    if (fileName === 'main.cjs') {
      const electronMainPath = path.resolve(__dirname, 'electron-main.cjs');
      if (!fs.existsSync(electronMainPath)) {
        res.status(404).send('Desktop runner not found.');
        return;
      }
      const raw = fs
        .readFileSync(electronMainPath, 'utf8')
        .replace(
          'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app',
          publicBaseUrl
        );
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(raw);
      return;
    }

    if (fileName === 'preload.cjs') {
      const preloadPath = path.resolve(__dirname, 'preload.cjs');
      if (!fs.existsSync(preloadPath)) {
        res.status(404).send('Desktop preload not found.');
        return;
      }
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(fs.readFileSync(preloadPath, 'utf8'));
      return;
    }

    if (fileName === 'electron-local-server.cjs') {
      const localSrvPath = path.resolve(__dirname, 'electron-local-server.cjs');
      if (!fs.existsSync(localSrvPath)) {
        res.status(404).send('Desktop local server not found.');
        return;
      }
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(fs.readFileSync(localSrvPath, 'utf8'));
      return;
    }

    if (fileName === 'Launch-AXIAR.vbs') {
      const vbs = [
        'Set sh = CreateObject("WScript.Shell")',
        'Set fso = CreateObject("Scripting.FileSystemObject")',
        'appDir = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%\\AXIAR-Desktop")',
        'electronExe = appDir & "\\node_modules\\electron\\dist\\electron.exe"',
        'If fso.FileExists(electronExe) Then',
        '  sh.Run """" & electronExe & """ """ & appDir & """", 0, False',
        'Else',
        '  edge = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe")',
        '  chrome = sh.ExpandEnvironmentStrings("%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe")',
        `  url = "${publicBaseUrl}/?autostart=1"`,
        '  If fso.FileExists(edge) Then',
        '    sh.Run """" & edge & """ --app=" & url, 1, False',
        '  ElseIf fso.FileExists(chrome) Then',
        '    sh.Run """" & chrome & """ --app=" & url, 1, False',
        '  Else',
        '    sh.Run url, 1, False',
        '  End If',
        'End If',
        '',
      ].join('\r\n');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(vbs);
      return;
    }

    res.status(404).send('File not found.');
  });

  // 1-Click Windows Auto-Start Discord RPC Bridge (.bat) for Web Browser users
  app.get('/api/download/discord-bridge-starter', (_req, res) => {
    const publicBaseUrl = getAppBaseUrl().replace(/\/+$/, '');
    const config = getDiscordConfig();
    const safeClientId = config.clientId.replace(/[^0-9]/g, '');

    const bat = [
      '@echo off',
      'title AXIAR Discord RPC Auto-Bridge',
      'setlocal',
      'echo ==========================================================',
      'echo    AXIAR DISCORD RICH PRESENCE - 1-CLICK AUTO BRIDGE',
      'echo ==========================================================',
      'echo.',
      `set "AXIAR_URL=${publicBaseUrl}"`,
      'set "BRIDGE_DIR=%LOCALAPPDATA%\\AXIAR-Discord-Bridge"',
      'if not exist "%BRIDGE_DIR%" mkdir "%BRIDGE_DIR%"',
      '',
      'where node >nul 2>nul',
      'if errorlevel 1 (',
      '  echo [1/3] Node.js not found - installing Node.js LTS automatically...',
      '  where winget >nul 2>nul',
      '  if not errorlevel 1 (',
      '    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent',
      '  )',
      '  set "PATH=%ProgramFiles%\\nodejs;%LOCALAPPDATA%\\Programs\\nodejs;%PATH%"',
      ')',
      '',
      'echo [2/3] Downloading latest AXIAR Discord RPC bridge...',
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = \'SilentlyContinue\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/discord/companion-script\' -OutFile \'%BRIDGE_DIR%\\axiar-discord-rpc.mjs\'"',
      '',
      'echo [3/3] Starting background Discord RPC bridge + Windows Startup auto-connect...',
      `> "%BRIDGE_DIR%\\Run-Bridge-Hidden.vbs" echo Set sh = CreateObject("WScript.Shell")`,
      `>> "%BRIDGE_DIR%\\Run-Bridge-Hidden.vbs" echo sh.Run "cmd /c node ""%BRIDGE_DIR%\\axiar-discord-rpc.mjs"" ${safeClientId}", 0, False`,
      'copy /y "%BRIDGE_DIR%\\Run-Bridge-Hidden.vbs" "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\AXIAR-Discord-Bridge.vbs" >nul 2>nul',
      'start "" wscript.exe "%BRIDGE_DIR%\\Run-Bridge-Hidden.vbs"',
      'echo.',
      'echo   DONE! AXIAR Discord Bridge is now running silently in background',
      'echo   and will auto-connect every time Windows starts!',
      'echo   Return to AXIAR in your browser - it will connect automatically.',
      'timeout /t 4 >nul',
      'exit /b 0',
      '',
    ].join('\r\n');

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="Start-AXIAR-Discord-Bridge.bat"');
    res.send(bat);
  });

  // --- Live Cloud OTA Auto-Update Endpoints for Installed AXIAR Desktop (.exe) Users ---
  let cachedOtaManifest: {
    computedAt: number;
    indexMtimeMs: number;
    payload: {
      ok: true;
      version: string;
      buildId: string;
      updatedAtMs: number;
      fileCount: number;
      totalBytes: number;
      files: Array<{ path: string; size: number; sha256: string }>;
    };
  } | null = null;

  function computeOtaManifest() {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexPath)) return null;

    const indexStat = fs.statSync(indexPath);
    if (
      cachedOtaManifest &&
      Date.now() - cachedOtaManifest.computedAt < 30_000 &&
      cachedOtaManifest.indexMtimeMs === indexStat.mtimeMs
    ) {
      return cachedOtaManifest.payload;
    }

    let version = '7.0.0';
    try {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
        version?: string;
      };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        version = pkg.version.trim();
      }
    } catch {
      // Keep default version
    }

    const files: Array<{ path: string; size: number; sha256: string }> = [];
    let totalBytes = 0;

    const walk = (dir: string, relBase: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, rel);
        } else if (entry.isFile()) {
          // Keep AXIAR logo & NO NEED creator banner assets, skip unrelated screenshots to keep OTA updates lightweight
          const allowedAistudioAssets = new Set([
            'assets/aistudio/image_9e1e0d89.png',
            'assets/aistudio/ChatGPT_Image_Feb_23__2026__10_02_03_PM_97962b6b.png',
          ]);
          if (rel.startsWith('assets/aistudio/') && !allowedAistudioAssets.has(rel)) {
            continue;
          }
          const buf = fs.readFileSync(full);
          const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
          files.push({ path: rel, size: buf.length, sha256 });
          totalBytes += buf.length;
        }
      }
    };

    walk(distDir, '');
    files.sort((a, b) => a.path.localeCompare(b.path));
    const buildId = crypto
      .createHash('sha256')
      .update(files.map((f) => `${f.path}:${f.sha256}`).join('\n'))
      .digest('hex')
      .slice(0, 16);

    const payload = {
      ok: true as const,
      version,
      buildId,
      updatedAtMs: Math.round(indexStat.mtimeMs),
      fileCount: files.length,
      totalBytes,
      files,
    };

    cachedOtaManifest = {
      computedAt: Date.now(),
      indexMtimeMs: indexStat.mtimeMs,
      payload,
    };
    return payload;
  }

  app.get('/api/app/ota-manifest', (_req, res) => {
    const manifest = computeOtaManifest();
    if (!manifest) {
      res.status(503).json({
        ok: false,
        error: 'Cloud update bundle is building. Try again shortly.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(manifest);
  });

  app.get('/api/app/ota-file', (req, res) => {
    const rawRel = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!rawRel || rawRel.length > 260 || rawRel.includes('\0') || rawRel.includes('..') || rawRel.startsWith('/')) {
      res.status(400).json({ ok: false, error: 'Invalid OTA file path.' });
      return;
    }
    const distDir = path.resolve(__dirname, 'dist');
    const resolved = path.resolve(distDir, rawRel);
    if (!resolved.startsWith(distDir + path.sep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      res.status(404).json({ ok: false, error: 'OTA file not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(resolved);
  });

  // Direct 1-Click Download of compiled AXIAR Android + Android Auto APK
  app.get('/api/download/android-apk', (_req, res) => {
    const apkPath = path.resolve(process.cwd(), 'dist-apk', 'AXIAR-Android.apk');
    if (!fs.existsSync(apkPath)) {
      res.status(404).json({
        error: 'APK not built yet on server. Run Build-AXIAR-APK.bat or npm run build:apk.',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="AXIAR-Android.apk"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(apkPath);
  });

  // Downloadable zero-prerequisite Windows PC Auto-Installer (.bat)
  // Automatically downloads Node.js LTS (if missing), Electron desktop shell, Discord RPC bridge,
  // Taskbar Hover Play/Pause/Next controls, and creates Desktop + Start Menu shortcuts.
  app.get('/api/download/pc-installer', (_req, res) => {
    const publicBaseUrl = (
      process.env.SHARED_APP_URL ||
      'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app'
    ).replace(/\/+$/, '');

    const installerBat = [
      '@echo off',
      'title AXIAR Music - Automatic Windows PC Installer',
      'setlocal',
      '',
      'echo ==========================================================',
      'echo    AXIAR MUSIC - AUTOMATIC WINDOWS PC INSTALLER',
      'echo ==========================================================',
      'echo.',
      'echo This installer will automatically download everything',
      'echo AXIAR needs on your PC and create a Desktop shortcut.',
      'echo.',
      '',
      `set "AXIAR_URL=${publicBaseUrl}"`,
      'set "APP_DIR=%LOCALAPPDATA%\\AXIAR-Desktop"',
      'if not exist "%APP_DIR%" mkdir "%APP_DIR%"',
      '',
      'echo [1/4] Downloading AXIAR desktop app files...',
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = \'SilentlyContinue\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/download/desktop-file/main.cjs\' -OutFile \'%APP_DIR%\\main.cjs\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/download/desktop-file/electron-local-server.cjs\' -OutFile \'%APP_DIR%\\electron-local-server.cjs\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/download/desktop-file/preload.cjs\' -OutFile \'%APP_DIR%\\preload.cjs\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/download/desktop-file/package.json\' -OutFile \'%APP_DIR%\\package.json\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/download/desktop-file/Launch-AXIAR.vbs\' -OutFile \'%APP_DIR%\\Launch-AXIAR.vbs\'; Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/api/discord/companion-script\' -OutFile \'%APP_DIR%\\axiar-discord-rpc.mjs\'; try { Invoke-WebRequest -UseBasicParsing -Uri \'%AXIAR_URL%/favicon.ico\' -OutFile \'%APP_DIR%\\axiar.ico\' } catch {}"',
      '',
      'echo [2/4] Checking Node.js runtime...',
      'where node >nul 2>nul',
      'if errorlevel 1 (',
      '  echo   Node.js not detected - installing Node.js LTS automatically...',
      '  where winget >nul 2>nul',
      '  if not errorlevel 1 (',
      '    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent',
      '  )',
      '  set "PATH=%ProgramFiles%\\nodejs;%LOCALAPPDATA%\\Programs\\nodejs;%PATH%"',
      ')',
      '',
      'where node >nul 2>nul',
      'if errorlevel 1 (',
      '  echo   Downloading official Node.js LTS package...',
      '  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = \'SilentlyContinue\'; Invoke-WebRequest -UseBasicParsing -Uri \'https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi\' -OutFile \"$env:TEMP\\axiar-node-lts.msi\""',
      '  if exist "%TEMP%\\axiar-node-lts.msi" (',
      '    msiexec /i "%TEMP%\\axiar-node-lts.msi" /qn /norestart',
      '    del /f /q "%TEMP%\\axiar-node-lts.msi" >nul 2>nul',
      '    set "PATH=%ProgramFiles%\\nodejs;%LOCALAPPDATA%\\Programs\\nodejs;%PATH%"',
      '  )',
      ')',
      '',
      'where npm >nul 2>nul',
      'if not errorlevel 1 (',
      '  echo [3/4] Installing AXIAR Desktop Engine (Taskbar Hover Controls + Discord RPC)...',
      '  pushd "%APP_DIR%"',
      '  if not exist "%APP_DIR%\\node_modules\\electron\\dist\\electron.exe" (',
      '    call npm install --no-audit --no-fund --loglevel=error',
      '  )',
      '  popd',
      ') else (',
      '  echo [3/4] Setting up lightweight Windows App Mode launcher...',
      ')',
      '',
      'echo [4/4] Creating Desktop and Start Menu shortcuts...',
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $appDir = \'%APP_DIR%\'; $vbsPath = Join-Path $appDir \'Launch-AXIAR.vbs\'; $icon = Join-Path $appDir \'axiar.ico\'; $desktop = [Environment]::GetFolderPath(\'Desktop\'); $startMenu = Join-Path $env:APPDATA \'Microsoft\\Windows\\Start Menu\\Programs\'; foreach ($dir in @($desktop, $startMenu)) { $lnk = $ws.CreateShortcut((Join-Path $dir \'AXIAR Music.lnk\')); $lnk.TargetPath = \'wscript.exe\'; $lnk.Arguments = ([char]34 + $vbsPath + [char]34); $lnk.WorkingDirectory = $appDir; if (Test-Path $icon) { $lnk.IconLocation = $icon }; $lnk.Description = \'AXIAR Music Desktop App\'; $lnk.Save() }"',
      '',
      'echo.',
      'echo ==========================================================',
      'echo   AXIAR MUSIC INSTALLED SUCCESSFULLY!',
      'echo   - Desktop shortcut created: AXIAR Music',
      'echo   - Start Menu shortcut created: AXIAR Music',
      'echo   Launching AXIAR now...',
      'echo ==========================================================',
      'start "" wscript.exe "%APP_DIR%\\Launch-AXIAR.vbs"',
      'timeout /t 4 >nul',
      'exit /b 0',
      '',
    ].join('\r\n');

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="AXIAR-PC-Auto-Installer.bat"');
    res.send(installerBat);
  });

  // Register AXIAR v7.0 routes: Global Search, Spotify OAuth + Sync, Real-Time WebSocket Lounge/DM Chat & Feedback
  v7Hooks = registerV7Features({
    app,
    httpServer,
    dataDir: HOST_UPLOADS_DIR,
    firebaseWebApiKey,
    getAppBaseUrl,
    extractExternalPlaylist: async (rawUrl: string) => {
      const result = await extractExternalPlaylist(rawUrl);
      if (!result.ok) return result;
      return {
        ok: true as const,
        playlist: {
          ...result.playlist,
          id: `ext_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          importedAtMs: Date.now(),
        },
      };
    },
  });

  // --- Vite Middleware (Dev) or Static Assets (Production) ---
  if (!isProduction) {
    // HMR is disabled in this environment; serve a WebSocket-free /@vite/client shim
    // so Vite 8 dev CSS injection and import.meta.hot work without opening broken HMR sockets.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  return url.includes('?') ? url + '&' + queryToInject : url + '?' + queryToInject;
}
export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : Object) {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AXIAR v7.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
