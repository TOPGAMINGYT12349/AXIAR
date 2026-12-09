const { app, BrowserWindow, Notification, globalShortcut, ipcMain, nativeImage, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { startLocalDesktopServer } = require('./electron-local-server.cjs');

// Windows 7–11 graphics & low-latency stability flags
try {
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  // Detect legacy Windows (Win7 = 6.1, Win8 = 6.2, Win8.1 = 6.3) for rock-solid rendering
  if (process.platform === 'win32') {
    const winVer = parseFloat(os.release() || '10.0');
    if (Number.isFinite(winVer) && winVer < 10) {
      app.commandLine.appendSwitch('disable-direct-composition');
      app.commandLine.appendSwitch('in-process-gpu');
    }
  }
} catch {
  // Ignore unsupported Chromium switches
}

const REMOTE_APP_URL = (
  process.env.AXIAR_REMOTE_URL ||
  'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app'
).replace(/\/+$/, '');

const FALLBACK_REMOTE_URLS = [
  REMOTE_APP_URL,
  'https://ais-dev-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app',
];

const CHROME_WIN_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const CHROME_SEC_CH_UA = '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"';
const CHROME_SEC_CH_UA_FULL =
  '"Chromium";v="134.0.6998.89", "Not:A-Brand";v="24.0.0.0", "Google Chrome";v="134.0.6998.89"';

app.userAgentFallback = CHROME_WIN_UA;

function attachCleanChromeHeaders(targetSession) {
  if (!targetSession || targetSession.__axiarChromeHeadersAttached) return;
  targetSession.__axiarChromeHeadersAttached = true;
  try {
    targetSession.setUserAgent(CHROME_WIN_UA);
    targetSession.webRequest.onBeforeSendHeaders(
      {
        urls: [
          '*://accounts.google.com/*',
          '*://*.google.com/*',
          '*://*.firebaseapp.com/*',
          '*://*.googleapis.com/*',
          '*://*.googleusercontent.com/*',
        ],
      },
      (details, callback) => {
        const headers = { ...details.requestHeaders };
        headers['User-Agent'] = CHROME_WIN_UA;
        headers['Sec-CH-UA'] = CHROME_SEC_CH_UA;
        headers['Sec-CH-UA-Full-Version-List'] = CHROME_SEC_CH_UA_FULL;
        headers['Sec-CH-UA-Platform'] = '"Windows"';
        headers['Sec-CH-UA-Mobile'] = '?0';
        delete headers['sec-ch-ua'];
        delete headers['sec-ch-ua-full-version-list'];
        delete headers['sec-ch-ua-platform'];
        delete headers['sec-ch-ua-mobile'];
        callback({ requestHeaders: headers });
      }
    );
  } catch {
    // Ignore header hook errors
  }
}

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.axiar.music');
}

// Register custom axiar:// deep-link protocol so Discord "Listen Along Live" & shared links launch straight in AXIAR PC
try {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('axiar', process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient('axiar');
  }
} catch {
  // Ignore protocol registration errors on restricted environments
}

let pendingDeepLinkUrl = null;
function extractDeepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  const hit = argv.find((arg) => typeof arg === 'string' && arg.toLowerCase().startsWith('axiar://'));
  return hit || null;
}
pendingDeepLinkUrl = extractDeepLinkFromArgv(process.argv);

function forwardDeepLinkToRenderer(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('axiar:deep-link', rawUrl);
    pendingDeepLinkUrl = null;
  } else {
    pendingDeepLinkUrl = rawUrl;
  }
}

let mainWindow = null;
let desktopAuthWindow = null;
let rpcBridgeHandle = null;
let localServerHandle = null;
let otaCheckInFlight = false;
let otaCheckInterval = null;

let lastPlaybackState = {
  isPlaying: false,
  title: '',
  artist: '',
  hasTrack: false,
  isLiked: false,
};

let otaState = {
  status: 'idle', // 'idle' | 'checking' | 'downloading' | 'ready' | 'up-to-date' | 'error'
  currentVersion: '7.0.0',
  currentBuildId: '',
  latestVersion: null,
  latestBuildId: null,
  progress: 0,
  message: 'Automatic cloud updates enabled',
  pendingDistDir: null,
};

function readBundledVersion() {
  try {
    const pkgPath = path.join(__dirname, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        return pkg.version.trim();
      }
    }
  } catch {
    // Fallback to default
  }
  return '7.0.0';
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath) {
  return sha256Buffer(fs.readFileSync(filePath));
}

function computeDistBuildId(distDir) {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) return '';
  try {
    const metaPath = path.join(distDir, '.axiar-ota-meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (typeof meta.buildId === 'string' && meta.buildId) return meta.buildId;
    }
    const entries = [];
    const walk = (dir, relBase) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.axiar-ota-meta.json') continue;
        const full = path.join(dir, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, rel);
        } else if (entry.isFile()) {
          // Match server.ts exclusion rule for unrelated screenshots
          const allowedAistudioAssets = new Set([
            'assets/aistudio/image_9e1e0d89.png',
            'assets/aistudio/ChatGPT_Image_Feb_23__2026__10_02_03_PM_97962b6b.png',
          ]);
          if (rel.startsWith('assets/aistudio/') && !allowedAistudioAssets.has(rel)) {
            continue;
          }
          entries.push(`${rel}:${sha256File(full)}`);
        }
      }
    };
    walk(distDir, '');
    entries.sort();
    return sha256Buffer(Buffer.from(entries.join('\n'), 'utf8')).slice(0, 16);
  } catch {
    return '';
  }
}

function getOtaPaths() {
  const userData = app.getPath('userData');
  return {
    otaDistDir: path.join(userData, 'ota-dist'),
    otaStagingDir: path.join(userData, 'ota-staging'),
    otaBackupDir: path.join(userData, 'ota-backup'),
  };
}

function resolveInitialDistDir() {
  const bundledDist = path.join(__dirname, 'dist');
  const { otaDistDir } = getOtaPaths();
  try {
    const otaIndex = path.join(otaDistDir, 'index.html');
    const otaMetaPath = path.join(otaDistDir, '.axiar-ota-meta.json');
    if (fs.existsSync(otaIndex) && fs.existsSync(otaMetaPath)) {
      const meta = JSON.parse(fs.readFileSync(otaMetaPath, 'utf8'));
      if (meta && typeof meta.buildId === 'string' && meta.buildId.length >= 8) {
        otaState.currentVersion = meta.version || readBundledVersion();
        otaState.currentBuildId = meta.buildId;
        return otaDistDir;
      }
    }
  } catch {
    // Fall back to bundled dist safely
  }
  otaState.currentVersion = readBundledVersion();
  otaState.currentBuildId = computeDistBuildId(bundledDist);
  return bundledDist;
}

function emitUpdateStatus(patch) {
  otaState = { ...otaState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('axiar:update-status', {
      status: otaState.status,
      currentVersion: otaState.currentVersion,
      currentBuildId: otaState.currentBuildId,
      latestVersion: otaState.latestVersion,
      latestBuildId: otaState.latestBuildId,
      progress: otaState.progress,
      message: otaState.message,
    });
  }
}

