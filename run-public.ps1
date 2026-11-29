# ==========================================================
#  تشغيل منصة توثيق + لينك النت في خطوة واحدة
#  الاستخدام:  دبل كليك على run-public.bat
# ==========================================================
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$cloudflared = Join-Path $root 'tools\cloudflared.exe'
$logFile     = Join-Path $env:TEMP 'tawtheeq-tunnel.log'
$linkFile    = Join-Path $root 'public-link.txt'

# اللينك الثابت (Cloudflare Worker بيوصّل للّينك المتغير بتاع النفق)
# الإعدادات الحساسة (التوكن) في ملف cloudflare.env اللي مش بيتنشر على GitHub
$publicUrl   = 'https://tawtheeq.alkingana2.workers.dev'
$cfAccount   = '6e770001103bbc1c20a8c5025bb5d587'
$cfKvNs      = 'ed5c6e7ad84b41eca7fce37c6f0a3a96'
$cfToken     = ''

$cfEnv = Join-Path $root 'cloudflare.env'
if (Test-Path $cfEnv) {
  foreach ($line in (Get-Content $cfEnv)) {
    if ($line -match '^\s*([A-Za-z_]+)\s*=\s*(.+?)\s*$') {
      switch ($matches[1].ToUpper()) {
        'CF_TOKEN'   { $cfToken   = $matches[2] }
        'CF_ACCOUNT' { $cfAccount = $matches[2] }
        'CF_KV_NS'   { $cfKvNs    = $matches[2] }
        'PUBLIC_URL' { $publicUrl = $matches[2] }
      }
    }
  }
}

function Write-Step($msg) { Write-Host $msg -ForegroundColor Cyan }

Write-Host ""
Write-Host "  ============================================" -ForegroundColor DarkCyan
Write-Host "        منصة توثيق — تشغيل سريع" -ForegroundColor White
Write-Host "  ============================================" -ForegroundColor DarkCyan
Write-Host ""

# ---------- 1) السيرفر ----------
$serverUp = $false
try {
  $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 4
  if ($r.StatusCode -eq 200) { $serverUp = $true }
} catch { }

if ($serverUp) {
  Write-Step "[1/3] السيرفر شغال بالفعل ✅"
} else {
  Write-Step "[1/3] بشغّل السيرفر..."
  if (-not (Test-Path (Join-Path $root 'node_modules'))) {
    Write-Step "      تثبيت الحزم لأول مرة..."
    & npm install | Out-Null
  }
  Start-Process -FilePath 'node' -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 3
      if ($r.StatusCode -eq 200) { $serverUp = $true; break }
    } catch { }
  }
  if ($serverUp) { Write-Step "      السيرفر اشتغل ✅" }
  else { Write-Host "      فشل تشغيل السيرفر. جرّب start.bat وشوف الخطأ." -ForegroundColor Red; pause; exit 1 }
}

# ---------- 2) النفق ----------
if (-not (Test-Path $cloudflared)) {
  Write-Step "[2/3] بنزّل cloudflared أول مرة..."
  New-Item -ItemType Directory -Path (Join-Path $root 'tools') -Force | Out-Null
  Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cloudflared -UseBasicParsing
}

$running = Get-Process cloudflared -ErrorAction SilentlyContinue
if ($running) {
  Write-Step "[2/3] النفق شغال بالفعل — هقفله وأفتح واحد جديد عشان أطلع اللينك"
  $running | Stop-Process -Force
  Start-Sleep -Seconds 2
}

if (Test-Path $logFile) { Remove-Item $logFile -Force }
Write-Step "[2/3] بفتح لينك النت..."
Start-Process -FilePath $cloudflared `
  -ArgumentList 'tunnel', '--url', 'http://localhost:3000', '--no-autoupdate', '--logfile', $logFile `
  -WorkingDirectory $root -WindowStyle Hidden

$url = $null
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 750
  if (Test-Path $logFile) {
    $m = Select-String -Path $logFile -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
    if ($m) {
      if ($m.Line -match '(https://[a-z0-9-]+\.trycloudflare\.com)') { $url = $matches[1]; break }
    }
  }
}

if (-not $url) {
  Write-Host "[2/3] مقدرتش أطلع اللينك. جرّب public-link.bat وشوف الرسائل." -ForegroundColor Red
  pause; exit 1
}

# ---------- 2.5) استنى لحد ما اللينك يشتغل فعلاً ----------
Write-Step "      بستنى اللينك يشتغل..."
$ready = $false
for ($i = 0; $i -lt 45; $i++) {
  try {
    $t = Invoke-WebRequest -Uri "$url/api/health" -UseBasicParsing -TimeoutSec 5
    if ($t.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
  Start-Sleep -Milliseconds 1500
}

# ---------- 2.6) تحديث اللينك الثابت ----------
$kvOk = $false
if ($cfToken) {
  Write-Step "      بحدّث اللينك الثابت..."
  for ($i = 0; $i -lt 4; $i++) {
    try {
      $hdr = @{ Authorization = "Bearer $cfToken" }
      $kvUri = "https://api.cloudflare.com/client/v4/accounts/$cfAccount/storage/kv/namespaces/$cfKvNs/values/url"
      Invoke-RestMethod -Uri $kvUri -Headers $hdr -Method Put -Body $url -ContentType 'text/plain' -TimeoutSec 20 | Out-Null
      $kvOk = $true; break
    } catch { Start-Sleep -Seconds 2 }
  }
} else {
  Write-Step "      مفيش توكن Cloudflare (cloudflare.env) — هستخدم لينك النفق المؤقت"
  $publicUrl = $url
}

Set-Content -Path $linkFile -Value $publicUrl -Encoding UTF8
Set-Clipboard -Value $publicUrl
if ($ready -and $kvOk) { Write-Step "[3/3] اللينك الثابت جاهز وشغال ✅" }
else { Write-Host "[3/3] اللينك اتكوّن بس لسه بياخد وقته — استنى دقيقة وجرّب تاني." -ForegroundColor Yellow }

Write-Host ""
Write-Host "  ============================================" -ForegroundColor Green
Write-Host "   الموقع:        $publicUrl" -ForegroundColor White
Write-Host "   لوحة التحكم:   $publicUrl/admin" -ForegroundColor White
Write-Host "   (اللينك اتنسخ — الصقه في واتساب على طول)" -ForegroundColor DarkGray
Write-Host "  ============================================" -ForegroundColor Green
Write-Host ""
Write-Host "  اللينك ده ثابت ومش بيتغير. بيفضل شغال طول ما الجهاز صاحي." -ForegroundColor Yellow
Write-Host "  لو عملت Restart للكمبيوتر، شغّل الملف ده تاني." -ForegroundColor Yellow
Write-Host ""

Start-Process $publicUrl
Write-Host "  (سيبت الشاشة دي مفتوحة؟ مش لازم — اقفلها عادي)" -ForegroundColor DarkGray
Start-Sleep -Seconds 6
