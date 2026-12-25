@echo off
rem Opens Cerberus as one window. Double-click this file.
rem This console closes by itself as soon as the window is open.
setlocal
cd /d "%~dp0"
title Cerberus

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Cerberus needs Node.js, and it is not installed on this PC.
  echo   Get the LTS version from https://nodejs.org and install it,
  echo   then run this file again.
  echo.
  pause
  exit /b 1
)

node scripts\app.mjs %*
if errorlevel 1 pause