function isSafeRelativeOtaPath(relPath) {
  if (typeof relPath !== 'string' || !relPath || relPath.length > 260) return false;
  if (relPath.includes('\0') || relPath.startsWith('/') || relPath.startsWith('\\')) return false;
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
  if (normalized.startsWith('..') || normalized.includes('/../') || path.isAbsolute(normalized)) {
    return false;
  }
  return true;
}

async function checkForOtaUpdate(options = {}) {
  const manual = Boolean(options.manual);
  if (otaCheckInFlight) return otaState;
  otaCheckInFlight = true;

  try {
    emitUpdateStatus({
      status: 'checking',
      progress: 0,
      message: 'Checking AXIAR Cloud for updates...',
    });

    const manifestResp = await fetch(`${REMOTE_APP_URL}/api/app/ota-manifest`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });

    const ct = manifestResp.headers.get('content-type') || '';
    if (!manifestResp.ok || !ct.includes('application/json')) {
      emitUpdateStatus({
        status: manual ? 'up-to-date' : 'idle',
        message: manual
          ? `AXIAR v${otaState.currentVersion} is up to date.`
          : 'Automatic cloud updates enabled',
      });
      return otaState;
    }

    const manifest = await manifestResp.json();
    if (
      !manifest ||
      !manifest.ok ||
      typeof manifest.buildId !== 'string' ||
      !Array.isArray(manifest.files) ||
      manifest.files.length === 0
    ) {
      emitUpdateStatus({
        status: manual ? 'up-to-date' : 'idle',
        message: `AXIAR v${otaState.currentVersion} is up to date.`,
      });
      return otaState;
    }

    // Already running the exact same cloud build
    if (manifest.buildId === otaState.currentBuildId) {
      emitUpdateStatus({
        status: 'up-to-date',
        latestVersion: manifest.version || otaState.currentVersion,
        latestBuildId: manifest.buildId,
        progress: 100,
        message: `You are on the latest AXIAR v${otaState.currentVersion}.`,
      });
      return otaState;
    }

    // Already downloaded and waiting for user to click Apply
    if (otaState.status === 'ready' && otaState.latestBuildId === manifest.buildId) {
      emitUpdateStatus({
        status: 'ready',
        latestVersion: manifest.version || otaState.currentVersion,
        latestBuildId: manifest.buildId,
        progress: 100,
        message: `AXIAR v${manifest.version || otaState.currentVersion} update ready — restart to apply!`,
      });
      return otaState;
    }

    const { otaDistDir, otaStagingDir, otaBackupDir } = getOtaPaths();
    const activeDir = localServerHandle?.getDistDir?.() || path.join(__dirname, 'dist');

    // Prepare clean staging directory
    fs.rmSync(otaStagingDir, { recursive: true, force: true });
    fs.mkdirSync(otaStagingDir, { recursive: true });

    const files = manifest.files.filter(
      (f) => f && isSafeRelativeOtaPath(f.path) && typeof f.sha256 === 'string' && f.sha256.length === 64
    );
    if (!files.some((f) => f.path === 'index.html')) {
      throw new Error('Manifest missing index.html');
    }

    let completed = 0;
    for (const fileInfo of files) {
      const destPath = path.resolve(otaStagingDir, fileInfo.path);
      if (!destPath.startsWith(otaStagingDir + path.sep)) {
        throw new Error(`Unsafe OTA path: ${fileInfo.path}`);
      }
      fs.mkdirSync(path.dirname(destPath), { recursive: true });

      // Reuse already-present identical file by SHA-256 to keep updates super fast
      const existingCandidate = path.resolve(activeDir, fileInfo.path);
      let reused = false;
      if (
        existingCandidate.startsWith(activeDir + path.sep) &&
        fs.existsSync(existingCandidate) &&
        fs.statSync(existingCandidate).isFile()
      ) {
        try {
          if (sha256File(existingCandidate) === fileInfo.sha256) {
            fs.copyFileSync(existingCandidate, destPath);
            reused = true;
          }
        } catch {
          reused = false;
        }
      }

      if (!reused) {
        const fileResp = await fetch(
          `${REMOTE_APP_URL}/api/app/ota-file?path=${encodeURIComponent(fileInfo.path)}`,
          { signal: AbortSignal.timeout(15000) }
        );
        if (!fileResp.ok) {
          throw new Error(`Failed to fetch ${fileInfo.path} (${fileResp.status})`);
        }
        const buf = Buffer.from(await fileResp.arrayBuffer());
        const actualHash = sha256Buffer(buf);
        if (actualHash !== fileInfo.sha256) {
          throw new Error(`Integrity mismatch on ${fileInfo.path}`);
        }
        fs.writeFileSync(destPath, buf);
      }

      completed += 1;
      const pct = Math.min(99, Math.round((completed / files.length) * 100));
      emitUpdateStatus({
        status: 'downloading',
        latestVersion: manifest.version || otaState.currentVersion,
        latestBuildId: manifest.buildId,
        progress: pct,
        message: `Downloading AXIAR update (${pct}%)...`,
      });
    }

    // Write verified metadata marker inside staging dir
    fs.writeFileSync(
      path.join(otaStagingDir, '.axiar-ota-meta.json'),
      JSON.stringify(
        {
          version: manifest.version || otaState.currentVersion,
          buildId: manifest.buildId,
          updatedAtMs: Date.now(),
        },
        null,
        2
      ),
      'utf8'
    );

    // Atomic swap: move old ota-dist aside, promote staging -> ota-dist
    fs.rmSync(otaBackupDir, { recursive: true, force: true });
    if (fs.existsSync(otaDistDir)) {
      fs.renameSync(otaDistDir, otaBackupDir);
    }
    fs.renameSync(otaStagingDir, otaDistDir);
    fs.rmSync(otaBackupDir, { recursive: true, force: true });

    emitUpdateStatus({
      status: 'ready',
      latestVersion: manifest.version || otaState.currentVersion,
      latestBuildId: manifest.buildId,
      progress: 100,
      pendingDistDir: otaDistDir,
      message: `New AXIAR v${manifest.version || otaState.currentVersion} update ready! Click Apply Update.`,
    });

    showNativeDesktopNotification({
      title: `AXIAR v${manifest.version || otaState.currentVersion} Update Ready`,
      body: 'A new AXIAR update has been downloaded. Click to open AXIAR and apply it instantly.',
      silent: false,
    });

    return otaState;
  } catch (err) {
    console.warn('[AXIAR OTA] Update check skipped/failed:', err?.message || err);
    emitUpdateStatus({
      status: manual ? 'error' : 'idle',
      message: manual
        ? 'Could not reach AXIAR Cloud right now. Check your internet connection.'
        : 'Automatic cloud updates enabled',
    });
    return otaState;
  } finally {
    otaCheckInFlight = false;
  }
}

function isExternalHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isAxiarOriginUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (localServerHandle && parsed.origin === localServerHandle.origin) return true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    const remoteOrigin = new URL(REMOTE_APP_URL).origin;
    return parsed.origin === remoteOrigin;
  } catch {
    return false;
  }
}

function isAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank' || rawUrl.startsWith('about:blank')) return true;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host === 'apis.google.com' ||
      host === 'accounts.spotify.com' ||
      host === 'discord.com'
    );
  } catch {
    return false;
  }
}

function resolveAppIcon() {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(__dirname, 'public', 'favicon.ico'),
          path.join(__dirname, 'dist', 'favicon.ico'),
          path.join(__dirname, 'axiar.ico'),
          path.join(__dirname, 'public', 'pwa-512x512.png'),
          path.join(__dirname, 'dist', 'pwa-512x512.png'),
          path.join(__dirname, 'public', 'assets', 'aistudio', 'image_9e1e0d89.png'),
          path.join(__dirname, 'dist', 'assets', 'aistudio', 'image_9e1e0d89.png'),
        ]
      : [
          path.join(__dirname, 'public', 'pwa-512x512.png'),
          path.join(__dirname, 'dist', 'pwa-512x512.png'),
          path.join(__dirname, 'public', 'favicon.ico'),
          path.join(__dirname, 'dist', 'favicon.ico'),
        ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function showNativeDesktopNotification(payload = {}) {
  try {
    if (!Notification || typeof Notification.isSupported !== 'function' || !Notification.isSupported()) {
      return false;
    }
    const title = String(payload.title || 'AXIAR').trim().slice(0, 120);
    const body = String(payload.body || '').trim().slice(0, 260);
    if (!title && !body) return false;
    const iconPath = resolveAppIcon();
    const iconImg = iconPath ? nativeImage.createFromPath(iconPath) : undefined;
    const notif = new Notification({
      title,
      body,
      silent: payload.silent !== false,
      icon: iconImg && !iconImg.isEmpty() ? iconImg : iconPath,
    });
    notif.on('click', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
    notif.show();
    return true;
  } catch {
    return false;
  }
}

// --- Pure-Node crisp 24x24 RGBA PNG encoder for Windows Taskbar Thumbnail Toolbar icons ---
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createTaskbarIcon(kind) {
  const size = 24;
  const rgba = Buffer.alloc(size * size * 4, 0);

  const blendPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
    const idx = (y * size + x) * 4;
    const srcA = Math.min(255, Math.max(0, Math.round(a))) / 255;
    const dstA = rgba[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    rgba[idx] = Math.round((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
    rgba[idx + 1] = Math.round((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
    rgba[idx + 2] = Math.round((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
    rgba[idx + 3] = Math.round(outA * 255);
  };

  const fillRect = (x0, y0, w, h, r = 255, g = 255, b = 255, a = 255) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        blendPixel(x, y, r, g, b, a);
      }
    }
  };

  const fillRightTriangle = (leftX, topY, height, width) => {
    const midY = topY + (height - 1) / 2;
    const halfH = height / 2;
    for (let y = topY; y < topY + height; y++) {
      const ratio = 1 - Math.abs(y - midY) / halfH;
      const span = Math.max(1, Math.round(ratio * width));
      for (let x = leftX; x < leftX + span; x++) {
        blendPixel(x, y, 255, 255, 255, 255);
      }
    }
  };

  const fillLeftTriangle = (rightX, topY, height, width) => {
    const midY = topY + (height - 1) / 2;
    const halfH = height / 2;
    for (let y = topY; y < topY + height; y++) {
      const ratio = 1 - Math.abs(y - midY) / halfH;
      const span = Math.max(1, Math.round(ratio * width));
      for (let x = rightX - span + 1; x <= rightX; x++) {
        blendPixel(x, y, 255, 255, 255, 255);
      }
    }
  };

  const drawSegment = (x1, y1, x2, y2, thickness, r, g, b) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy || 1;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
        const cx = x1 + t * dx;
        const cy = y1 + t * dy;
        const dist = Math.hypot(px - cx, py - cy);
        if (dist <= thickness + 0.6) {
          const cov = Math.max(0, Math.min(1, thickness + 0.6 - dist));
          blendPixel(x, y, r, g, b, Math.round(cov * 255));
        }
      }
    }
  };

  if (kind === 'like') {
    // Spotify-style hollow circle with '+' inside
    const cx = 12;
    const cy = 12;
    const radius = 8.4;
    const ringHalf = 1.0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const edge = Math.abs(dist - radius);
        if (edge <= ringHalf + 0.65) {
          const cov = Math.max(0, Math.min(1, ringHalf + 0.65 - edge));
          blendPixel(x, y, 255, 255, 255, Math.round(cov * 255));
        }
      }
    }
    fillRect(11, 7, 2, 10, 255, 255, 255, 255);
    fillRect(7, 11, 10, 2, 255, 255, 255, 255);
  } else if (kind === 'liked') {
    // Filled Spotify-green circle with crisp dark checkmark inside
    const cx = 12;
    const cy = 12;
    const radius = 9.2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (dist <= radius + 0.6) {
          const cov = Math.max(0, Math.min(1, radius + 0.6 - dist));
          blendPixel(x, y, 29, 185, 84, Math.round(cov * 255));
        }
      }
    }
    drawSegment(7.5, 12.2, 10.6, 15.3, 1.15, 12, 18, 14);
    drawSegment(10.6, 15.3, 16.8, 8.8, 1.15, 12, 18, 14);
  } else if (kind === 'play') {
    fillRightTriangle(7, 4, 16, 12);
  } else if (kind === 'pause') {
    fillRect(6, 4, 4, 16);
    fillRect(14, 4, 4, 16);
  } else if (kind === 'next') {
    fillRightTriangle(5, 5, 14, 10);
    fillRect(16, 5, 3, 14);
  } else if (kind === 'prev') {
    fillRect(5, 5, 3, 14);
    fillLeftTriangle(18, 5, 14, 10);
  }

  return nativeImage.createFromBuffer(encodeRgbaPng(size, size, rgba));
}

let taskbarIcons = null;
function getTaskbarIcons() {
  if (!taskbarIcons) {
    taskbarIcons = {
      like: createTaskbarIcon('like'),
      liked: createTaskbarIcon('liked'),
      prev: createTaskbarIcon('prev'),
      play: createTaskbarIcon('play'),
      pause: createTaskbarIcon('pause'),
      next: createTaskbarIcon('next'),
    };
  }
  return taskbarIcons;
}

function sendMediaCommand(command) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('axiar:media-command', command);
}

function updateWindowsTaskbarControls() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  // Update window title so taskbar hover preview displays the active song cleanly (Spotify-style)
  if (lastPlaybackState.title) {
    const label = lastPlaybackState.artist
      ? `${lastPlaybackState.title} — ${lastPlaybackState.artist}`
      : lastPlaybackState.title;
    mainWindow.setTitle(label);
  } else {
    mainWindow.setTitle('AXIAR');
  }

  // Windows Taskbar Preview Hover Media Buttons (Spotify-style 4-button row: Save/Like, Previous, Play/Pause, Next)
  if (process.platform === 'win32' && typeof mainWindow.setThumbarButtons === 'function') {
    try {
      const icons = getTaskbarIcons();
      const buttons = [
        {
          tooltip: lastPlaybackState.isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs',
          icon: lastPlaybackState.isLiked ? icons.liked : icons.like,
          click: () => sendMediaCommand('toggle-like'),
        },
        {
          tooltip: 'Previous Track',
          icon: icons.prev,
          click: () => sendMediaCommand('prev'),
        },
        {
          tooltip: lastPlaybackState.isPlaying ? 'Pause' : 'Play',
          icon: lastPlaybackState.isPlaying ? icons.pause : icons.play,
          click: () => sendMediaCommand('toggle-play'),
        },
        {
          tooltip: 'Next Track',
          icon: icons.next,
          click: () => sendMediaCommand('next'),
        },
      ];
      mainWindow.setThumbarButtons(buttons);
    } catch {
      // Ignore transient Win32 taskbar registration errors before HWND is ready
    }
  }
}

