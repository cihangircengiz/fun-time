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
set OPEN_FLAG=--open
:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--rebuild" set NEED_BUILD=1
if /i "%~1"=="--no-open" set OPEN_FLAG=
shift
goto parse_args
:args_done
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

echo [3/3] Fun-Time sunucusu aciliyor...
echo   Port      : Tercih edilen port doluysa otomatik bos port bulunur
echo   Telefonlar: Ekrandaki QR kodu okutabilirsiniz ^(ayni Wi-Fi^)
echo   NOT: Telefonlar baglanamazsa Windows Guvenlik Duvarinda kullanilan porta izin verin.
echo   Secenekler: start-funtime.bat --rebuild  ^|  --no-open
echo   Kapatmak icin bu pencereyi kapatin veya Ctrl+C tusuna basin.
echo.

node apps\server\dist\index.cjs %OPEN_FLAG%
if errorlevel 1 (
  echo.
  echo [HATA] Sunucu beklenmedik sekilde kapandi.
  pause
)
