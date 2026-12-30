@echo off
chcp 65001 >nul
title Fun-Time — Birlesik Parti Platformu
cd /d "%~dp0"

echo.
echo ====================================================
echo   FUN-TIME PARTI PLATFORMU BASLATILIYOR...
echo   6 Oyun: Hirsiz Var, Sicak Patates, Buzzer,
echo           Tabubu, Tombalak, Bilgi Guctur
echo ====================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi! Lutfen Node.js 20+ kurun: https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\.package-lock.json" (
  echo [1/3] Bagimliliklar yukleniyor ^(ilk seferde biraz surebilir^)...
  call npm.cmd install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    pause
    exit /b 1
  )
)

set NEED_BUILD=0
if "%1"=="--rebuild" set NEED_BUILD=1
if not exist "apps\web\dist\index.html" set NEED_BUILD=1
if not exist "apps\server\dist\index.cjs" set NEED_BUILD=1

if "%NEED_BUILD%"=="1" (
  echo [2/3] Arayuz ve sunucu derleniyor...
  call npm.cmd run build
  if errorlevel 1 (
    echo [HATA] Derleme basarisiz oldu!
    pause
    exit /b 1
  )
)

if not defined PORT set PORT=3000

echo [3/3] Fun-Time sunucusu aciliyor...
echo   TV Ekrani : http://localhost:%PORT%
echo   Telefonlar: Ekrandaki QR kodu okutabilirsiniz ^(ayni Wi-Fi^)
echo   NOT: Telefonlar baglanamazsa Windows Guvenlik Duvarinda %PORT% portuna izin verin.
echo   Yeniden derlemek icin: start-funtime.bat --rebuild
echo   Kapatmak icin bu pencereyi kapatin veya Ctrl+C tusuna basin.
echo.

start "" "http://localhost:%PORT%"
node apps\server\dist\index.cjs
if errorlevel 1 (
  echo.
  echo [HATA] Sunucu beklenmedik sekilde kapandi.
  pause
)
