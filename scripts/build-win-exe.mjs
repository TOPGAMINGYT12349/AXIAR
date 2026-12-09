#!/usr/bin/env node
/**
 * Self-healing Windows .exe builder for AXIAR.
 * Prevents "zip: not a valid zip file" (ERR_ELECTRON_BUILDER_CANNOT_EXECUTE) by:
 * 1. Validating cached Electron / electron-builder .zip archives (magic header + EOCD) and deleting corrupt ones.
 * 2. Reusing the already-installed local `node_modules/electron/dist` via `-c.electronDist` so app-builder.exe
 *    never has to re-download or unzip Electron from GitHub.
 * 3. Automatically wiping corrupt caches and retrying once if electron-builder hits any archive error.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const isPortable = process.argv.includes('--portable');
const isWin7Legacy = process.argv.includes('--win7');
const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function getCacheDirs() {
  const dirs = [];
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    dirs.push(path.join(localAppData, 'electron', 'Cache'));
    dirs.push(path.join(localAppData, 'electron-builder', 'Cache'));
  }
  const home = os.homedir();
  if (home) {
    dirs.push(path.join(home, '.cache', 'electron'));
    dirs.push(path.join(home, '.cache', 'electron-builder'));
  }
  return dirs;
}

function isValidZipFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(4);
      fs.readSync(fd, header, 0, 4, 0);
      // Local file header signature: PK\x03\x04
      if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 0x03 || header[3] !== 0x04) {
        return false;
      }
      // Verify End-Of-Central-Directory (EOCD: PK\x05\x06) exists in the trailing 66 KB
      const tailLen = Math.min(stat.size, 66 * 1024);
      const tail = Buffer.alloc(tailLen);
      fs.readSync(fd, tail, 0, tailLen, stat.size - tailLen);
      const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
      return tail.lastIndexOf(eocdSig) !== -1;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function removeDirSafe(target) {
  try {
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    }
  } catch {
    // Ignore locked files; electron-builder will report if still locked
  }
}

function scrubCorruptArchives(dir, depth = 0) {
  if (depth > 3 || !fs.existsSync(dir)) return 0;
  let removed = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Keep valid winCodeSign/rcedit tool cache intact unless corrupt; only clean clearly broken archives
      removed += scrubCorruptArchives(full, depth + 1);
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.zip') && !isValidZipFile(full)) {
        console.log(`[AXIAR Build] Removing corrupted zip cache: ${full}`);
        try {
          fs.unlinkSync(full);
          removed++;
        } catch {
          // Ignore
        }
      } else if ((lower.endsWith('.7z') || lower.endsWith('.tmp')) && fs.statSync(full).size < 1024) {
        console.log(`[AXIAR Build] Removing truncated archive cache: ${full}`);
        try {
          fs.unlinkSync(full);
          removed++;
        } catch {
          // Ignore
        }
      }
    }
  }
  return removed;
}

function wipeAllElectronCaches() {
  for (const dir of getCacheDirs()) {
    if (fs.existsSync(dir)) {
      console.log(`[AXIAR Build] Clearing cache folder for clean retry: ${dir}`);
      removeDirSafe(dir);
    }
  }
}

function runCommand(cmd, args, extraEnv = {}) {
  const result = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
      WIN_CSC_LINK: '',
      ...extraEnv,
    },
  });
  return result.status ?? 1;
}

function getLocalElectronDistConfig() {
  const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
  const electronPkgPath = path.join(rootDir, 'node_modules', 'electron', 'package.json');
  const electronExe = path.join(electronDistDir, isWin ? 'electron.exe' : 'electron');

  if (fs.existsSync(electronExe) && fs.existsSync(electronPkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(electronPkgPath, 'utf8'));
      if (pkg?.version) {
        return {
          electronDist: electronDistDir,
          electronVersion: String(pkg.version),
        };
      }
    } catch {
      // Fall back to default electron-builder download
    }
  }
  return null;
}

function main() {
  // 0. Verify AXIAR multi-size Windows icon exists so AXIAR.exe never falls back to default Electron atom logo
  const iconPath = path.join(rootDir, 'public', 'favicon.ico');
  if (!fs.existsSync(iconPath) || fs.statSync(iconPath).size < 1024) {
    console.error('[AXIAR Build] Missing valid public/favicon.ico! Aborting build so AXIAR.exe has its real gold logo.');
    process.exit(1);
  }

  // 1. Clean stale output and corrupt cached zips before starting
  removeDirSafe(path.join(rootDir, 'dist-exe'));
  for (const dir of getCacheDirs()) {
    scrubCorruptArchives(dir);
  }

  // 2. Build Vite frontend bundle
  console.log('[AXIAR Build] Building production web bundle (vite build --base=./)...');
  const viteExit = runCommand(npxCmd, ['vite', 'build', '--base=./']);
  if (viteExit !== 0) {
    process.exit(viteExit);
  }

  // 3. Build Windows executable via electron-builder
  const localElectron = isWin7Legacy ? null : getLocalElectronDistConfig();
  const builderArgs = ['electron-builder', '--win'];
  if (isPortable) {
    builderArgs.push('portable');
  }
  if (isWin7Legacy) {
    // Electron 22.3.27 is the official LTS release with full Windows 7 / 8 / 8.1 / 10 / 11 compatibility
    console.log(
      '[AXIAR Build] Building Windows 7–11 Universal Legacy Installer (Electron 22.3.27 LTS)...'
    );
    builderArgs.push(
      '-c.electronVersion=22.3.27',
      '-c.nsis.artifactName=AXIAR Setup (Win7-Win11).exe'
    );
  } else if (localElectron) {
    console.log(
      `[AXIAR Build] Using local Electron ${localElectron.electronVersion} (${localElectron.electronDist}) — skipping zip extraction.`
    );
    builderArgs.push(
      `-c.electronDist=${localElectron.electronDist}`,
      `-c.electronVersion=${localElectron.electronVersion}`
    );
  }

  let builderExit = runCommand(npxCmd, builderArgs);
  if (builderExit === 0) {
    console.log('[AXIAR Build] Done! AXIAR.exe packaged with embedded gold AXIAR icon & OTA Auto-Updater.');
    process.exit(0);
  }

  // 4. Automatic clean-cache retry if first attempt hit a corrupted cache archive
  console.log('\n[AXIAR Build] First packaging attempt failed. Clearing Electron/NSIS caches and retrying cleanly...');
  removeDirSafe(path.join(rootDir, 'dist-exe'));
  wipeAllElectronCaches();

  const retryArgs = ['electron-builder', '--win'];
  if (isPortable) {
    retryArgs.push('portable');
  }
  if (isWin7Legacy) {
    retryArgs.push(
      '-c.electronVersion=22.3.27',
      '-c.nsis.artifactName=AXIAR Setup (Win7-Win11).exe'
    );
  } else if (localElectron) {
    retryArgs.push(
      `-c.electronDist=${localElectron.electronDist}`,
      `-c.electronVersion=${localElectron.electronVersion}`
    );
  }

  builderExit = runCommand(npxCmd, retryArgs);
  process.exit(builderExit);
}

main();
