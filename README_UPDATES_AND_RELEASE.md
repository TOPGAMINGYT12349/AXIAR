# AXIAR v7.0 — Windows `.exe` Release & Lifetime Automatic Update Guide

Complete owner handbook for building your **AXIAR Windows Installer (`.exe`)**, distributing it commercially, and pushing **Lifetime Automatic Over-The-Air (OTA) Updates** to every user who already installed your app — without forcing them to redownload the `.exe` every time.

---

## 1. How AXIAR Lifetime Updates Work (Big Picture)

Your AXIAR Windows desktop app is powered by a **two-layer hybrid architecture**:

1. **Native Windows Shell (`electron-main.cjs` + `AXIAR Setup.exe`)**
   - Installed once on your user's PC (supports **Windows 7, 8, 8.1, 10, and 11**).
   - Handles the seamless window frame, taskbar AXIAR logo, native Windows notifications, Discord Rich Presence IPC, keyboard media keys, and background **OTA Auto-Updater**.
2. **Live Cloud Web Bundle (`dist/` + `/api/app/ota-manifest`)**
   - Contains the entire AXIAR UI, themes (Liquid Glass, Thor, Batman, DC, Marvel, Wednesday, King SRK, Dune), audio engine, search, Discover Top 50 Vol 1/2 playlists, Lyrics, Sound Enhancer, and Customization Studio.
   - Hosted on your AXIAR cloud backend:
     `https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app`

### What happens automatically on every user's PC:
- Every time a user opens `AXIAR.exe` (and every 20 minutes while running), `electron-main.cjs` checks:
  `GET /api/app/ota-manifest`
- It compares the server's **SHA-256 hash** of every file in `dist/` against the user's local app files.
- If **even 1 file changed** (new theme, bug fix, UI upgrade, new feature), AXIAR **silently downloads only the changed files in the background** (fast delta update, usually < 1 MB) into:
  `%APPDATA%\AXIAR\ota-bundle\`
- Once downloaded, AXIAR shows:
  1. A **native Windows desktop notification**: *"AXIAR Cloud Update Ready!"*
  2. A **1-click "Update & Reload" banner** inside the app.
- The user clicks **Update & Reload** (or simply reopens AXIAR next time) and they are immediately on your newest version! **No new `.exe` download required.**

---

## 2. Step-by-Step: How to Build `AXIAR Setup.exe` on Your PC

Do this **once** (or whenever you want a fresh installer to sell/share).

### Prerequisites on your Windows PC
- Install **Node.js 20 LTS** from [nodejs.org](https://nodejs.org)
- Download/export this AXIAR project folder to your Windows PC (e.g. `C:\AXIAR\`)

### Build Commands (Run in PowerShell / Command Prompt inside the project folder)

```bash
# Step 1: Install all dependencies (first time only)
npm install

# Step 2A: Build Windows 10 & Windows 11 Installer (.exe)
npm run build:exe

# Step 2B (Optional): Build Portable Zero-Install (.exe)
npm run build:portable

