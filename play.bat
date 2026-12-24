@echo off
setlocal
cd /d "%~dp0"
title Luzhanqi - Local Game Launcher

rem Usage: double-click this file, or run: play.bat --no-open
set "OPEN_FLAG=--open"
if /i "%~1"=="--no-open" set "OPEN_FLAG="

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [ERROR] Node.js was not found.
  echo Install Node.js 22 or newer from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo [ERROR] npm was not found. Reinstall Node.js with npm included.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
  echo.
  echo Dependencies are not installed yet. Running npm install...
  echo.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Check your network connection and try again.
    echo.
    pause
    exit /b 1
  )
)

echo.
echo Starting the Luzhanqi game server...
echo Vite will print the local URL and open it in your default browser.
echo Closing the game page will stop the server and close this window automatically.
echo Press Ctrl+C to stop the server manually.
echo.

set "LUZHANQI_AUTOCLOSE=1"
call npm run dev -- %OPEN_FLAG%
if errorlevel 1 (
  echo.
  echo [ERROR] The game server exited unexpectedly. See the messages above.
  echo.
  pause
)

endlocal
