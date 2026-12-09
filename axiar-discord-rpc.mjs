#!/usr/bin/env node
/**
 * AXIAR Official Discord Rich Presence Local IPC Bridge (Zero Dependencies)
 * Uses built-in Node.js modules (node:http, node:net, node:os, node:path, node:crypto, node:fs)
 * — NO `npm install discord-rpc` required.
 *
 * Works both standalone (`node axiar-discord-rpc.mjs [DISCORD_CLIENT_ID]`)
 * and embedded inside the AXIAR Windows Desktop (.exe) Electron wrapper.
 */
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_PORT = 64630;
const DEFAULT_DISCORD_CLIENT_ID = '1577423830106767422';

function readClientIdFromDotEnv() {
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [path.join(process.cwd(), '.env'), path.join(dir, '.env')];
    for (const envPath of candidates) {
      if (!fs.existsSync(envPath)) continue;
      const content = fs.readFileSync(envPath, 'utf8');
      const match = /^\s*DISCORD_CLIENT_ID\s*=\s*["']?(\d{17,20})["']?/m.exec(content);
      if (match && match[1]) return match[1];
    }
  } catch {
    // Ignore missing/unreadable .env
  }
  return '';
}

function isValidClientId(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id.trim());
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
    return `\\\\.\\pipe\\discord-ipc-${index}`;
  }
  const base =
    process.env.XDG_RUNTIME_DIR ||
    process.env.TMPDIR ||
    process.env.TMP ||
    process.env.TEMP ||
    os.tmpdir();
  return path.join(base, `discord-ipc-${index}`);
}

function sanitizeActivityForDiscordIpc(rawActivity) {
  if (!rawActivity || typeof rawActivity !== 'object') return null;

  const activity = {
    type: typeof rawActivity.type === 'number' ? rawActivity.type : 2, // 2 = Listening
  };

  if (typeof rawActivity.details === 'string' && rawActivity.details.trim()) {
    activity.details = rawActivity.details.trim().slice(0, 128);
  }
  if (typeof rawActivity.state === 'string' && rawActivity.state.trim()) {
    activity.state = rawActivity.state.trim().slice(0, 128);
  }

  if (rawActivity.timestamps && typeof rawActivity.timestamps === 'object') {
    const startRaw = Number(rawActivity.timestamps.start);
    const endRaw = Number(rawActivity.timestamps.end);
    const timestamps = {};
    if (Number.isFinite(startRaw) && startRaw > 0) {
      timestamps.start = startRaw > 1e12 ? Math.floor(startRaw / 1000) : Math.floor(startRaw);
    }
    if (Number.isFinite(endRaw) && endRaw > 0) {
      timestamps.end = endRaw > 1e12 ? Math.floor(endRaw / 1000) : Math.floor(endRaw);
    }
    if (Object.keys(timestamps).length > 0) {
      activity.timestamps = timestamps;
    }
  }

  if (rawActivity.assets && typeof rawActivity.assets === 'object') {
    const assets = {};
    if (typeof rawActivity.assets.large_image === 'string' && rawActivity.assets.large_image.trim()) {
      assets.large_image = rawActivity.assets.large_image.trim().slice(0, 256);
    }
    if (typeof rawActivity.assets.large_text === 'string' && rawActivity.assets.large_text.trim()) {
      assets.large_text = rawActivity.assets.large_text.trim().slice(0, 128);
    }
    if (typeof rawActivity.assets.small_image === 'string' && rawActivity.assets.small_image.trim()) {
      assets.small_image = rawActivity.assets.small_image.trim().slice(0, 256);
    }
    if (typeof rawActivity.assets.small_text === 'string' && rawActivity.assets.small_text.trim()) {
      assets.small_text = rawActivity.assets.small_text.trim().slice(0, 128);
    }
    if (Object.keys(assets).length > 0) {
      activity.assets = assets;
    }
  }

  if (Array.isArray(rawActivity.buttons)) {
    const buttons = rawActivity.buttons
      .filter(
        (b) =>
          b &&
          typeof b.label === 'string' &&
          b.label.trim() &&
          typeof b.url === 'string' &&
          /^https?:\/\//i.test(b.url.trim())
      )
      .slice(0, 2)
      .map((b) => ({
        label: b.label.trim().slice(0, 32),
        url: b.url.trim().slice(0, 512),
      }));
    if (buttons.length > 0) {
      activity.buttons = buttons;
    }
  }

  return activity;
}

