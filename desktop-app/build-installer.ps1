$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$PublishDir = Join-Path $ScriptDir 'publish'
$StageDir = Join-Path $ScriptDir 'installer_stage'
$DistDir = Join-Path $ScriptDir 'dist'
$WebDownloadsDir = Join-Path $RepoRoot 'public\downloads'
$WebPublicDir = Join-Path $RepoRoot 'public'
$ZipDist = Join-Path $DistDir 'JSO-Recepcion-Instalador.zip'
$ZipWeb = Join-Path $WebDownloadsDir 'JSO-Recepcion-Instalador.zip'
$ZipPublic = Join-Path $WebPublicDir 'JSO-Recepcion-Instalador.zip'

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $WebDownloadsDir | Out-Null
if (Test-Path $PublishDir) { Remove-Item -Recurse -Force $PublishDir }
if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

Write-Host 'Publicando JSO-Recepcion.exe (.NET 8 win-x86 / 32-bit self-contained single-file)...' -ForegroundColor Cyan
& dotnet publish (Join-Path $ScriptDir 'JSO-Recepcion.csproj') -c Release -r win-x86 --self-contained true -p:PlatformTarget=x86 -p:Prefer32Bit=true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o $PublishDir
if ($LASTEXITCODE -ne 0) {
  throw ('dotnet publish fallo con codigo ' + $LASTEXITCODE)
}

$exePath = Join-Path $PublishDir 'JSO-Recepcion.exe'
if (-not (Test-Path $exePath)) {
  throw 'No se genero JSO-Recepcion.exe en publish/'
}
Copy-Item -Force $exePath (Join-Path $DistDir 'JSO-Recepcion.exe')
Copy-Item -Force $exePath (Join-Path $StageDir 'JSO-Recepcion.exe')
Copy-Item -Force (Join-Path $ScriptDir 'appsettings.json') (Join-Path $StageDir 'appsettings.json')
Copy-Item -Force (Join-Path $ScriptDir 'app.ico') (Join-Path $StageDir 'app.ico')

# Copiar DLLs DigitalPersona al lado del exe para instalacion todo-en-uno
$sdkCandidates = @(
  'C:\Program Files (x86)\DigitalPersona\Bin',
  'C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\Program Files\DigitalPersona\Bin'
)
$dpfpDlls = @('DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll', 'DPFPShrNET.dll')
foreach ($dll in $dpfpDlls) {
  foreach ($dir in $sdkCandidates) {
    $src = Join-Path $dir $dll
    if (Test-Path $src) {
      Copy-Item -Force $src (Join-Path $StageDir $dll)
      break
    }
  }
}

$installBat = @(
  '@echo off',
  'chcp 65001 >nul',
  'title J$O Recepcion - Instalador Windows',
  'net session >nul 2>&1',
  'if %errorLevel% neq 0 (',
  '  echo Solicitando permisos de Administrador ^(UAC^)...',
  '  powershell -NoProfile -Command "Start-Process -FilePath ''%~f0'' -Verb RunAs"',
  '  exit /b',
  ')',
  'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"',
  'if %errorLevel% neq 0 (',
  '  echo.',
  '  echo Ocurrio un error durante la instalacion.',
  '  pause',
  '  exit /b %errorLevel%',
  ')',
  'echo.',
  'pause'
) -join "`r`n"
Set-Content -Path (Join-Path $StageDir 'Instalar-JSO-Recepcion.bat') -Value $installBat -Encoding ASCII

$installPs1 = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetDir = 'C:\JSO-Recepcion'
$DataDir = Join-Path $TargetDir 'data'
$HuellasDir = Join-Path $TargetDir 'huellas'
$WebViewDir = Join-Path $TargetDir 'webview-data'

Write-Host '[1/5] Deteniendo instancia abierta de JSO-Recepcion.exe (conservando datos y sesion)...' -ForegroundColor Cyan
Get-Process -Name 'JSO-Recepcion' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600

Write-Host '[2/5] Creando C:\JSO-Recepcion y agregando exclusion en Windows Defender...' -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
New-Item -ItemType Directory -Force -Path $HuellasDir | Out-Null
New-Item -ItemType Directory -Force -Path $WebViewDir | Out-Null
try {
  Add-MpPreference -ExclusionPath $TargetDir -ErrorAction SilentlyContinue
} catch {}