# Step 2C (Optional): Build Universal Windows 7 / 8 / 8.1 / 10 / 11 Installer (.exe)
# Uses Electron 22 LTS for full Windows 7 compatibility
npm run build:exe:win7
```

### Where to find your ready-to-sell `.exe` files
Look inside the **`dist-exe/`** folder:
- **`AXIAR Setup.exe`** — Standard NSIS Windows Installer (creates Start Menu & Desktop shortcut with your AXIAR golden emblem icon).
- **`AXIAR Portable.exe`** (when running `npm run build:portable`) — Zero-install portable version (users just double-click and run).

> **Tip (Brand Icon):** Both builds embed `public/favicon.ico` and `public/pwa-512x512.png` directly into the executable, Desktop shortcut, Windows Taskbar, and Notifications (so the AXIAR logo always appears instead of the default Electron icon).

---

## 3. Step-by-Step: How to Push an Update to ALL Existing `.exe` Users (Lifetime OTA)

Suppose you already gave `AXIAR Setup 7.0.0.exe` to 500 users. Now you add a new theme, fix a bug, or upgrade a feature. Here is **all you have to do**:

### Step 1 — Make your changes & bump the version (optional but recommended)
- Edit the app here in AI Studio (or locally in your project).
- In `package.json`, bump `"version"` (for example `"7.0.0"` → `"7.0.1"` or `"7.1.0"`).

### Step 2 — Build & Deploy / Publish your AI Studio Cloud Server
- Run `npm run build` (AI Studio does this automatically when you click **Deploy / Share / Redeploy** on your Cloud Run app).
- Your server automatically rebuilds `dist/` and immediately serves the updated file list & SHA-256 hashes at:
  `https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app/api/app/ota-manifest`

### Step 3 — Done! Users receive it automatically
- Every installed `AXIAR.exe` detects the new hash on startup (or when clicking **Settings → Check for Updates**).
- It downloads the delta update automatically, pops a Windows desktop notification, and reloads into the new version!

### Simple Hinglish Summary (Yaad Rakhne Ke Liye)
1. **User ko ek baar `AXIAR Setup.exe` de do.**
2. **Jab bhi naya feature, theme, ya bug fix karna ho** → yahan AI Studio me changes karo aur app ko **Deploy / Update** kar do (aur chaho toh `package.json` me version `7.0.1` kar do).
3. **Bas! Itna hi!** Sabhi users ke PC par installed AXIAR `.exe` khud-ba-khud naya update download kar lega, Windows notification dikhayega, aur 1 click me app update ho jayega — user ko dobara `.exe` install nahi karna padega!

---

## 4. When Does OTA Work vs. When Do You Need a New `.exe`?

| What You Changed | Auto-Updates via OTA? | Need New `.exe`? |
|---|---|---|
| New Themes, Fonts, Logo FX, Customizer | **YES (100% Automatic)** | No |
| Bug fixes, Lyrics, Audio DSP, Search improvements | **YES (100% Automatic)** | No |
| New Discover Playlists, UI animations, Chat rules | **YES (100% Automatic)** | No |
| New Songs & Top 50 Vol 1 / Vol 2 charts | **YES (Auto-refreshes live daily)** | No |
| Changing `electron-main.cjs` or `preload.cjs` | No (native OS layer) | Yes (build new `.exe`) |
| Changing the Windows `.exe` file icon (`public/favicon.ico`) | No (Windows shell binary) | Yes (build new `.exe`) |

---

## 5. How New Songs & Top 50 Playlists Stay Updated Automatically

You do **not** need to update anything manually for new songs:
- **Global Live Catalog & Search** queries live worldwide music catalogs in real time — any brand-new Bollywood, Punjabi, Hollywood, K-Pop, or regional song released today is immediately searchable and playable.
- **Discover Top 50 Vol 1 (Spotify Global & Hindi)** and **Top 50 Vol 2 (YouTube Music & Spotify Viral)** automatically refresh from live charts every 12 hours on the server.
- **Host Drops (Your Own Uploads / Exclusive Playlists):** Sign in with your Host account (`pratyaksh.tyagi24@gmail.com`) → open **Host Studio** to publish exclusive songs or curated public playlists. Every connected user immediately gets a real-time Windows desktop notification and sees your drop live.

---

## 6. Commercial Release Checklist (Before Selling / Sharing Publicly)

1. **Firebase Auth Authorized Domains**:
   - Open Firebase Console → Authentication → Settings → Authorized domains.
   - Ensure your Cloud Run URL (`ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app`) and `localhost` are listed so Google Sign-In handoff works smoothly for every desktop user.
2. **Environment Variables (Cloud Server)**:
   - Keep `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` (for Spotify Sync & Import) and `DISCORD_CLIENT_ID` (for Discord Rich Presence + Listen Along) set in your deployment environment.
3. **Host Moderation Powers**:
   - Only your Host account (`pratyaksh.tyagi24@gmail.com`) can delete any user message in Live Chat and publish/delete Host Drops.
   - Automatic profanity shield (`#$##`) and 3-strike warnings run automatically for all users.
4. **Custom Domain (Optional for Selling)**:
   - If you connect a custom domain (e.g. `https://app.axiar.in`) later, update `REMOTE_APP_URL` in `electron-main.cjs` and `src/utils/apiBase.ts`, then build one fresh `.exe` so future OTA updates pull from your custom domain forever.