function scheduleWindowsTaskbarSync() {
  updateWindowsTaskbarControls();
  if (process.platform === 'win32') {
    setTimeout(updateWindowsTaskbarControls, 300);
    setTimeout(updateWindowsTaskbarControls, 1200);
  }
}

async function startBuiltInDiscordRpcBridge() {
  const bridgePath = path.join(__dirname, 'axiar-discord-rpc.mjs');
  if (!fs.existsSync(bridgePath)) {
    console.warn('[AXIAR Electron] axiar-discord-rpc.mjs not found at:', bridgePath);
    return;
  }
  try {
    const bridgeMod = await import(pathToFileURL(bridgePath).href);
    if (typeof bridgeMod.startDiscordRpcBridge === 'function') {
      rpcBridgeHandle = bridgeMod.startDiscordRpcBridge({
        port: 64630,
        clientId: process.env.DISCORD_CLIENT_ID || '1577423830106767422',
      });
    }
  } catch (err) {
    console.error('[AXIAR Electron] Failed to start local Discord RPC bridge:', err?.message || err);
  }
}

let spotifyConnectWindow = null;
let spotifyAutoSyncInFlight = false;
let lastSpotifyAutoSyncedToken = '';
let spotifyTokenHookAttached = false;

function mapSpotifyApiTrack(rawTrack, albumFallback, idx) {
  if (!rawTrack || !rawTrack.name) return null;
  const artists = Array.isArray(rawTrack.artists)
    ? rawTrack.artists.map((a) => a && a.name).filter(Boolean).join(', ')
    : '';
  const imgs = rawTrack.album?.images || [];
  const coverUrl = (Array.isArray(imgs) && (imgs[0]?.url || imgs[1]?.url)) || '';
  const durMs = Number(rawTrack.duration_ms || 0);
  const trackId = rawTrack.id || `sp_${Date.now().toString(36)}_${idx}`;
  return {
    id: `sp_${trackId}`,
    title: String(rawTrack.name).trim().slice(0, 140),
    artist: (artists || 'Spotify Artist').slice(0, 120),
    album: String(rawTrack.album?.name || albumFallback || 'Spotify').trim().slice(0, 120),
    genre: 'Pop',
    durationSec: durMs > 0 ? Math.max(15, Math.round(durMs / 1000)) : 200,
    coverUrl,
    audioType: 'youtube',
    audioUrl: '',
    chunkCount: 0,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 0,
    uploaderUid: 'spotify_sync',
    uploaderName: 'Spotify Sync',
    isPublic: false,
    playCount: 0,
    createdAtMs: Date.now() - idx * 120,
    externalSource: 'spotify',
  };
}

function updateSpotifyOverlayMessage(statusText, btnLabel) {
  if (!spotifyConnectWindow || spotifyConnectWindow.isDestroyed()) return;
  const safeStatus = JSON.stringify(String(statusText || ''));
  const safeBtn = JSON.stringify(String(btnLabel || 'Sync All Now'));
  void spotifyConnectWindow.webContents
    .executeJavaScript(
      `(() => {
        const h = document.getElementById('axiar-sp-hint');
        const b = document.getElementById('axiar-sp-btn');
        if (h) h.textContent = ${safeStatus};
        if (b && ${safeBtn}) b.textContent = ${safeBtn};
      })();`
    )
    .catch(() => {});
}

async function spotifyApiJson(url, accessToken) {
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': CHROME_WIN_UA,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) return null;
  return resp.json().catch(() => null);
}

