@echo off
setlocal EnableExtensions
chcp 65001 >nul

REM Yonetici yetkisi kontrolu
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo [HATA] Bu script Yonetici ^(Administrator^) olarak calistirilmalidir!
  echo Sag tik -^> "Yonetici olarak calistir" veya Yonetici PowerShell kullanin.
  echo.
  pause
  exit /b 1
)

set "REPO_DIR=%~dp0"
if "%REPO_DIR:~-1%"=="\" set "REPO_DIR=%REPO_DIR:~0,-1%"

set "NSSM_EXE=%~1"
if "%NSSM_EXE%"=="" set "NSSM_EXE=C:\Users\putty\Desktop\dev\nssm-2.24\win64\nssm.exe"
if not exist "%NSSM_EXE%" (
  for /f "delims=" %%N in ('where nssm 2^>nul') do if not exist "%NSSM_EXE%" set "NSSM_EXE=%%N"
)
if not exist "%NSSM_EXE%" (
  echo [HATA] nssm.exe bulunamadi!
  echo Varsayilan yol: C:\Users\putty\Desktop\dev\nssm-2.24\win64\nssm.exe
  echo Kullanim: install-nssm-service.bat "C:\yol\nssm.exe" [ServisAdi]
  pause
  exit /b 1
)

set "SERVICE_NAME=%~2"
if "%SERVICE_NAME%"=="" set "SERVICE_NAME=FunTime"

set "NODE_DIR="
for /f "delims=" %%I in ('where node 2^>nul') do if not defined NODE_DIR set "NODE_DIR=%%~dpI"
if not defined NODE_DIR (
  echo [HATA] node.exe bulunamadi! Once Node.js / nvm aktif oldugundan emin olun.
  pause
  exit /b 1
)
if "%NODE_DIR:~-1%"=="\" set "NODE_DIR=%NODE_DIR:~0,-1%"

set "GIT_DIR="
for /f "delims=" %%G in ('where git 2^>nul') do if not defined GIT_DIR set "GIT_DIR=%%~dpG"
if defined GIT_DIR if "%GIT_DIR:~-1%"=="\" set "GIT_DIR=%GIT_DIR:~0,-1%"

set "LOG_DIR=%REPO_DIR%\logs"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

set "SVC_PATH=%NODE_DIR%"
if defined GIT_DIR set "SVC_PATH=%SVC_PATH%;%GIT_DIR%"
set "SVC_PATH=%SVC_PATH%;%SystemRoot%\system32;%SystemRoot%;%SystemRoot%\System32\Wbem;%SystemRoot%\System32\WindowsPowerShell\v1.0"

echo.
echo ============================================================
echo   Fun-Time NSSM Windows Servis Kurulumu
echo   Servis Adi : %SERVICE_NAME%
echo   Dizin      : %REPO_DIR%
echo   NSSM       : %NSSM_EXE%
echo   Node Dizini: %NODE_DIR%
echo   Git Dizini : %GIT_DIR%
echo   Loglar     : %LOG_DIR%
echo ============================================================
echo.

REM Varsa eski servisi durdur ve kaldir
"%NSSM_EXE%" status "%SERVICE_NAME%" >nul 2>&1
if not errorlevel 1 (
  echo [INFO] Mevcut "%SERVICE_NAME%" servisi durduruluyor ve guncelleniyor...
  "%NSSM_EXE%" stop "%SERVICE_NAME%" >nul 2>&1
  timeout /t 2 /nobreak >nul
  "%NSSM_EXE%" remove "%SERVICE_NAME%" confirm >nul 2>&1
  timeout /t 1 /nobreak >nul
)

"%NSSM_EXE%" install "%SERVICE_NAME%" "%REPO_DIR%\service-run.bat"
if errorlevel 1 (
  echo [HATA] NSSM servis kurulumu basarisiz oldu!
  pause
  exit /b 1
)

"%NSSM_EXE%" set "%SERVICE_NAME%" AppDirectory "%REPO_DIR%"
"%NSSM_EXE%" set "%SERVICE_NAME%" DisplayName "Fun-Time Parti Platformu"
"%NSSM_EXE%" set "%SERVICE_NAME%" Description "Fun-Time 6 oyunlu parti platformu (her baslatmada git pull + build + start)"
"%NSSM_EXE%" set "%SERVICE_NAME%" Start SERVICE_AUTO_START
"%NSSM_EXE%" set "%SERVICE_NAME%" AppExit Default Restart
"%NSSM_EXE%" set "%SERVICE_NAME%" AppRestartDelay 5000
"%NSSM_EXE%" set "%SERVICE_NAME%" AppThrottle 5000
"%NSSM_EXE%" set "%SERVICE_NAME%" AppStdout "%LOG_DIR%\service-stdout.log"
"%NSSM_EXE%" set "%SERVICE_NAME%" AppStderr "%LOG_DIR%\service-stderr.log"
"%NSSM_EXE%" set "%SERVICE_NAME%" AppStdoutCreationDisposition 4
"%NSSM_EXE%" set "%SERVICE_NAME%" AppStderrCreationDisposition 4
"%NSSM_EXE%" set "%SERVICE_NAME%" AppRotateFiles 1
"%NSSM_EXE%" set "%SERVICE_NAME%" AppRotateOnline 1
"%NSSM_EXE%" set "%SERVICE_NAME%" AppRotateBytes 5242880
"%NSSM_EXE%" set "%SERVICE_NAME%" AppEnvironmentExtra "PATH=%SVC_PATH%"

echo.
echo [INFO] Servis baslatiliyor...
"%NSSM_EXE%" start "%SERVICE_NAME%"
timeout /t 2 /nobreak >nul
"%NSSM_EXE%" status "%SERVICE_NAME%"

echo.
echo ============================================================
echo   KURULUM TAMAMLANDI!
echo   Yonetim komutlari:
echo     Yeniden baslat ^(pull+build^) : "%NSSM_EXE%" restart %SERVICE_NAME%
echo     Durdur                      : "%NSSM_EXE%" stop %SERVICE_NAME%
echo     Durum                       : "%NSSM_EXE%" status %SERVICE_NAME%
echo     Kaldir                      : "%NSSM_EXE%" remove %SERVICE_NAME% confirm
echo   Log dosyalari:
echo     %LOG_DIR%\service-stdout.log
echo     %LOG_DIR%\service-stderr.log
echo ============================================================
echo.