Write-Host '[3/5] Verificando Microsoft Edge WebView2 Runtime...' -ForegroundColor Cyan
$wvKey1 = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$wvKey2 = 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$wvKey3 = 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$hasWebView2 = (Test-Path $wvKey1) -or (Test-Path $wvKey2) -or (Test-Path $wvKey3)
if (-not $hasWebView2) {
  Write-Host 'Instalando Microsoft Edge WebView2 Runtime silenciosamente via winget...' -ForegroundColor Yellow
  & winget install Microsoft.EdgeWebView2Runtime --silent --accept-package-agreements --accept-source-agreements
} else {
  Write-Host 'Microsoft Edge WebView2 Runtime ya esta instalado.' -ForegroundColor Green
}

Write-Host '[4/5] Reemplazando instalacion anterior en C:\JSO-Recepcion (conservando huellas y data)...' -ForegroundColor Cyan
Get-ChildItem -Path $TargetDir -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -ne 'appsettings.json'
} | ForEach-Object {
  Remove-Item -Force $_.FullName -ErrorAction SilentlyContinue
}
Copy-Item -Force (Join-Path $ScriptDir 'JSO-Recepcion.exe') (Join-Path $TargetDir 'JSO-Recepcion.exe')
$icoSrc = Join-Path $ScriptDir 'app.ico'
if (Test-Path $icoSrc) { Copy-Item -Force $icoSrc (Join-Path $TargetDir 'app.ico') }

$cfgDst = Join-Path $TargetDir 'appsettings.json'
$cfgSrc = Join-Path $ScriptDir 'appsettings.json'
if (-not (Test-Path $cfgDst) -and (Test-Path $cfgSrc)) {
  Copy-Item -Force $cfgSrc $cfgDst
} elseif ((Test-Path $cfgDst) -and (Test-Path $cfgSrc)) {
  try {
    $existingCfg = Get-Content -Raw -Path $cfgDst -Encoding UTF8 | ConvertFrom-Json
    if ($existingCfg -and ($existingCfg.comPort -eq 'COM5' -or [string]::IsNullOrWhiteSpace($existingCfg.comPort))) {
      $existingCfg.comPort = 'AUTO'
      $existingCfg | ConvertTo-Json -Depth 10 | Set-Content -Path $cfgDst -Encoding UTF8
    }
  } catch {
    Copy-Item -Force $cfgSrc $cfgDst
  }
}

foreach ($dll in @('DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll', 'DPFPShrNET.dll')) {
  $srcDll = Join-Path $ScriptDir $dll
  if (Test-Path $srcDll) { Copy-Item -Force $srcDll (Join-Path $TargetDir $dll) }
}

Write-Host '[5/5] Creando accesos directos en Escritorio Publico y Menu Inicio...' -ForegroundColor Cyan
$wsh = New-Object -ComObject WScript.Shell
$desktopDir = [Environment]::GetFolderPath('CommonDesktopDirectory')
$startMenuDir = Join-Path ([Environment]::GetFolderPath('CommonStartMenu')) 'Programs'
New-Item -ItemType Directory -Force -Path $startMenuDir | Out-Null

foreach ($dir in @($desktopDir, $startMenuDir)) {
  $lnkPath = Join-Path $dir 'J$O Recepción.lnk'
  $sc = $wsh.CreateShortcut($lnkPath)
  $sc.TargetPath = Join-Path $TargetDir 'JSO-Recepcion.exe'
  $sc.WorkingDirectory = $TargetDir
  if (Test-Path (Join-Path $TargetDir 'app.ico')) {
    $sc.IconLocation = Join-Path $TargetDir 'app.ico'
  } else {
    $sc.IconLocation = (Join-Path $TargetDir 'JSO-Recepcion.exe') + ',0'
  }
  $sc.Description = 'J$O GymFlow OS — Recepcion Biométrica'
  $sc.Save()
}

Write-Host 'Lanzando J$O Recepcion...' -ForegroundColor Green
Start-Process -FilePath (Join-Path $TargetDir 'JSO-Recepcion.exe') -WorkingDirectory $TargetDir
Write-Host '✅ INSTALACION / ACTUALIZACION COMPLETADA AL 100%' -ForegroundColor Green
'@
Set-Content -Path (Join-Path $StageDir 'install.ps1') -Value $installPs1 -Encoding UTF8

if (Test-Path $ZipDist) { Remove-Item -Force $ZipDist }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($StageDir, $ZipDist, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Copy-Item -Force $ZipDist $ZipWeb
Copy-Item -Force $ZipDist $ZipPublic

$zipMb = [Math]::Round((Get-Item $ZipWeb).Length / 1MB, 2)
Write-Host ("Instalador listo: " + $ZipWeb + " (" + $zipMb + " MB)") -ForegroundColor Green
