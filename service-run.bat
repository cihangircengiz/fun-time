@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo ============================================================
echo   [Fun-Time Service] Baslatiliyor: %DATE% %TIME%
echo   Dizin: %CD%
echo ============================================================

REM LocalSystem hesabi kullanici nvm PATH'ini gormeyebilir; bilinen dizinleri ekle
if defined NVM_SYMLINK if exist "%NVM_SYMLINK%\node.exe" set "PATH=%NVM_SYMLINK%;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  if exist "C:\nvm4w\nodejs\node.exe" set "PATH=C:\nvm4w\nodejs;%PATH%"
)
where node >nul 2>nul
if errorlevel 1 (
  if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"
)
where git >nul 2>nul
if errorlevel 1 (
  if exist "C:\Program Files\Git\cmd\git.exe" set "PATH=C:\Program Files\Git\cmd;%PATH%"
)

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] node.exe bulunamadi! PATH=%PATH%
  exit /b 1
)

for /f "delims=" %%V in ('node -v') do echo [INFO] Node.js: %%V

set "BEFORE_SHA="
set "AFTER_SHA="

where git >nul 2>nul
if errorlevel 1 (
  echo [UYARI] git.exe bulunamadi, git pull atlanarak yerel kod ile devam ediliyor...
  goto check_deps
)

echo [1/4] Git guncellemeleri cekiliyor ^(git pull --ff-only^)...
for /f "delims=" %%H in ('git -c "safe.directory=*" rev-parse HEAD 2^>nul') do set "BEFORE_SHA=%%H"
git -c "safe.directory=*" pull --ff-only
if errorlevel 1 (
  echo [UYARI] git pull basarisiz oldu, mevcut yerel kod ile devam ediliyor...
) else (
  for /f "delims=" %%H in ('git -c "safe.directory=*" rev-parse HEAD 2^>nul') do set "AFTER_SHA=%%H"
)

:check_deps
set "NEED_INSTALL=0"
if not exist "node_modules\.package-lock.json" set "NEED_INSTALL=1"

if defined BEFORE_SHA if defined AFTER_SHA if /i not "%BEFORE_SHA%"=="%AFTER_SHA%" (
  echo [INFO] Yeni commit tespit edildi: %BEFORE_SHA:~0,7% -^> %AFTER_SHA:~0,7%
  git -c "safe.directory=*" diff --name-only "%BEFORE_SHA%" "%AFTER_SHA%" | findstr /i /c:"package-lock.json" /c:"package.json" >nul
  if not errorlevel 1 set "NEED_INSTALL=1"
)

if "%NEED_INSTALL%"=="1" (
  echo [2/4] Bagimlilik degisikligi tespit edildi, npm install --include=dev calistiriliyor...
  call npm.cmd install --include=dev
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu!
    exit /b 1
  )
) else (
  echo [2/4] Bagimliliklar guncel, npm install atlandi.
)

echo [3/4] Arayuz ve sunucu derleniyor ^(npm run build^)...
call npm.cmd run build
if errorlevel 1 (
  echo [HATA] Yeni derleme basarisiz oldu! Servis yeniden denemek uzere sonlandiriliyor.
  exit /b 1
)

echo [4/4] Fun-Time sunucusu on planda baslatiliyor...
node apps\server\dist\index.cjs
set "APP_EXIT=%ERRORLEVEL%"
echo [INFO] Sunucu cikis kodu: %APP_EXIT%
exit /b %APP_EXIT%
