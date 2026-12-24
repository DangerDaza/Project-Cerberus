@echo off
rem Runs the long memory test with the AI you set up in Settings. Double-click this file.
rem It plays a scripted story of 89 turns and scores what the world remembered.
setlocal
cd /d "%~dp0"
title Cerberus memory test

if not exist node_modules (
  echo.
  echo   Run start.bat once first, so Cerberus can fetch what it needs.
  echo.
  pause
  exit /b 1
)

call npm run --silent memory-test -- %*
pause
