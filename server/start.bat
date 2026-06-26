@echo off
title LabFlow Server
cd /d "%~dp0"
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js not found. Install from https://nodejs.org
  pause
  exit /b 1
)
node --version
echo Starting server...
echo Open browser: http://localhost:3001
echo.
node server.js
pause