async function autoSyncFullSpotifyLibrary(accessToken, options = {}) {
  if (!accessToken || accessToken.length < 30) return false;
  if (spotifyAutoSyncInFlight) return false;
  if (!options.force && accessToken === lastSpotifyAutoSyncedToken) return false;

  spotifyAutoSyncInFlight = true;
  try {
    // 1. Verify logged-in Spotify profile (reject anonymous/guest web-player tokens)
    const me = await spotifyApiJson('https://api.spotify.com/v1/me', accessToken);
    if (!me || !me.id) {
      return false;
    }

    lastSpotifyAutoSyncedToken = accessToken;
    const displayName = me.display_name || me.id || 'Spotify Listener';
    updateSpotifyOverlayMessage(`Connected as ${displayName}! Syncing Liked Songs & playlists...`, 'Syncing...');

    // 2. Fetch full Spotify account feed in parallel (Liked Songs up to 150, Top short+medium, Recently Played, Playlists, Saved Albums, Top & Followed Artists)
    const [
      likedPage1,
      likedPage2,
      likedPage3,
      topShortData,
      topMedData,
      recentData,
      playlistsData,
      savedAlbumsData,
      topArtistsData,
      followedArtistsData,
    ] = await Promise.all([
      spotifyApiJson('https://api.spotify.com/v1/me/tracks?limit=50&offset=0', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/tracks?limit=50&offset=50', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/tracks?limit=50&offset=100', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/top/tracks?limit=30&time_range=short_term', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/top/tracks?limit=30&time_range=medium_term', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/player/recently-played?limit=50', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/playlists?limit=25', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/albums?limit=30', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/top/artists?limit=20', accessToken),
      spotifyApiJson('https://api.spotify.com/v1/me/following?type=artist&limit=25', accessToken),
    ]);

    const likedItems = [
      ...(Array.isArray(likedPage1?.items) ? likedPage1.items : []),
      ...(Array.isArray(likedPage2?.items) ? likedPage2.items : []),
      ...(Array.isArray(likedPage3?.items) ? likedPage3.items : []),
    ];
    const likedTracks = likedItems
      .map((item, idx) => mapSpotifyApiTrack(item?.track, 'Liked Songs', idx))
      .filter(Boolean);

    const seenTopIds = new Set();
    const topTracks = [
      ...(Array.isArray(topShortData?.items) ? topShortData.items : []),
      ...(Array.isArray(topMedData?.items) ? topMedData.items : []),
    ]
      .map((track, idx) => mapSpotifyApiTrack(track, 'Spotify Top Tracks', idx))
      .filter((t) => {
        if (!t || seenTopIds.has(t.id)) return false;
        seenTopIds.add(t.id);
        return true;
      });

    const recentTracks = (Array.isArray(recentData?.items) ? recentData.items : [])
      .map((item, idx) => mapSpotifyApiTrack(item?.track, 'Recently Played', idx))
      .filter(Boolean);

    const rawPlaylists = (Array.isArray(playlistsData?.items) ? playlistsData.items : []).slice(0, 18);
    const playlists = [];
    for (let pIdx = 0; pIdx < rawPlaylists.length; pIdx++) {
      const pl = rawPlaylists[pIdx];
      if (!pl || !pl.id) continue;
      updateSpotifyOverlayMessage(
        `Syncing Spotify playlists (${pIdx + 1}/${rawPlaylists.length})...`,
        'Syncing...'
      );
      const plTracksResp = await spotifyApiJson(
        `https://api.spotify.com/v1/playlists/${encodeURIComponent(pl.id)}/tracks?limit=60`,
        accessToken
      );
      const plTracks = (Array.isArray(plTracksResp?.items) ? plTracksResp.items : [])
        .map((item, idx) => mapSpotifyApiTrack(item?.track, pl.name || 'Spotify Playlist', idx))
        .filter(Boolean);
      if (plTracks.length === 0) continue;
      playlists.push({
        id: `sppl_${pl.id}`,
        source: 'spotify',
        sourceUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`,
        title: String(pl.name || 'Spotify Playlist').trim().slice(0, 120),
        coverUrl: (Array.isArray(pl.images) && pl.images[0]?.url) || plTracks[0]?.coverUrl || '',
        tracks: plTracks,
        importedAtMs: Date.now() - pIdx * 500,
      });
    }

    const savedAlbums = (Array.isArray(savedAlbumsData?.items) ? savedAlbumsData.items : [])
      .map((entry, aIdx) => {
        const alb = entry?.album;
        if (!alb || !alb.id || !alb.name) return null;
        const albumCover = (Array.isArray(alb.images) && alb.images[0]?.url) || '';
        const albumArtist =
          (Array.isArray(alb.artists) ? alb.artists.map((a) => a?.name).filter(Boolean).join(', ') : '') ||
          'Spotify Artist';
        const albumTracks = (Array.isArray(alb.tracks?.items) ? alb.tracks.items : [])
          .map((tr, tIdx) =>
            mapSpotifyApiTrack(
              {
                ...tr,
                album: { name: alb.name, images: alb.images || [] },
              },
              alb.name,
              aIdx * 30 + tIdx
            )
          )
          .filter(Boolean);
        return {
          id: `sp_alb_${alb.id}`,
          title: String(alb.name).trim().slice(0, 120),
          artist: albumArtist.slice(0, 100),
          coverUrl: albumCover,
          releaseDate: typeof alb.release_date === 'string' ? alb.release_date : undefined,
          totalTracks: Math.max(albumTracks.length, Number(alb.total_tracks) || 0),
          sourceUrl: alb.external_urls?.spotify || `https://open.spotify.com/album/${alb.id}`,
          tracks: albumTracks,
        };
      })
      .filter(Boolean);

    const artistMap = new Map();
    const rawArtists = [
      ...(Array.isArray(topArtistsData?.items) ? topArtistsData.items : []),
      ...(Array.isArray(followedArtistsData?.artists?.items) ? followedArtistsData.artists.items : []),
    ];
    for (const art of rawArtists) {
      if (!art || !art.id || !art.name || artistMap.has(art.id)) continue;
      artistMap.set(art.id, {
        id: `sp_art_${art.id}`,
        name: String(art.name).trim().slice(0, 100),
        avatarUrl: (Array.isArray(art.images) && art.images[0]?.url) || '',
        genres: Array.isArray(art.genres) ? art.genres.slice(0, 4) : [],
        followers: typeof art.followers?.total === 'number' ? art.followers.total : undefined,
        sourceUrl: art.external_urls?.spotify || `https://open.spotify.com/artist/${art.id}`,
      });
    }
    const topArtists = Array.from(artistMap.values()).slice(0, 30);

    const totalUnique = new Set([
      ...likedTracks.map((t) => t.id),
      ...topTracks.map((t) => t.id),
      ...recentTracks.map((t) => t.id),
      ...playlists.flatMap((p) => p.tracks.map((t) => t.id)),
      ...savedAlbums.flatMap((a) => a.tracks.map((t) => t.id)),
    ]).size;

    // If Spotify Web API returned 0 tracks (e.g. token restricted to GraphQL), do NOT overwrite synced data
    // and let the DOM/page sync fallback handle visible playlists & Liked Songs!
    if (totalUnique === 0 && playlists.length === 0 && savedAlbums.length === 0) {
      updateSpotifyOverlayMessage(
        `Signed in as ${displayName} — open any playlist or Liked Songs & click Sync Now!`,
        'Sync Page'
      );
      return false;
    }

    const summary = {
      profile: {
        id: String(me.id),
        displayName,
        email: me.email || undefined,
        avatarUrl: (Array.isArray(me.images) && me.images[0]?.url) || null,
        product: me.product || undefined,
      },
      likedTracks,
      topTracks,
      recentTracks,
      playlists,
      savedAlbums,
      topArtists,
      syncedAtMs: Date.now(),
    };

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('axiar:spotify-full-sync', summary);
    }

    updateSpotifyOverlayMessage(
      `Synced ${totalUnique} songs, ${savedAlbums.length} albums & ${playlists.length} playlists for ${displayName}!`,
      'Synced!'
    );

    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
      updateSpotifyOverlayMessage(
        `Connected as ${displayName} (${totalUnique} songs synced)`,
        'Re-Sync All'
      );
    }, 1200);

    return true;
  } catch {
    return false;
  } finally {
    spotifyAutoSyncInFlight = false;
  }
}

let lastCapturedSpotifyBearerToken = '';

