@echo off
title PPT Exam Studio - Admin Control Dashboard
cd /d "%~dp0"

echo ==================================================
echo   Admin Control Studio - Standalone Launcher
echo ==================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Node.js is not installed on this PC.
  echo     Please download and install the LTS version from: https://nodejs.org/
  start https://nodejs.org/
  pause
  exit /b 1
)

set "NEED_INSTALL=0"
if not exist "node_modules\vite\package.json" set "NEED_INSTALL=1"
if not exist "node_modules\tsx\dist\cli.mjs" set "NEED_INSTALL=1"
if not exist "node_modules\express\package.json" set "NEED_INSTALL=1"

if "%NEED_INSTALL%"=="1" (
  echo [*] Installing required packages... Please wait...
  set "NODE_ENV="
  call npm install --include=dev --no-audit --no-fund
  if errorlevel 1 (
    call npm install --include=dev --no-audit --no-fund --legacy-peer-deps
  )
)

echo [*] Starting Admin Control Studio at http://localhost:3000/admin ...
echo     Keep this window open while managing subscribers and question banks.
echo.

start "" /b cmd /c "timeout /t 4 /nobreak >nul && start http://localhost:3000/admin"
if exist "node_modules\tsx\dist\cli.mjs" (
  node "node_modules\tsx\dist\cli.mjs" server.ts
) else if exist "node_modules\.bin\tsx.cmd" (
  call npm run dev
) else (
  call npx --yes tsx server.ts
)

if errorlevel 1 (
  echo.
  echo [!] Server stopped with an error.
  pause
)
