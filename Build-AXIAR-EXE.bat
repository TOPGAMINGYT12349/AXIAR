@echo off
title AXIAR Windows Installer Builder
setlocal
cd /d "%~dp0"

echo ==================================================
echo   AXIAR - Building Standalone Windows Setup.exe
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [0/2] Node.js not found. Automatically downloading and installing Node.js LTS...
  where winget >nul 2>nul
  if not errorlevel 1 (
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
  )
  set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
)

where node >nul 2>nul
if errorlevel 1 (
  echo Downloading official Node.js LTS installer...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-x64.msi' -OutFile \"$env:TEMP\axiar-node-lts.msi\""
  if exist "%TEMP%\axiar-node-lts.msi" (
    msiexec /i "%TEMP%\axiar-node-lts.msi" /qn /norestart
    del /f /q "%TEMP%\axiar-node-lts.msi" >nul 2>nul
    set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%PATH%"
  )
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Could not install Node.js automatically. Please run this file as Administrator or install Node.js LTS from https://nodejs.org.
  echo.
  pause
  exit /b 1
)

echo [1/3] Installing app dependencies (npm install --legacy-peer-deps)...
call npm install --legacy-peer-deps
if errorlevel 1 (
  echo.
  echo [ERROR] npm install failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo.
echo [2/3] Installing Windows Electron packager on-demand...
if not exist "node_modules\electron\dist\electron.exe" (
  if exist "%LOCALAPPDATA%\electron\Cache" (
    rmdir /s /q "%LOCALAPPDATA%\electron\Cache" >nul 2>nul
  )
  call npm install --no-save --legacy-peer-deps electron@^35.0.0 electron-builder@^25.1.8
  if errorlevel 1 (
    echo.
    echo [ERROR] Failed to install Electron packager. Check your internet connection and try again.
    pause
    exit /b 1
  )
) else if not exist "node_modules\electron-builder\package.json" (
  call npm install --no-save --legacy-peer-deps electron-builder@^25.1.8
  if errorlevel 1 (
    echo.
    echo [ERROR] Failed to install electron-builder. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo.
echo [3/3] Building AXIAR Windows installer (npm run build:exe)...
if exist "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" (
  rmdir /s /q "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" >nul 2>nul
)
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
set "WIN_CSC_LINK="
call npm run build:exe
if errorlevel 1 (
  echo.
  echo [ERROR] build:exe failed. See error details above.
  pause
  exit /b 1
)

echo.
echo ==================================================
echo   SUCCESS! Shareable Windows installer ready:
echo   %cd%\dist-exe\AXIAR Setup.exe
echo   Send this .exe to anyone on Windows 10/11!
echo   Google Sign-In, Spotify Sync & auto-updates
echo   work out of the box on every shared PC.
echo ==================================================
echo.
if exist "dist-exe" start "" explorer "dist-exe"
pause
