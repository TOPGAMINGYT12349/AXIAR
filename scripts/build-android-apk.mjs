#!/usr/bin/env node
/**
 * AXIAR 1-Click Zero-Setup Android & Android Auto APK Builder
 * Automatically bootstraps portable OpenJDK 17, Gradle 8.11.1, and Android SDK 35
 * into a local cache folder (no Android Studio installation required!) and compiles
 * dist-apk/AXIAR-Android.apk.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ANDROID_APP_DIR = path.join(ROOT_DIR, 'android-app');
const DIST_APK_DIR = path.join(ROOT_DIR, 'dist-apk');

const IS_WIN = process.platform === 'win32';
const TOOLCHAIN_DIR = IS_WIN
  ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'AXIAR-Android-Toolchain')
  : path.join(os.homedir(), '.axiar-android-toolchain');

const JDK_DIR = path.join(TOOLCHAIN_DIR, 'jdk17');
const GRADLE_DIR = path.join(TOOLCHAIN_DIR, 'gradle-8.11.1');
const SDK_DIR = path.join(TOOLCHAIN_DIR, 'android-sdk');
const TMP_DIR = path.join(TOOLCHAIN_DIR, 'tmp');

const URLS = {
  jdkWin:
    'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse',
  jdkLinux:
    'https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse',
  gradle: 'https://services.gradle.org/distributions/gradle-8.11.1-bin.zip',
  cmdlineWin:
    'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip',
  cmdlineLinux:
    'https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip',
};

function log(msg) {
  console.log(`[AXIAR-APK] ${msg}`);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function downloadFile(url, destPath, label) {
  log(`Downloading ${label}...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download ${label} (HTTP ${res.status})`);
  }
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(destPath, Buffer.from(arrayBuf));
  const mb = (arrayBuf.byteLength / (1024 * 1024)).toFixed(1);
  log(`Downloaded ${label} (${mb} MB).`);
}

function extractArchive(archivePath, destDir) {
  ensureDir(destDir);
  if (IS_WIN) {
    // Use Windows built-in tar.exe (fast & handles .zip cleanly) with PowerShell fallback
    const tarAttempt = spawnSync('tar.exe', ['-xf', archivePath, '-C', destDir], {
      stdio: 'inherit',
    });
    if (tarAttempt.status === 0) return;
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: 'inherit' }
    );
  } else if (archivePath.endsWith('.tar.gz') || archivePath.endsWith('.tgz')) {
    execFileSync('tar', ['-xzf', archivePath, '-C', destDir], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-q', '-o', archivePath, '-d', destDir], { stdio: 'inherit' });
  }
}

function findExecutableInTree(rootDir, fileName, maxDepth = 4) {
  if (!fs.existsSync(rootDir) || maxDepth < 0) return null;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === fileName.toLowerCase()) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = findExecutableInTree(full, fileName, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

function findExistingJava17Home() {
  const envHome = process.env.JAVA_HOME;
  const javaBinName = IS_WIN ? 'java.exe' : 'java';
  if (envHome && fs.existsSync(path.join(envHome, 'bin', javaBinName))) {
    const out = spawnSync(path.join(envHome, 'bin', javaBinName), ['-version'], {
      encoding: 'utf8',
    });
    const combined = `${out.stdout || ''}${out.stderr || ''}`;
    if (/\b(17|18|19|20|21)\./.test(combined)) return envHome;
  }

  const cachedJava = findExecutableInTree(JDK_DIR, javaBinName, 3);
  if (cachedJava) {
    return path.resolve(path.dirname(cachedJava), '..');
  }
  return null;
}

async function ensureJdk17() {
  const existing = findExistingJava17Home();
  if (existing) {
    log(`Using Java JDK at: ${existing}`);
    return existing;
  }

  ensureDir(TMP_DIR);
  const archive = path.join(TMP_DIR, IS_WIN ? 'jdk17.zip' : 'jdk17.tar.gz');
  await downloadFile(IS_WIN ? URLS.jdkWin : URLS.jdkLinux, archive, 'Portable OpenJDK 17');
  log('Extracting OpenJDK 17...');
  extractArchive(archive, JDK_DIR);
  fs.rmSync(archive, { force: true });

  const javaBin = findExecutableInTree(JDK_DIR, IS_WIN ? 'java.exe' : 'java', 3);
  if (!javaBin) {
    throw new Error('OpenJDK 17 extracted, but java executable was not found.');
  }
  return path.resolve(path.dirname(javaBin), '..');
}

async function ensureGradle() {
  const gradleBinName = IS_WIN ? 'gradle.bat' : 'gradle';
  const cached = findExecutableInTree(GRADLE_DIR, gradleBinName, 3);
  if (cached) {
    log(`Using Gradle at: ${cached}`);
    return cached;
  }

  ensureDir(TMP_DIR);
  const archive = path.join(TMP_DIR, 'gradle-8.11.1-bin.zip');
  await downloadFile(URLS.gradle, archive, 'Portable Gradle 8.11.1');
  log('Extracting Gradle 8.11.1...');
  extractArchive(archive, GRADLE_DIR);
  fs.rmSync(archive, { force: true });

  const bin = findExecutableInTree(GRADLE_DIR, gradleBinName, 3);
  if (!bin) {
    throw new Error('Gradle extracted, but gradle executable was not found.');
  }
  if (!IS_WIN) fs.chmodSync(bin, 0o755);
  return bin;
}

function findExistingAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    IS_WIN ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : null,
    path.join(os.homedir(), 'Android', 'Sdk'),
    SDK_DIR,
  ].filter(Boolean);

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'platforms', 'android-35', 'android.jar')) &&
      fs.existsSync(path.join(dir, 'build-tools', '35.0.0'))
    ) {
      return dir;
    }
  }
  return null;
}

async function ensureAndroidSdk(javaHome) {
  const existing = findExistingAndroidSdk();
  if (existing) {
    log(`Using Android SDK 35 at: ${existing}`);
    return existing;
  }

  ensureDir(SDK_DIR);
  ensureDir(TMP_DIR);

  const cmdlineRoot = path.join(SDK_DIR, 'cmdline-tools', 'latest');
  const sdkManagerName = IS_WIN ? 'sdkmanager.bat' : 'sdkmanager';
  let sdkManager = path.join(cmdlineRoot, 'bin', sdkManagerName);

  if (!fs.existsSync(sdkManager)) {
    const archive = path.join(TMP_DIR, 'cmdline-tools.zip');
    await downloadFile(
      IS_WIN ? URLS.cmdlineWin : URLS.cmdlineLinux,
      archive,
      'Android Command-Line Tools'
    );
    const stageDir = path.join(TMP_DIR, 'cmdline-stage');
    fs.rmSync(stageDir, { recursive: true, force: true });
    extractArchive(archive, stageDir);
    fs.rmSync(archive, { force: true });

    const extractedInner = path.join(stageDir, 'cmdline-tools');
    ensureDir(path.dirname(cmdlineRoot));
    fs.rmSync(cmdlineRoot, { recursive: true, force: true });
    fs.renameSync(extractedInner, cmdlineRoot);
    fs.rmSync(stageDir, { recursive: true, force: true });
  }

  if (!IS_WIN) fs.chmodSync(sdkManager, 0o755);

  const env = {
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: SDK_DIR,
    ANDROID_SDK_ROOT: SDK_DIR,
    PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`,
  };

  log('Accepting Android SDK licenses...');
  const yesInput = 'y\n'.repeat(30);
  spawnSync(sdkManager, [`--sdk_root=${SDK_DIR}`, '--licenses'], {
    env,
    input: yesInput,
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: IS_WIN,
  });

  log('Installing Android SDK 35 (platforms;android-35 & build-tools;35.0.0)...');
  const install = spawnSync(
    sdkManager,
    [`--sdk_root=${SDK_DIR}`, 'platform-tools', 'platforms;android-35', 'build-tools;35.0.0'],
    {
      env,
      input: yesInput,
      stdio: ['pipe', 'inherit', 'inherit'],
      shell: IS_WIN,
    }
  );
  if (install.status !== 0) {
    throw new Error('Failed to install Android SDK 35 components.');
  }
  return SDK_DIR;
}

async function main() {
  if (!fs.existsSync(ANDROID_APP_DIR)) {
    throw new Error(`android-app folder not found at ${ANDROID_APP_DIR}`);
  }

  console.log('\n===============================================================');
  console.log(' AXIAR Automatic Android + Android Auto APK Builder');
  console.log('===============================================================\n');

  const javaHome = await ensureJdk17();
  const gradleBin = await ensureGradle();
  const sdkRoot = await ensureAndroidSdk(javaHome);

  // Write local.properties so Gradle & Android Studio both see the exact SDK path
  const escapedSdk = sdkRoot.replace(/\\/g, '\\\\');
  fs.writeFileSync(path.join(ANDROID_APP_DIR, 'local.properties'), `sdk.dir=${escapedSdk}\n`);

  const env = {
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
    PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`,
  };

  log('Compiling AXIAR-Android.apk with Android Auto MediaBrowserService...');
  const buildRes = spawnSync(gradleBin, ['assembleDebug', '--no-daemon'], {
    cwd: ANDROID_APP_DIR,
    env,
    stdio: 'inherit',
    shell: IS_WIN,
  });

  if (buildRes.status !== 0) {
    throw new Error('Gradle APK compilation failed. Check logs above.');
  }

  const builtApk = path.join(
    ANDROID_APP_DIR,
    'app',
    'build',
    'outputs',
    'apk',
    'debug',
    'app-debug.apk'
  );
  if (!fs.existsSync(builtApk)) {
    throw new Error(`Build finished but APK not found at ${builtApk}`);
  }

  ensureDir(DIST_APK_DIR);
  const finalApk = path.join(DIST_APK_DIR, 'AXIAR-Android.apk');
  fs.copyFileSync(builtApk, finalApk);

  const mb = (fs.statSync(finalApk).size / (1024 * 1024)).toFixed(2);
  console.log('\n===============================================================');
  console.log(` SUCCESS! AXIAR-Android.apk (${mb} MB) is ready at:`);
  console.log(` ${finalApk}`);
  console.log('===============================================================\n');

  if (IS_WIN) {
    spawnSync('explorer.exe', [DIST_APK_DIR], { stdio: 'ignore' });
  }
}

main().catch((err) => {
  console.error(`\n[ERROR] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