function openNativeSpotifyConnectWindow() {
  if (spotifyConnectWindow && !spotifyConnectWindow.isDestroyed()) {
    spotifyConnectWindow.show();
    spotifyConnectWindow.focus();
    return;
  }

  const spotifySession = session.fromPartition('persist:axiar-spotify');
  attachCleanChromeHeaders(spotifySession);

  // Capture live Spotify Web Player Bearer token in memory upon login for automatic full-library sync
  if (!spotifyTokenHookAttached) {
    spotifyTokenHookAttached = true;
    try {
      spotifySession.webRequest.onBeforeSendHeaders(
        { urls: ['*://api.spotify.com/*', '*://api-partner.spotify.com/*'] },
        (details, callback) => {
          const authHeader =
            details.requestHeaders.Authorization || details.requestHeaders.authorization || '';
          if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
            const token = authHeader.slice(7).trim();
            if (token.length >= 40) {
              lastCapturedSpotifyBearerToken = token;
              if (token !== lastSpotifyAutoSyncedToken && !spotifyAutoSyncInFlight) {
                void autoSyncFullSpotifyLibrary(token);
              }
            }
          }
          callback({ requestHeaders: details.requestHeaders });
        }
      );
    } catch {
      // Ignore header hook errors
    }
  }

  spotifyConnectWindow = new BrowserWindow({
    width: 1140,
    height: 780,
    title: 'AXIAR — Login & Auto-Sync Spotify',
    backgroundColor: '#121212',
    autoHideMenuBar: true,
    icon: resolveAppIcon(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      partition: 'persist:axiar-spotify',
    },
  });

  spotifyConnectWindow.setMenuBarVisibility(false);
  spotifyConnectWindow.webContents.setUserAgent(CHROME_WIN_UA);

  // Allow Spotify OAuth popups (Google, Apple, Facebook, Spotify Accounts) with clean Chrome UA
  spotifyConnectWindow.webContents.setWindowOpenHandler(() => {
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 540,
        height: 720,
        autoHideMenuBar: true,
        webPreferences: {
          partition: 'persist:axiar-spotify',
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
    };
  });

  spotifyConnectWindow.webContents.on('did-create-window', (childWin) => {
    try {
      childWin.setMenuBarVisibility(false);
      childWin.webContents.setUserAgent(CHROME_WIN_UA);
    } catch {
      // Ignore child window setup errors
    }
  });

  const probeWebPlayerToken = async (force = false) => {
    if (!spotifyConnectWindow || spotifyConnectWindow.isDestroyed()) return false;
    // First try the live intercepted Bearer token from Spotify Web Player API traffic (works even when /get_access_token requires TOTP!)
    if (lastCapturedSpotifyBearerToken && lastCapturedSpotifyBearerToken.length >= 40) {
      const ok = await autoSyncFullSpotifyLibrary(lastCapturedSpotifyBearerToken, { force });
      if (ok) return true;
    }
    const currentUrl = spotifyConnectWindow.webContents.getURL() || '';
    if (!currentUrl.startsWith('https://open.spotify.com')) return false;
    try {
      const tokenResult = await spotifyConnectWindow.webContents.executeJavaScript(`
        (async () => {
          try {
            const r = await fetch('/get_access_token?reason=transport&productType=web_player', { credentials: 'include' });
            if (!r.ok) return null;
            const d = await r.json();
            if (d && !d.isAnonymous && d.accessToken) return d.accessToken;
          } catch {}
          return null;
        })();
      `);
      if (typeof tokenResult === 'string' && tokenResult.length >= 40) {
        lastCapturedSpotifyBearerToken = tokenResult;
        return await autoSyncFullSpotifyLibrary(tokenResult, { force });
      }
    } catch {
      // Ignore cross-origin / navigation races
    }
    return false;
  };

  const injectSyncOverlay = () => {
    if (!spotifyConnectWindow || spotifyConnectWindow.isDestroyed()) return;
    const script = `
      (() => {
        if (document.getElementById('axiar-spotify-sync-bar')) return;
        const bar = document.createElement('div');
        bar.id = 'axiar-spotify-sync-bar';
        bar.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:2147483647;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(12,16,22,0.96);border:1px solid rgba(29,185,84,0.7);box-shadow:0 12px 40px rgba(0,0,0,0.65);color:#fff;font-family:system-ui,-apple-system,sans-serif;font-size:12px;backdrop-filter:blur(12px);';
        bar.innerHTML = '<span style="font-weight:700;color:#1DB954;white-space:nowrap;">AXIAR Auto-Sync</span><span id="axiar-sp-hint" style="color:#d1d5db;max-width:290px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Log in to Spotify — playlists, albums &amp; Liked Songs sync automatically!</span><button id="axiar-sp-liked" style="cursor:pointer;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:7px 11px;background:rgba(255,255,255,0.08);color:#fff;font-weight:600;font-size:11px;white-space:nowrap;">Liked Songs</button><button id="axiar-sp-btn" style="cursor:pointer;border:none;border-radius:10px;padding:8px 14px;background:#1DB954;color:#000;font-weight:700;font-size:12px;white-space:nowrap;">Sync Now</button>';
        document.body.appendChild(bar);
        const btn = document.getElementById('axiar-sp-btn');
        const likedBtn = document.getElementById('axiar-sp-liked');
        const hint = document.getElementById('axiar-sp-hint');
        if (likedBtn) {
          likedBtn.addEventListener('click', () => {
            location.href = 'https://open.spotify.com/collection/tracks';
          });
        }
        btn.addEventListener('click', () => {
          btn.textContent = 'Syncing...';
          const url = location.href;
          const heading = document.querySelector('h1')?.textContent?.trim() || document.title.replace(/\\s*[-|]\\s*Spotify.*$/i, '').trim() || 'Spotify Feed';
          const coverImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || document.querySelector('main img')?.getAttribute('src') || '';
          const rows = Array.from(document.querySelectorAll('[data-testid="tracklist-row"], [role="row"]'));
          const tracks = [];
          const seen = new Set();
          rows.forEach((row, idx) => {
            const trackLink = row.querySelector('a[href*="/track/"]');
            const titleEl = trackLink?.querySelector('div') || trackLink || row.querySelector('[dir="auto"]');
            const title = (titleEl?.textContent || '').trim();
            const artistLinks = Array.from(row.querySelectorAll('a[href*="/artist/"]')).map(a => (a.textContent || '').trim()).filter(Boolean);
            const artist = artistLinks.join(', ') || 'Spotify Artist';
            const img = row.querySelector('img')?.getAttribute('src') || coverImg;
            const durText = Array.from(row.querySelectorAll('div, span')).map(d => (d.textContent || '').trim()).find(t => /^\\d{1,2}:\\d{2}$/.test(t)) || '3:20';
            const [m, s] = durText.split(':').map(Number);
            const durationSec = (Number.isFinite(m) && Number.isFinite(s)) ? Math.max(15, m * 60 + s) : 200;
            const key = (title + '::' + artist).toLowerCase();
            if (title && title.length < 160 && !seen.has(key)) {
              seen.add(key);
              tracks.push({
                id: 'sp_cap_' + Date.now().toString(36) + '_' + idx,
                title,
                artist,
                album: heading,
                genre: 'Pop',
                durationSec,
                coverUrl: img || coverImg,
                audioType: 'youtube',
                audioUrl: '',
                chunkCount: 0,
                mimeType: 'audio/mpeg',
                fileSizeBytes: 0,
                uploaderUid: 'spotify_sync',
                uploaderName: 'Spotify Sync',
                isPublic: false,
                playCount: 0,
                createdAtMs: Date.now() - idx * 250,
                externalSource: 'spotify',
              });
            }
          });
          console.log('__AXIAR_SPOTIFY_SYNC__:' + JSON.stringify({ forceFullSync: true, url, title: heading, coverUrl: coverImg, tracks, capturedAt: Date.now() }));
          hint.textContent = tracks.length > 0 ? ('Syncing ' + tracks.length + ' visible tracks + full library...') : 'Syncing your full Spotify account...';
        });
      })();
    `;
    void spotifyConnectWindow.webContents.executeJavaScript(script).catch(() => {});
  };

  spotifyConnectWindow.webContents.on('did-finish-load', () => {
    injectSyncOverlay();
    setTimeout(() => {
      void probeWebPlayerToken(false);
    }, 900);
  });
  spotifyConnectWindow.webContents.on('did-navigate-in-page', () => {
    setTimeout(injectSyncOverlay, 500);
    setTimeout(() => {
      void probeWebPlayerToken(false);
    }, 900);
  });

  spotifyConnectWindow.webContents.on('console-message', (_event, _level, message) => {
    if (typeof message !== 'string' || !message.startsWith('__AXIAR_SPOTIFY_SYNC__:')) return;
    try {
      const payload = JSON.parse(message.slice('__AXIAR_SPOTIFY_SYNC__:'.length));
      void (async () => {
        if (payload.forceFullSync) {
          const syncedViaApi = await probeWebPlayerToken(true);
          if (syncedViaApi) return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('axiar:spotify-captured', payload);
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
        updateSpotifyOverlayMessage(
          payload.tracks?.length > 0
            ? `Synced ${payload.tracks.length} songs to AXIAR!`
            : 'Sent page to AXIAR!',
          'Sync Now'
        );
      })();
    } catch {
      // Ignore malformed capture
    }
  });

  spotifyConnectWindow.on('closed', () => {
    spotifyConnectWindow = null;
  });

  void spotifyConnectWindow.loadURL('https://open.spotify.com/');
}

