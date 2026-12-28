@echo off
setlocal
title Build Al Esnad Transportation - Windows EXE
echo ===================================================
echo   Al Esnad Transportation - Windows EXE Builder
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

echo [3/4] Installing Electron and Electron Builder...
call npm install --no-save --legacy-peer-deps electron electron-builder
if errorlevel 1 goto :error

echo [4/4] Building Windows Setup EXE and Portable EXE...
call "%cd%\node_modules\.bin\electron-builder.cmd" --config electron/electron-builder.json --win
if errorlevel 1 goto :error

echo.
echo ===================================================
echo   DONE! Your Windows installer files are in:
echo   %cd%\release
echo ===================================================
if exist "release" explorer "release"
pause
exit /b 0

:error
echo.
echo [ERROR] Build failed. Check the messages above (make sure Node.js LTS is installed and internet is connected).
echo Also copy/share the last error line above if you need help fixing it.
pause
exit /b 1
