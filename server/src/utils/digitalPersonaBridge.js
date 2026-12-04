import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const NATIVE_DIR = path.resolve(__dirname, '../../native');
const BRIDGE_CSPROJ = path.join(NATIVE_DIR, 'DpBridge.csproj');
const BRIDGE_CS = path.join(NATIVE_DIR, 'DpBridge.cs');
const BRIDGE_X64 = path.join(NATIVE_DIR, 'dp_bridge_x64.exe');
const BRIDGE_X86 = path.join(NATIVE_DIR, 'dp_bridge_x86.exe');

const SDK_BIN_DIR = 'C:\\Program Files\\DigitalPersona\\One Touch SDK\\.NET\\Bin';
const CSC_X64 = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const CSC_X86 = 'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe';

function buildWithDotnet(platformTarget, assemblyName, outExe) {
  return new Promise((resolve, reject) => {
    execFile(
      'dotnet',
      [
        'build',
        BRIDGE_CSPROJ,
        '-c',
        'Release',
        '--nologo',
        `-p:PlatformTarget=${platformTarget}`,
        `-p:AssemblyName=${assemblyName}`,
      ],
      { windowsHide: true, timeout: 45000 },
      (err, stdout, stderr) => {
        if (err || !fs.existsSync(outExe)) {
          reject(
            new Error(
              `No se pudo compilar DpBridge.csproj (${platformTarget}): ${
                stderr || stdout || err?.message || 'error desconocido'
              }`
            )
          );
          return;
        }
        resolve(outExe);
      }
    );
  });
}

async function compileExeIfNeeded(cscPath, archFlag, outExe) {
  if (fs.existsSync(outExe)) {
    return outExe;
  }
  const assemblyName = path.basename(outExe, '.exe');
  if (fs.existsSync(BRIDGE_CSPROJ)) {
    try {
      return await buildWithDotnet(archFlag, assemblyName, outExe);
    } catch (dotnetErr) {
      if (!fs.existsSync(cscPath) || !fs.existsSync(BRIDGE_CS)) {
        throw dotnetErr;
      }
    }
  }
  if (!fs.existsSync(cscPath) || !fs.existsSync(BRIDGE_CS)) {
    throw new Error(
      'No se pudo conectar con el lector DigitalPersona: DpBridge.csproj / compilador .NET no encontrado en server/native.'
    );
  }
  return new Promise((resolve, reject) => {
    const dpRefs = ['DPFPDevNET.dll', 'DPFPEngNET.dll', 'DPFPShrNET.dll', 'DPFPVerNET.dll']
      .map((dll) => path.join(SDK_BIN_DIR, dll))
      .filter((p) => fs.existsSync(p))
      .map((p) => `/r:${p}`);

    execFile(
      cscPath,
      [
        '/nologo',
        '/target:exe',
        `/platform:${archFlag}`,
        '/optimize+',
        `/out:${outExe}`,
        '/r:System.dll',
        '/r:System.Core.dll',
        '/r:System.Management.dll',
        '/r:System.Web.Extensions.dll',
        ...dpRefs,
        BRIDGE_CS,
      ],
      { windowsHide: true, timeout: 15000 },
      (err, stdout, stderr) => {
        if (err) {
          reject(
            new Error(
              `No se pudo compilar DpBridge (${archFlag}): ${stderr || stdout || err.message}`
            )
          );
          return;
        }
        resolve(outExe);
      }
    );
  });
}

function runBridgeBinary(exePath, args, { stdinJson = null, timeoutMs = 30000, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(
        new Error(
          'No se pudo conectar con el lector DigitalPersona: el puente físico USB requiere Windows.'
        )
      );
      return;
    }

    const child = spawn(exePath, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(err);
    };

    const onAbort = () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finishError(new Error('Lectura de huella cancelada por el usuario.'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finishError(
        new Error(
          'No se pudo conectar con el lector DigitalPersona: tiempo de espera agotado esperando respuesta del sensor.'
        )
      );
    }, timeoutMs + 5000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      finishError(
        new Error(`No se pudo conectar con el lector DigitalPersona: ${err.message}`)
      );
    });

    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);

      const raw = stdout.trim();
      if (!raw) {
        reject(
          new Error(
            `No se pudo conectar con el lector DigitalPersona: ${
              stderr.trim() || 'el proceso nativo terminó sin respuesta'
            }.`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(raw);
        resolve(parsed);
      } catch {
        reject(
          new Error(
            `No se pudo conectar con el lector DigitalPersona: salida inválida (${raw.slice(0, 140)}).`
          )
        );
      }
    });

    if (stdinJson !== null) {
      child.stdin.write(JSON.stringify(stdinJson));
    }
    child.stdin.end();
  });
}

