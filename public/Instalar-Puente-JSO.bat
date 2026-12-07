@echo off
title JSO - Puente Biométrico y Torniquete (PowerShell Seguro)
setlocal EnableExtensions EnableDelayedExpansion

set "INSTALL_DIR=%LOCALAPPDATA%\JSO-Bridge"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET_PS1=%INSTALL_DIR%\capture.ps1"
set "STARTUP_BAT=%STARTUP_DIR%\JSO-Puente-Hardware.bat"
set "PS32=%SystemRoot%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%PS32%" set "PS32=powershell.exe"

echo ========================================================
echo   J$O - Instalador Limpio del Puente de Hardware
echo   Lector U.are.U 4500 + Torniquete COM5 (Sin .exe)
echo ========================================================
echo.

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

if exist "%~dp0capture.ps1" (
  copy /Y "%~dp0capture.ps1" "%TARGET_PS1%" >nul
  echo [OK] Script capture.ps1 copiado desde carpeta local.
) else (
  echo [*] Descargando capture.ps1 oficial de J$O...
  "%PS32%" -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -UseBasicParsing -Uri 'https://gym-tau-puce.vercel.app/capture.ps1' -OutFile '%TARGET_PS1%'"
)

if not exist "%TARGET_PS1%" (
  echo [ERROR] No se encontro capture.ps1. Descarga captura y vuelve a intentar.
  pause
  exit /b 1
)

(
  echo @echo off
  echo set "PS32=%PS32%"
  echo "%PS32%" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $iar = $c.BeginConnect('127.0.0.1', 5000, $null, $null); if ($iar.AsyncWaitHandle.WaitOne(350,$false) -and $c.Connected) { $c.Close(); exit 0 } } catch {}; Start-Process -WindowStyle Hidden -FilePath '%PS32%' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -STA -File \"%TARGET_PS1%\"'"
) > "%STARTUP_BAT%"

echo [OK] Auto-inicio registrado en shell:startup:
echo     "%STARTUP_BAT%"
echo.

"%PS32%" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -Command "$c = New-Object System.Net.Sockets.TcpClient; try { $iar = $c.BeginConnect('127.0.0.1', 5000, $null, $null); if ($iar.AsyncWaitHandle.WaitOne(350,$false) -and $c.Connected) { $c.Close(); exit 0 } } catch {}; Start-Process -WindowStyle Hidden -FilePath '%PS32%' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -STA -File \"%TARGET_PS1%\"'"

timeout /t 2 >nul
echo [LISTO] Puente J$O iniciado en http://localhost:5000 (sin ventana ni falsos positivos AV).
pause
exit /b 0