export function startDiscordRpcBridge(options = {}) {
  const port = Number(options.port || DEFAULT_PORT);
  let activeClientId =
    (isValidClientId(options.clientId) && options.clientId.trim()) ||
    (isValidClientId(process.argv[2]) && process.argv[2].trim()) ||
    (isValidClientId(process.env.DISCORD_CLIENT_ID) && process.env.DISCORD_CLIENT_ID.trim()) ||
    readClientIdFromDotEnv() ||
    DEFAULT_DISCORD_CLIENT_ID;

  let ipcSocket = null;
  let ipcReady = false;
  let ipcUser = null;
  let ipcBuffer = Buffer.alloc(0);
  let reconnectTimer = null;
  let currentPresence = null;
  let closed = false;

  function scheduleReconnect(delayMs = 4000) {
    if (closed || reconnectTimer || !isValidClientId(activeClientId)) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectDiscordIpc(0);
    }, delayMs);
  }

  function disconnectIpc() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    ipcReady = false;
    ipcUser = null;
    ipcBuffer = Buffer.alloc(0);
    if (ipcSocket) {
      try {
        ipcSocket.destroy();
      } catch {
        // Ignore
      }
      ipcSocket = null;
    }
  }

  function sendActivityToDiscord(activity) {
    currentPresence = activity;
    if (!ipcSocket || !ipcReady) return false;
    const sanitized = sanitizeActivityForDiscordIpc(activity);
    const frame = encodeIpcFrame(1, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity: sanitized || undefined,
      },
      nonce: crypto.randomUUID(),
    });
    try {
      ipcSocket.write(frame);
      return true;
    } catch {
      return false;
    }
  }

  function connectDiscordIpc(index = 0) {
    if (closed || !isValidClientId(activeClientId)) return;
    if (index > 9) {
      ipcReady = false;
      scheduleReconnect(5000);
      return;
    }

    const pipePath = getDiscordIpcPath(index);
    const socket = net.createConnection(pipePath);

    socket.on('connect', () => {
      if (closed) {
        socket.destroy();
        return;
      }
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
            console.log(
              '[AXIAR Discord RPC] Handshake READY for user:',
              ipcUser?.username || 'Discord User'
            );
            if (currentPresence) {
              sendActivityToDiscord(currentPresence);
            }
          } else if (op === 2) {
            console.warn('[AXIAR Discord RPC] Discord closed IPC connection:', msg.message || msg.code);
          }
        } catch {
          // Ignore malformed JSON frames
        }
      }
    });

    socket.on('error', () => {
      socket.destroy();
      if (!ipcReady && !closed) {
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

  function applyClientId(nextId) {
    if (!isValidClientId(nextId)) return false;
    const trimmed = nextId.trim();
    if (trimmed === activeClientId && (ipcSocket || reconnectTimer)) {
      return true;
    }
    activeClientId = trimmed;
    disconnectIpc();
    connectDiscordIpc(0);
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
      res.end(
        JSON.stringify({
          ok: true,
          ipcReady,
          clientIdConfigured: isValidClientId(activeClientId),
          clientId: isValidClientId(activeClientId) ? activeClientId : null,
          username: ipcUser?.username || null,
        })
      );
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
          if (isValidClientId(body.clientId)) {
            applyClientId(body.clientId);
          }

          if (req.url === '/config') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: true,
                ipcReady,
                clientIdConfigured: isValidClientId(activeClientId),
                username: ipcUser?.username || null,
              })
            );
            return;
          }

          if (body.action === 'clear' || !body.activity) {
            const sent = sendActivityToDiscord(null);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: true,
                cleared: true,
                ipcReady,
                sent,
                username: ipcUser?.username || null,
              })
            );
            return;
          }

          const sent = sendActivityToDiscord(body.activity);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              updated: true,
              ipcReady,
              sent,
              username: ipcUser?.username || null,
            })
          );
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

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.log(`[AXIAR Discord RPC] Bridge already running on http://127.0.0.1:${port}`);
    } else {
      console.error('[AXIAR Discord RPC] Server error:', err?.message || err);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`[AXIAR Discord RPC] Local bridge listening on http://127.0.0.1:${port}`);
    if (isValidClientId(activeClientId)) {
      connectDiscordIpc(0);
    } else {
      console.log(
        '[AXIAR Discord RPC] Waiting for Discord Client ID (pass as argument 1, set DISCORD_CLIENT_ID, or open AXIAR to sync automatically).'
      );
    }
  });

  return {
    server,
    close() {
      closed = true;
      try {
        sendActivityToDiscord(null);
      } catch {
        // Ignore
      }
      disconnectIpc();
      try {
        server.close();
      } catch {
        // Ignore
      }
    },
  };
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  startDiscordRpcBridge();
}
