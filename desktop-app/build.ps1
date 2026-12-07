$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$DistDir = Join-Path $ScriptDir 'dist'
$WebDownloadsDir = Join-Path $RepoRoot 'public\downloads'
$ZipOutDist = Join-Path $DistDir 'JSO-Recepcion-Windows.zip'
$ZipOutWeb = Join-Path $WebDownloadsDir 'JSO-Recepcion-Windows.zip'

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $WebDownloadsDir | Out-Null

# 1) Localizar DLLs de DigitalPersona
$sdkCandidates = @(
  'C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin',
  'C:\Program Files (x86)\DigitalPersona\Bin',
  'C:\Program Files\DigitalPersona\Bin',
  $ScriptDir
)
$requiredDlls = @('DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPVerNET.dll', 'DPFPShrNET.dll')
$sdkDir = $null
foreach ($cand in $sdkCandidates) {
  if (Test-Path $cand) {
    $allOk = $true
    foreach ($d in $requiredDlls) {
      if (-not (Test-Path (Join-Path $cand $d))) { $allOk = $false; break }
    }
    if ($allOk) { $sdkDir = $cand; break }
  }
}
if (-not $sdkDir) {
  throw 'No se encontraron las DLLs de DigitalPersona (DPFP*.dll).'
}
Write-Host ("Usando SDK DigitalPersona en: " + $sdkDir) -ForegroundColor Cyan

foreach ($d in $requiredDlls) {
  Copy-Item -Force (Join-Path $sdkDir $d) (Join-Path $DistDir $d)
}

# 2) Compilar con csc.exe (.NET Framework 4.8 WinForms)
$csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
  $csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
}
if (-not (Test-Path $csc)) {
  throw 'No se encontró csc.exe (.NET Framework 4.x).'
}

$exePath = Join-Path $DistDir 'JSO-Recepcion.exe'
$csFiles = Get-ChildItem -Path $ScriptDir -Filter '*.cs' | ForEach-Object { $_.FullName }

$argsList = @(
  '/nologo',
  '/target:winexe',
  '/platform:anycpu32bitpreferred',
  '/optimize+',
  ('/out:' + $exePath),
  '/r:System.dll',
  '/r:System.Core.dll',
  '/r:System.Drawing.dll',
  '/r:System.Net.Http.dll',
  '/r:System.Web.Extensions.dll',
  '/r:System.Windows.Forms.dll',
  ('/r:' + (Join-Path $DistDir 'DPFPDevNET.dll')),
  ('/r:' + (Join-Path $DistDir 'DPFPEngNET.dll')),
  ('/r:' + (Join-Path $DistDir 'DPFPVerNET.dll')),
  ('/r:' + (Join-Path $DistDir 'DPFPShrNET.dll'))
) + $csFiles

Write-Host 'Compilando JSO-Recepcion.exe...' -ForegroundColor Cyan
& $csc @argsList
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exePath)) {
  throw ('Error compilando JSO-Recepcion.exe (exit ' + $LASTEXITCODE + ')')
}

Copy-Item -Force (Join-Path $ScriptDir 'appsettings.json') (Join-Path $DistDir 'appsettings.json')

$leeme = @(
  '==============================================================',
  'J$O / GymFlow OS — App Nativa de Escritorio (Windows)',
  '==============================================================',
  '',
  '1. Extrae esta carpeta completa (por ejemplo en C:\JSO-Recepcion).',
  '2. Asegúrate de tener cerrado cualquier programa anterior (Gimnasio.exe) para liberar COM5.',
  '3. Haz doble clic en JSO-Recepcion.exe (no requiere navegador ni servidores puente).',
  '4. En la pestaña "Configuración de Hardware" puedes elegir tu slug/gym_id, COM5 e impresora.',
  ''
) -join "`r`n"
Set-Content -Path (Join-Path $DistDir 'LEEME.txt') -Value $leeme -Encoding UTF8

# 3) Empaquetar JSO-Recepcion-Windows.zip sin Write-Progress
if (Test-Path $ZipOutDist) { Remove-Item -Force $ZipOutDist }
$ZipStageDir = Join-Path $ScriptDir 'dist_pkg'
if (Test-Path $ZipStageDir) { Remove-Item -Recurse -Force $ZipStageDir }
New-Item -ItemType Directory -Force -Path $ZipStageDir | Out-Null

$stagingFiles = @(
  $exePath,
  (Join-Path $DistDir 'appsettings.json'),
  (Join-Path $DistDir 'LEEME.txt'),
  (Join-Path $DistDir 'DPFPDevNET.dll'),
  (Join-Path $DistDir 'DPFPEngNET.dll'),
  (Join-Path $DistDir 'DPFPVerNET.dll'),
  (Join-Path $DistDir 'DPFPShrNET.dll')
)
foreach ($sf in $stagingFiles) {
  Copy-Item -Force $sf (Join-Path $ZipStageDir (Split-Path -Leaf $sf))
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($ZipStageDir, $ZipOutDist, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item -Recurse -Force $ZipStageDir
Copy-Item -Force $ZipOutDist $ZipOutWeb

$zipSizeKb = [Math]::Round((Get-Item $ZipOutWeb).Length / 1KB, 1)
Write-Host ("Compilado y empaquetado correctamente: " + $ZipOutWeb + " (" + $zipSizeKb + " KB)") -ForegroundColor Green
