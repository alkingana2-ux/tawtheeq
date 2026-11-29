@echo off
chcp 65001 >nul
title Auto Pay - Start and Get Public Link
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-public.ps1"
if errorlevel 1 (
  echo.
  echo [!] Something went wrong. Press any key to close.
  pause >nul
)
