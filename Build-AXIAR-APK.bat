@echo off
setlocal EnableExtensions
title AXIAR 1-Click Android & Android Auto APK Builder

echo.
echo  ===============================================================
echo   AXIAR 1-Click Android + Android Auto APK Builder
echo   (Auto-downloads JDK 17, Gradle ^& Android SDK 35 automatically)
echo  ===============================================================
echo.

cd /d "%~dp0" || exit /b 1

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is required. Download from https://nodejs.org/
  pause
  exit /b 1
)

node scripts\build-android-apk.mjs
if errorlevel 1 (
  echo.
  echo [ERROR] APK build failed. See error details above.
  pause
  exit /b 1
)

echo.
echo  APK ready in dist-apk\AXIAR-Android.apk !
echo  Send it to your Android phone and install it.
echo  For Android Auto: Settings ^> Android Auto ^> tap Version 10x ^>
echo  Developer settings ^> enable "Unknown sources".
echo.
pause
