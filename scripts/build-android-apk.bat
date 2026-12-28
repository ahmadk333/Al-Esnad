@echo off
setlocal
title Build Al Esnad Transportation - Android APK
echo ===================================================
echo   Al Esnad Transportation - Android APK Builder
echo ===================================================
echo.

cd /d "%~dp0\.."

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo Download and install Node.js LTS from: https://nodejs.org
  echo Then run this script again.
  pause
  exit /b 1
)

echo [1/4] Installing project dependencies...
call npm install
if errorlevel 1 (
  echo Retrying with --legacy-peer-deps...
  call npm install --legacy-peer-deps
  if errorlevel 1 goto :error
)

echo [2/4] Building latest app files (dist/)...
call npm run build
if errorlevel 1 goto :error

echo [3/4] Preparing Capacitor Android wrapper...
call npm install --no-save --legacy-peer-deps @capacitor/core @capacitor/cli @capacitor/android
if errorlevel 1 goto :error

if not exist "android" (
  call npx cap add android
  if errorlevel 1 goto :error
)

echo [4/4] Syncing app into Android project...
call npx cap sync android
if errorlevel 1 goto :error

echo.
echo ===================================================
echo   DONE! Opening Android Studio...
echo   In Android Studio click:
echo   Build ^> Build Bundle(s) / APK(s) ^> Build APK(s)
echo ===================================================
call npx cap open android
pause
exit /b 0

:error
echo.
echo [ERROR] Build failed. Make sure Node.js (LTS) and Android Studio are installed.
pause
exit /b 1
