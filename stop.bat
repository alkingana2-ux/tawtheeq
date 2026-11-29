@echo off
chcp 65001 >nul
title Auto Pay Stopper
cd /d "%~dp0"

echo [*] Stopping server...
taskkill /FI "WINDOWTITLE eq AutoPay Server*" /T /F >nul 2>nul

powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>nul

echo [OK] Server stopped.
ping -n 3 127.0.0.1 >nul
