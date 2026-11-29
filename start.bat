@echo off
chcp 65001 >nul
title Auto Pay Launcher
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [!] Node.js is not installed.
  echo     Download it from: https://nodejs.org  ^(LTS version^)
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [*] Installing packages for the first time...
  call npm install
)

echo [*] Starting server...
start "AutoPay Server" /min cmd /c "node server.js"
ping -n 4 127.0.0.1 >nul

start "" http://localhost:3000
echo.
echo  [OK] Site:    http://localhost:3000
echo       Admin:   http://localhost:3000/admin
echo.
echo  To stop the server: run stop.bat
echo  ^(Or close the "AutoPay Server" window^)
echo.
ping -n 7 127.0.0.1 >nul
exit
