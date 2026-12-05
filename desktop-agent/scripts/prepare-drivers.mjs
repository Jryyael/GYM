import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AGENT_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(AGENT_ROOT, '..');
const DPFP_DEST = path.join(AGENT_ROOT, 'bundled-drivers', 'dpfp');
const BUILD_DIR = path.join(AGENT_ROOT, 'build');
const MANIFEST_PATH = path.join(AGENT_ROOT, 'drivers-manifest.json');

const REQUIRED_DLLS = [
  'DPFPDevNET.dll',
  'DPFPEngNET.dll',
  'DPFPShrNET.dll',
  'DPFPVerNET.dll',
];

const LOCAL_SEARCH_ROOTS = [
  'C:\\Program Files\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
  'C:\\Program Files (x86)\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
  'C:\\gym 2.0\\gym hdeleon 2.0',
  'C:\\gym 2.0',
  'C:\\Windows\\assembly\\GAC_MSIL',
  DPFP_DEST,
];

async function findDllInTree(dir, targetLower, depth = 0) {
  if (depth > 5) return null;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isFile() && ent.name.toLowerCase() === targetLower) {
      return full;
    }
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const hit = await findDllInTree(path.join(dir, ent.name), targetLower, depth + 1);
    if (hit) return hit;
  }
  return null;
}

async function copyLocalDpfpDlls() {
  await fs.mkdir(DPFP_DEST, { recursive: true });
  const copied = [];
  const missing = [];

  for (const dll of REQUIRED_DLLS) {
    const destFile = path.join(DPFP_DEST, dll);
    let source = null;

    for (const root of LOCAL_SEARCH_ROOTS) {
      if (root === DPFP_DEST) {
        try {
          const st = await fs.stat(destFile);
          if (st.size > 0) {
            source = destFile;
            break;
          }
        } catch {
          // continue searching
        }
        continue;
      }
      source = await findDllInTree(root, dll.toLowerCase());
      if (source) break;
    }

    if (source) {
      if (path.resolve(source) !== path.resolve(destFile)) {
        await fs.copyFile(source, destFile);
      }
      const st = await fs.stat(destFile);
      copied.push({ dll, source, size: st.size });
    } else {
      missing.push(dll);
    }
  }

  return { copied, missing };
}

async function downloadFallbackDpfpIfNeeded(missing) {
  if (missing.length === 0) return;
  let manifest = {};
  try {
    manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    manifest = {};
  }
  const urls = [
    manifest?.dpfp?.fallbackDownloadUrl,
    manifest?.dpfp?.mirrorNugetPackageUrl,
  ].filter(Boolean);

  for (const url of urls) {
    try {
      const tmpZip = path.join(DPFP_DEST, 'dpfp-fallback.zip');
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(tmpZip, buf);
      const extractDir = path.join(DPFP_DEST, '_extract');
      await fs.rm(extractDir, { recursive: true, force: true });
      await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Expand-Archive -Path '${tmpZip.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
      ]);
      for (const dll of missing) {
        const hit = await findDllInTree(extractDir, dll.toLowerCase(), 0);
        if (hit) {
          await fs.copyFile(hit, path.join(DPFP_DEST, dll));
        }
      }
      await fs.rm(extractDir, { recursive: true, force: true });
      await fs.rm(tmpZip, { force: true });

      const stillMissing = [];
      for (const dll of REQUIRED_DLLS) {
        const exists = await fs.stat(path.join(DPFP_DEST, dll)).then(() => true).catch(() => false);
        if (!exists) stillMissing.push(dll);
      }
      if (stillMissing.length === 0) return;
    } catch {
      // Try next fallback URL
    }
  }
}

async function generateAppIcons() {
  await fs.mkdir(BUILD_DIR, { recursive: true });
  const srcLogo = path.join(WORKSPACE_ROOT, 'public', 'logo-jso.png');
  const destPng = path.join(BUILD_DIR, 'icon.png');
  const destIco = path.join(BUILD_DIR, 'icon.ico');

  try {
    await fs.copyFile(srcLogo, destPng);
  } catch {
    return;
  }

  // Generate resized PNG frames (16, 32, 48, 64, 256) with System.Drawing and pack into a valid .ico
  const sizes = [16, 32, 48, 64, 256];
  const tmpFramesDir = path.join(BUILD_DIR, '_frames');
  await fs.mkdir(tmpFramesDir, { recursive: true });
  const psScript = `
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${srcLogo.replace(/'/g, "''")}')
foreach ($s in @(16,32,48,64,256)) {
  $bmp = New-Object System.Drawing.Bitmap($s, $s)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.Clear([System.Drawing.Color]::White)
  $g.DrawImage($src, 0, 0, $s, $s)
  $out = Join-Path '${tmpFramesDir.replace(/'/g, "''")}' ("icon_" + $s + ".png")
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}
$src.Dispose()
`;
  await execFileAsync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    psScript,
  ]);

  const frames = [];
  for (const s of sizes) {
    const data = await fs.readFile(path.join(tmpFramesDir, `icon_${s}.png`));
    frames.push({ size: s, data });
  }
  await fs.rm(tmpFramesDir, { recursive: true, force: true });

  // Build valid PNG-inside-ICO binary
  const headerSize = 6 + frames.length * 16;
  let offset = headerSize;
  const totalSize = frames.reduce((sum, f) => sum + f.data.length, headerSize);
  const ico = Buffer.alloc(totalSize);
  ico.writeUInt16LE(0, 0); // reserved
  ico.writeUInt16LE(1, 2); // ICO type
  ico.writeUInt16LE(frames.length, 4);

  frames.forEach((f, idx) => {
    const entryOffset = 6 + idx * 16;
    ico.writeUInt8(f.size >= 256 ? 0 : f.size, entryOffset);
    ico.writeUInt8(f.size >= 256 ? 0 : f.size, entryOffset + 1);
    ico.writeUInt8(0, entryOffset + 2);
    ico.writeUInt8(0, entryOffset + 3);
    ico.writeUInt16LE(1, entryOffset + 4);
    ico.writeUInt16LE(32, entryOffset + 6);
    ico.writeUInt32LE(f.data.length, entryOffset + 8);
    ico.writeUInt32LE(offset, entryOffset + 12);
    f.data.copy(ico, offset);
    offset += f.data.length;
  });

  await fs.writeFile(destIco, ico);
  console.log(`[prepare-drivers] Icono NSIS generado: ${destIco} (${ico.length} bytes)`);
}

async function main() {
  const { copied, missing } = await copyLocalDpfpDlls();
  if (missing.length > 0) {
    console.warn(`[prepare-drivers] DLLs faltantes en equipo local (${missing.join(', ')}), intentando fallback...`);
    await downloadFallbackDpfpIfNeeded(missing);
  }
  const finalMissing = [];
  for (const dll of REQUIRED_DLLS) {
    const exists = await fs.stat(path.join(DPFP_DEST, dll)).then(() => true).catch(() => false);
    if (!exists) finalMissing.push(dll);
  }
  if (finalMissing.length > 0) {
    throw new Error(`Faltan DLLs DPFP requeridas en ${DPFP_DEST}: ${finalMissing.join(', ')}`);
  }
  for (const item of copied) {
    console.log(`[prepare-drivers] OK ${item.dll} (${item.size} bytes) <- ${item.source}`);
  }
  await generateAppIcons();
}

main().catch((err) => {
  console.error('[prepare-drivers] ERROR:', err.message);
  process.exit(1);
});