async function execDpCommand(args, options = {}) {
  const x64Path = await compileExeIfNeeded(CSC_X64, 'x64', BRIDGE_X64);
  const resX64 = await runBridgeBinary(x64Path, args, options);

  // If 64-bit host hits a 32-bit-only DigitalPersona DLL (BadImageFormat / load issue),
  // seamlessly retry with the x86 compiled bridge before failing.
  const msg = String(resX64?.error || '');
  const shouldRetryX86 =
    resX64 &&
    resX64.ok === false &&
    (/BadImageFormat|0x8007000B|incorrect format|formato incorrecto|DP_BRIDGE_ERROR/i.test(msg) ||
      resX64.code === 'ADAPTER_COMPILE_ERROR');

  if (shouldRetryX86 && fs.existsSync(CSC_X86)) {
    const x86Path = await compileExeIfNeeded(CSC_X86, 'x86', BRIDGE_X86);
    const resX86 = await runBridgeBinary(x86Path, args, options);
    return resX86;
  }

  return resX64;
}

export const defaultDigitalPersonaBridge = {
  async probeReader({ signal } = {}) {
    const res = await execDpCommand(['probe'], { timeoutMs: 12000, signal });
    if (!res || !res.ok) {
      const err = new Error(
        res?.error || 'No se pudo conectar con el lector DigitalPersona.'
      );
      err.code = res?.code || 'DIGITALPERSONA_UNAVAILABLE';
      err.details = res;
      throw err;
    }
    return res;
  },

  async captureFingerprintSample({ step = 1, timeoutMs = 25000, purpose = 'enroll', signal } = {}) {
    const res = await execDpCommand(
      [
        'capture',
        '--step',
        String(step),
        '--purpose',
        String(purpose),
        '--timeoutMs',
        String(timeoutMs),
      ],
      { timeoutMs, signal }
    );
    if (!res || !res.ok) {
      const err = new Error(
        res?.error || 'No se pudo conectar con el lector DigitalPersona.'
      );
      err.code = res?.code || 'DIGITALPERSONA_CAPTURE_ERROR';
      err.details = res;
      throw err;
    }
    return res;
  },

  async captureEnrollmentStream({ steps = 3, timeoutMs = 30000, onEvent, signal } = {}) {
    if (process.platform !== 'win32') {
      throw new Error(
        'No se pudo conectar con el lector DigitalPersona: el puente físico USB requiere Windows.'
      );
    }

    const exePath = await compileExeIfNeeded(CSC_X64, 'x64', BRIDGE_X64);

    return new Promise((resolve, reject) => {
      const child = spawn(
        exePath,
        [
          'capture-enroll',
          '--steps',
          String(steps),
          '--timeoutMs',
          String(timeoutMs),
        ],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );

      let stdoutBuf = '';
      let stderrBuf = '';
      let finalPayload = null;
      let settled = false;
      let chain = Promise.resolve();

      const cleanup = () => {
        clearTimeout(overallTimer);
        if (signal) signal.removeEventListener('abort', onAbort);
      };

      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        finishReject(new Error('Lectura de huella cancelada por el usuario.'));
      };

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      const overallTimer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        finishReject(
          new Error(
            'Tiempo de espera agotado en el lector DigitalPersona esperando las lecturas del dedo.'
          )
        );
      }, Math.max(timeoutMs, 15000) * steps + 10000);

      const handleLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let parsed = null;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (parsed.type === 'complete' || parsed.completado) {
          finalPayload = parsed;
        }
        chain = chain.then(async () => {
          if (typeof onEvent === 'function') {
            await onEvent(parsed);
          }
        });
      };

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        let idx = stdoutBuf.indexOf('\n');
        while (idx !== -1) {
          const line = stdoutBuf.slice(0, idx);
          stdoutBuf = stdoutBuf.slice(idx + 1);
          handleLine(line);
          idx = stdoutBuf.indexOf('\n');
        }
      });

      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        finishReject(
          new Error(`No se pudo conectar con el lector DigitalPersona: ${err.message}`)
        );
      });

      child.on('close', (code) => {
        if (stdoutBuf.trim()) {
          handleLine(stdoutBuf);
          stdoutBuf = '';
        }
        chain
          .then(() => {
            if (settled) return;
            settled = true;
            cleanup();

            if (code !== 0 || !finalPayload || !finalPayload.ok) {
              const errMsg =
                finalPayload?.error ||
                stderrBuf.trim() ||
                'No se pudo conectar con el lector DigitalPersona.';
              const err = new Error(errMsg);
              err.code = finalPayload?.code || 'DIGITALPERSONA_CAPTURE_ERROR';
              err.stderr = stderrBuf.trim();
              reject(err);
              return;
            }
            resolve(finalPayload);
          })
          .catch(finishReject);
      });
    });
  },

  async spawnContinuousMonitor({
    candidates = [],
    cooldownMs = 250,
    onReady,
    onRetry,
    onScan,
    onError,
  } = {}) {
    if (process.platform !== 'win32') {
      throw new Error(
        'No se pudo conectar con el lector DigitalPersona: escucha continua requiere Windows.'
      );
    }

    const exePath = await compileExeIfNeeded(CSC_X64, 'x64', BRIDGE_X64);
    const dataDir = path.resolve(__dirname, '../../data');
    fs.mkdirSync(dataDir, { recursive: true });
    const candidatesFile = path.join(dataDir, 'dp_monitor_candidates.json');
    fs.writeFileSync(candidatesFile, JSON.stringify(candidates), 'utf8');

    const child = spawn(
      exePath,
      ['monitor', '--candidatesFile', candidatesFile, '--cooldownms', String(cooldownMs)],
      {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );

    let stdoutBuf = '';
    let stderrBuf = '';
    let stopped = false;

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let evt = null;
      try {
        evt = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (evt.ok === false || evt.type === 'error') {
        onError?.(evt.error || 'Error en monitor DigitalPersona.', evt);
      } else if (evt.type === 'ready') {
        onReady?.(evt);
      } else if (evt.type === 'retry') {
        onRetry?.(evt);
      } else if (evt.type === 'scan') {
        onScan?.(evt);
      }
    };

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      let idx = stdoutBuf.indexOf('\n');
      while (idx !== -1) {
        const line = stdoutBuf.slice(0, idx);
        stdoutBuf = stdoutBuf.slice(idx + 1);
        handleLine(line);
        idx = stdoutBuf.indexOf('\n');
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!stopped) {
        onError?.(`No se pudo iniciar escucha continua: ${err.message}`);
      }
    });

    child.on('close', (code) => {
      if (stdoutBuf.trim()) {
        handleLine(stdoutBuf);
        stdoutBuf = '';
      }
      if (!stopped) {
        onError?.(
          stderrBuf.trim() || `Escucha continua DigitalPersona detenida (código ${code ?? -1}).`,
          { exitCode: code }
        );
      }
    });

    return {
      isRunning: () => !stopped && child.exitCode === null,
      updateCandidates: (nextCandidates = []) => {
        try {
          fs.writeFileSync(candidatesFile, JSON.stringify(nextCandidates), 'utf8');
        } catch {
          // ignore transient write errors
        }
      },
      stop: () =>
        new Promise((resolve) => {
          if (stopped || child.exitCode !== null) {
            stopped = true;
            resolve();
            return;
          }
          stopped = true;
          const finishTimer = setTimeout(() => {
            try {
              child.kill();
            } catch {
              // ignore
            }
            resolve();
          }, 550);

          child.once('close', () => {
            clearTimeout(finishTimer);
            resolve();
          });

          try {
            child.stdin.write('STOP\n');
            child.stdin.end();
          } catch {
            try {
              child.kill();
            } catch {
              // ignore
            }
          }
        }),
    };
  },

  async enrollFingerprintTemplate({ samples = [], signal } = {}) {
    const res = await execDpCommand(['enroll'], {
      stdinJson: { samples },
      timeoutMs: 15000,
      signal,
    });
    if (!res || !res.ok) {
      const err = new Error(
        res?.error || 'No se pudo consolidar la plantilla de huella DigitalPersona.'
      );
      err.code = res?.code || 'DIGITALPERSONA_ENROLL_ERROR';
      err.details = res;
      throw err;
    }
    return res;
  },

  async identifyMemberByFingerprint({ probeBase64, candidates = [], signal } = {}) {
    const res = await execDpCommand(['verify'], {
      stdinJson: { probeBase64, candidates },
      timeoutMs: 15000,
      signal,
    });
    if (!res || !res.ok) {
      const err = new Error(
        res?.error || 'No se pudo verificar la huella con DigitalPersona.'
      );
      err.code = res?.code || 'DIGITALPERSONA_VERIFY_ERROR';
      err.details = res;
      throw err;
    }
    return res;
  },
};