function registerHardwareMediaKeys() {
  try {
    globalShortcut.register('MediaPlayPause', () => sendMediaCommand('toggle-play'));
    globalShortcut.register('MediaNextTrack', () => sendMediaCommand('next'));
    globalShortcut.register('MediaPreviousTrack', () => sendMediaCommand('prev'));
  } catch {
    // Ignore if another media app owns hardware media shortcuts
  }
}

function createMainWindow() {
  const isLegacyWin = process.platform === 'win32' && parseFloat(os.release() || '10.0') < 10;
  const titleBarOptions =
    process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' }
      : isLegacyWin
      ? { autoHideMenuBar: true }
      : {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            color: '#00000000',
            symbolColor: '#f4f5f7',
            height: 36,
          },
        };

  const resolvedIconPath = resolveAppIcon();
  const resolvedIcon = resolvedIconPath ? nativeImage.createFromPath(resolvedIconPath) : undefined;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'AXIAR',
    backgroundColor: '#070b14',
    autoHideMenuBar: true,
    icon: resolvedIcon && !resolvedIcon.isEmpty() ? resolvedIcon : resolvedIconPath,
    show: false,
    ...titleBarOptions,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  if (resolvedIcon && !resolvedIcon.isEmpty() && typeof mainWindow.setIcon === 'function') {
    try {
      mainWindow.setIcon(resolvedIcon);
    } catch {
      // Ignore icon assignment errors
    }
  }

  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setUserAgent(CHROME_WIN_UA);

  // Allow Firebase/Google sign-in popups inside Electron with clean Chrome UA; open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (isAxiarOriginUrl(url)) {
      return { action: 'allow' };
    }
    if (isExternalHttpUrl(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('did-create-window', (childWin) => {
    try {
      childWin.setMenuBarVisibility(false);
      childWin.webContents.setUserAgent(CHROME_WIN_UA);
    } catch {
      // Ignore child window setup errors
    }
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAxiarOriginUrl(url) || isAuthPopupUrl(url)) return;
    if (isExternalHttpUrl(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    scheduleWindowsTaskbarSync();
  });

  mainWindow.on('show', () => scheduleWindowsTaskbarSync());
  mainWindow.on('restore', () => scheduleWindowsTaskbarSync());
  mainWindow.on('focus', () => updateWindowsTaskbarControls());
  mainWindow.webContents.on('did-finish-load', () => {
    scheduleWindowsTaskbarSync();
    emitUpdateStatus({});
    if (pendingDeepLinkUrl) {
      setTimeout(() => {
        if (pendingDeepLinkUrl) {
          forwardDeepLinkToRenderer(pendingDeepLinkUrl);
        }
      }, 600);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const activeDistDir = localServerHandle?.getDistDir?.() || path.join(__dirname, 'dist');
  const indexPath = path.join(activeDistDir, 'index.html');
  if (!process.env.AXIAR_REMOTE_URL && localServerHandle && fs.existsSync(indexPath)) {
    void mainWindow.loadURL(`${localServerHandle.origin}/?autostart=1`);
  } else if (!process.env.AXIAR_REMOTE_URL && fs.existsSync(indexPath)) {
    void mainWindow.loadFile(indexPath);
  } else {
    void mainWindow.loadURL(`${REMOTE_APP_URL}/?autostart=1`);
  }
}

ipcMain.on('axiar:playback-state', (_event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  lastPlaybackState = {
    isPlaying: typeof payload.isPlaying === 'boolean' ? payload.isPlaying : lastPlaybackState.isPlaying,
    title: typeof payload.title === 'string' ? payload.title : lastPlaybackState.title,
    artist: typeof payload.artist === 'string' ? payload.artist : lastPlaybackState.artist,
    hasTrack: typeof payload.hasTrack === 'boolean' ? payload.hasTrack : lastPlaybackState.hasTrack,
    isLiked: typeof payload.isLiked === 'boolean' ? payload.isLiked : lastPlaybackState.isLiked,
  };
  updateWindowsTaskbarControls();
});

ipcMain.on('axiar:theme-change', (_event, theme) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const isLight = theme === 'modern-light';
  if (typeof mainWindow.setBackgroundColor === 'function') {
    if (isLight) {
      mainWindow.setBackgroundColor('#f4f6f9');
    } else if (theme === 'clear-glass') {
      mainWindow.setBackgroundColor('#071220');
    } else if (theme === 'amoled-dark' || theme === 'nothing-ui') {
      mainWindow.setBackgroundColor('#000000');
    } else {
      mainWindow.setBackgroundColor('#070b14');
    }
  }
  if (process.platform !== 'darwin' && typeof mainWindow.setTitleBarOverlay === 'function') {
    try {
      mainWindow.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: isLight ? '#0f172a' : '#f4f5f7',
        height: 36,
      });
    } catch {
      // Ignore on unsupported OS builds
    }
  }
});

ipcMain.handle('axiar:open-external', async (_event, rawUrl) => {
  if (!isExternalHttpUrl(rawUrl)) return false;
  await shell.openExternal(rawUrl);
  return true;
});

ipcMain.handle('axiar:notify', async (_event, payload) => {
  return showNativeDesktopNotification(payload);
});

ipcMain.handle('axiar:get-app-version', () => ({
  version: otaState.currentVersion,
  buildId: otaState.currentBuildId,
  platform: process.platform,
  osRelease: os.release(),
}));

function openInAppDesktopAuthWindow(loginUrl) {
  if (desktopAuthWindow && !desktopAuthWindow.isDestroyed()) {
    desktopAuthWindow.show();
    desktopAuthWindow.focus();
    void desktopAuthWindow.loadURL(loginUrl);
    return;
  }
  desktopAuthWindow = new BrowserWindow({
    width: 520,
    height: 700,
    title: 'Sign in to AXIAR with Google',
    backgroundColor: '#06090f',
    autoHideMenuBar: true,
    icon: resolveAppIcon(),
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  desktopAuthWindow.setMenuBarVisibility(false);
  desktopAuthWindow.webContents.setUserAgent(CHROME_WIN_UA);
  desktopAuthWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url) || isAxiarOriginUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 500,
          height: 660,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (isExternalHttpUrl(url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
  desktopAuthWindow.webContents.on('did-create-window', (childWin) => {
    try {
      childWin.setMenuBarVisibility(false);
      childWin.webContents.setUserAgent(CHROME_WIN_UA);
    } catch {
      // Ignore child window errors
    }
  });
  desktopAuthWindow.on('closed', () => {
    desktopAuthWindow = null;
  });
  void desktopAuthWindow.loadURL(loginUrl);
}

ipcMain.handle('axiar:desktop-auth-start', async () => {
  if (!localServerHandle || typeof localServerHandle.createDesktopAuthSession !== 'function') {
    return { ok: false, error: 'Local desktop authentication bridge is unavailable.' };
  }
  const sessionInfo = localServerHandle.createDesktopAuthSession();
  if (sessionInfo?.ok && sessionInfo.loginUrl && isExternalHttpUrl(sessionInfo.loginUrl)) {
    try {
      await shell.openExternal(sessionInfo.loginUrl);
    } catch {
      // Login modal still surfaces Re-open Browser, In-App Sign-In & Copy Sign-In Link fallbacks
    }
  }
  return sessionInfo;
});

ipcMain.handle('axiar:desktop-auth-start-inapp', async () => {
  if (!localServerHandle || typeof localServerHandle.createDesktopAuthSession !== 'function') {
    return { ok: false, error: 'Local desktop authentication bridge is unavailable.' };
  }
  const sessionInfo = localServerHandle.createDesktopAuthSession();
  if (sessionInfo?.ok && sessionInfo.loginUrl && isExternalHttpUrl(sessionInfo.loginUrl)) {
    openInAppDesktopAuthWindow(sessionInfo.loginUrl);
  }
  return sessionInfo;
});

ipcMain.handle('axiar:desktop-auth-poll', async (_event, state) => {
  if (!localServerHandle || typeof localServerHandle.pollDesktopAuthSession !== 'function') {
    return { status: 'expired' };
  }
  return localServerHandle.pollDesktopAuthSession(typeof state === 'string' ? state : '');
});

ipcMain.handle('axiar:open-spotify-connect', () => {
  openNativeSpotifyConnectWindow();
  return true;
});

ipcMain.handle('axiar:clear-spotify-session', async () => {
  lastSpotifyAutoSyncedToken = '';
  lastCapturedSpotifyBearerToken = '';
  try {
    if (spotifyConnectWindow && !spotifyConnectWindow.isDestroyed()) {
      spotifyConnectWindow.close();
    }
    const spotifySession = session.fromPartition('persist:axiar-spotify');
    await spotifySession.clearStorageData();
  } catch {
    // Ignore cleanup errors
  }
  return true;
});

ipcMain.handle('axiar:get-update-state', () => ({
  status: otaState.status,
  currentVersion: otaState.currentVersion,
  currentBuildId: otaState.currentBuildId,
  latestVersion: otaState.latestVersion,
  latestBuildId: otaState.latestBuildId,
  progress: otaState.progress,
  message: otaState.message,
}));

ipcMain.handle('axiar:check-updates', async () => {
  return await checkForOtaUpdate({ manual: true });
});

ipcMain.handle('axiar:apply-update', async () => {
  const { otaDistDir } = getOtaPaths();
  if (!fs.existsSync(path.join(otaDistDir, 'index.html'))) {
    return { ok: false, error: 'No staged update found.' };
  }
  if (localServerHandle?.setDistDir) {
    localServerHandle.setDistDir(otaDistDir);
  }
  otaState.currentVersion = otaState.latestVersion || otaState.currentVersion;
  otaState.currentBuildId = otaState.latestBuildId || computeDistBuildId(otaDistDir);
  emitUpdateStatus({
    status: 'up-to-date',
    progress: 100,
    pendingDistDir: null,
    message: `Updated to AXIAR v${otaState.currentVersion}!`,
  });
  if (mainWindow && !mainWindow.isDestroyed() && localServerHandle) {
    await mainWindow.loadURL(`${localServerHandle.origin}/?autostart=1&updated=1`);
  }
  return { ok: true, version: otaState.currentVersion };
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const deepLink = extractDeepLinkFromArgv(commandLine);
    if (deepLink) {
      forwardDeepLinkToRenderer(deepLink);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, rawUrl) => {
    event.preventDefault();
    if (rawUrl && rawUrl.toLowerCase().startsWith('axiar://')) {
      forwardDeepLinkToRenderer(rawUrl);
    }
  });

  app.whenReady().then(async () => {
    // Use standard Chrome Windows UA + Sec-CH-UA across default session so Google Sign-In & embeds never get rejected as Electron
    attachCleanChromeHeaders(session.defaultSession);

    // Fix YouTube IFrame Error 153 inside Electron localhost: supply clean HTTPS Referer on YouTube embed requests
    try {
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*', '*://*.googlevideo.com/*'] },
        (details, callback) => {
          const reqHeaders = { ...details.requestHeaders };
          const ref = reqHeaders.Referer || reqHeaders.referer || '';
          if (!ref || ref.startsWith('http://localhost') || ref.startsWith('http://127.0.0.1') || ref.startsWith('file://')) {
            reqHeaders.Referer = `${REMOTE_APP_URL}/`;
          }
          callback({ requestHeaders: reqHeaders });
        }
      );
    } catch {
      // Ignore header hook errors
    }

    await startBuiltInDiscordRpcBridge();
    const initialDistDir = resolveInitialDistDir();
    // Always run the loopback auth/music bridge (even when dist/ is absent, e.g. Auto-Installer mode)
    // so Google Sign-In browser handoff never 404s on any shared Windows PC.
    try {
      localServerHandle = await startLocalDesktopServer({
        distDir: initialDistDir,
        dataDir: path.join(app.getPath('userData'), 'axiar-data'),
        remoteAppUrl: REMOTE_APP_URL,
        fallbackRemoteUrls: FALLBACK_REMOTE_URLS,
        preferredPort: 64631,
        onDesktopAuthComplete: () => {
          try {
            if (desktopAuthWindow && !desktopAuthWindow.isDestroyed()) {
              desktopAuthWindow.close();
            }
          } catch {
            // Ignore close errors
          }
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        },
      });
    } catch (err) {
      console.error('[AXIAR Electron] Local desktop server error:', err?.message || err);
    }
    createMainWindow();
    registerHardwareMediaKeys();

    // Automatic Live Cloud OTA update check 4s after launch + every 30 minutes
    setTimeout(() => {
      void checkForOtaUpdate({ manual: false });
    }, 4000);
    otaCheckInterval = setInterval(() => {
      void checkForOtaUpdate({ manual: false });
    }, 30 * 60 * 1000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('will-quit', () => {
    if (otaCheckInterval) {
      clearInterval(otaCheckInterval);
      otaCheckInterval = null;
    }
    try {
      globalShortcut.unregisterAll();
    } catch {
      // Ignore shortcut unregister errors
    }
  });

  app.on('before-quit', () => {
    try {
      desktopAuthWindow?.close?.();
    } catch {
      // Ignore
    }
    try {
      spotifyConnectWindow?.close?.();
    } catch {
      // Ignore
    }
    try {
      rpcBridgeHandle?.close?.();
    } catch {
      // Ignore shutdown errors
    }
    try {
      localServerHandle?.close?.();
    } catch {
      // Ignore shutdown errors
    }
    rpcBridgeHandle = null;
    localServerHandle = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
