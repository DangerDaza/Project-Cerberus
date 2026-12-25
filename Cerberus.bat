@echo off
rem Opens Cerberus as one window. Double-click this file.
rem This console closes by itself as soon as the window is open.
setlocal
cd /d "%~dp0"
title Cerberus

if not exist "%~dp0scripts\app.mjs" (
  echo.
  echo   The rest of Cerberus is not beside this file.
  echo   If you opened it from inside the ZIP, close this window, right-click
  echo   the ZIP, choose "Extract All", and open Cerberus.bat in the folder
  echo   that makes.
  echo.
  pause
  exit /b 1
)

rem A Node.js installed a moment ago may not be known everywhere yet.
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Cerberus needs Node.js, a free program, and it is not on this PC.
  echo   Go to https://nodejs.org/en/download and press "Windows Installer (.msi^)".
  echo   Open what it fetched and leave every choice as it is. Then close this
  echo   window and open Cerberus.bat again.
  echo.
  pause
  exit /b 1
)

node scripts\app.mjs %*
if errorlevel 1 pause
