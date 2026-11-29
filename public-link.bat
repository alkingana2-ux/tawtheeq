@echo off
chcp 65001 >nul
title Auto Pay Public Link
cd /d "%~dp0"

if not exist "tools\cloudflared.exe" (
  echo [*] Downloading cloudflared...
  if not exist "tools" mkdir tools
  powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile 'tools\cloudflared.exe' -UseBasicParsing"
)

echo.
echo  ============================================================
echo   السيرفر لازم يكون شغال الأول (start.bat)
echo   بعد شوية هيظهرلك لينك زي:
echo   https://xxxx-xxxx-xxxx.trycloudflare.com
echo   ده اللينك اللي تبعته لأي حد على النت
echo  ============================================================
echo.
echo  (سيب الشاشة دي مفتوحة طول ما اللينك شغال - اقفلها يوقف اللينك)
echo.

tools\cloudflared.exe tunnel --url http://localhost:3000 --no-autoupdate
pause
