'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');
const { WebSocketServer } = require('ws');

const REQUIRED_DLLS = [
  'DPFPDevNET.dll',
  'DPFPEngNET.dll',
  'DPFPShrNET.dll',
  'DPFPVerNET.dll',
];

const DEFAULT_CONFIG = {
  readerModel: 'uareu-4500',
  comPort: 'AUTO',
  resolvedComPort: 'COM5',
  gateProfile: 'arduino-ch340-at',
  baudRate: 9600,
  gateCommand: '@',
  selectedPrinter: '',
  barcodeSuffix: 'Enter',
  autoStartWithWindows: true,
};

function getPowerShell32Exe() {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const wow64 = path.join(sysRoot, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return fs.existsSync(wow64) ? wow64 : 'powershell.exe';
}

function sendJson(res, statusCode, body) {
  if (res.writableEnded) return;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total <= 16 * 1024 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function parseEnvFileSafe(filePath) {
  const map = {};
  try {
    if (!fs.existsSync(filePath)) return map;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key) map[key] = val;
    }
  } catch {
    // ignore env parse error
  }
  return map;
}

function loadSupabaseEnvConfig(appRoot) {
  const localEnv = parseEnvFileSafe(path.join(appRoot, '.env'));
  const rootEnv = parseEnvFileSafe(path.resolve(appRoot, '..', '.env'));
  const url = String(
    process.env.SUPABASE_URL ||
      localEnv.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      rootEnv.VITE_SUPABASE_URL ||
      'https://nfuaycfauiozemhqbnhp.supabase.co'
  )
    .trim()
    .replace(/\/+$/, '');
  const anonKey = String(
    process.env.SUPABASE_ANON_KEY ||
      localEnv.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      rootEnv.VITE_SUPABASE_ANON_KEY ||
      'sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF'
  ).trim();
  const gymId = String(process.env.GYM_ID || localEnv.GYM_ID || 'default').trim() || 'default';
  return { url, anonKey, gymId };
}

class JsoBridgeEngine extends EventEmitter {
  constructor(options = {}) {
    super();
    this.port = Number(options.port ?? process.env.PORT ?? 5000);
    this.host = options.host || '127.0.0.1';
    this.version = options.version || '1.0.0';
    this.resourcesPath = options.resourcesPath || path.resolve(__dirname, '..');
    this.appRoot = options.appRoot || path.resolve(__dirname, '..');
    this.supabaseConfig = loadSupabaseEnvConfig(this.appRoot);
    this.cachedSupabaseTemplates = [];
    this.configDir =
      options.configDir ||
      path.join(process.env.APPDATA || os.tmpdir(), 'jso-hardware-agent');
    this.configFile = path.join(this.configDir, 'config.json');
    this.skipResident = Boolean(options.skipResident || process.env.JSO_SKIP_RESIDENT === '1');
    this.skipReader = Boolean(options.skipReader || process.env.JSO_SKIP_READER === '1');

    this.config = { ...DEFAULT_CONFIG };
    this.manifest = { readers: [], gateProfiles: [] };
    this.sseClients = new Set();
    this.wsClients = new Set();
    this.scanWaiters = new Set();
    this.pendingRequests = new Map();
    this.reqSeq = 0;
    this.hardwareBusy = false;
    this.listenerMode = 'verify';

    this.state = {
      readerConnected: false,
      readerLabel: 'DigitalPersona U.are.U 4500',
      sdkLoaded: false,
      sdkDir: '',
      dllStatus: {},
      wbioService: { status: 'Unknown', healthy: false },
      serialConnected: false,
      serialPort: 'COM5',
      baudRate: 9600,
      serialError: '',
      availablePorts: [],
      printers: [],
      defaultPrinter: '',
      lastScan: null,
      lastCheckinDisplay: null,
      lastGateLatencyMs: null,
      lastVerifyLatencyMs: null,
      lastError: '',
      residentRunning: false,
      enrolledTemplatesCount: 0,
      lastTemplateSyncAt: '',
      lastTemplateSyncError: '',
    };

    this.residentProc = null;
    this.restartTimer = null;
    this.stopping = false;
    this.httpServer = null;
    this.wss = null;
    this.lastCooldownedScanAt = 0;
  }

  async loadTemplatesFromSupabase() {
    const { url, anonKey, gymId } = this.supabaseConfig || {};
    if (!url || !anonKey) {
      return { ok: false, count: this.cachedSupabaseTemplates.length, error: 'Supabase no configurado en .env' };
    }
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Accept: 'application/json',
    };
    try {
      const cols = 'id,name,phone,gym_id,status,plan,expiry_date,fingerprint_id,fingerprint_template,fingerprint_template_alt';
      const membersUrl = `${url}/rest/v1/members?select=${cols}&gym_id=eq.${encodeURIComponent(gymId || 'default')}&order=name.asc&limit=5000`;
      let res = await fetch(membersUrl, { headers });
      if (!res.ok) {
        const legacyUrl = `${url}/rest/v1/members?select=id,name,phone,gym_id,status,plan,expiry_date,fingerprint_id,fingerprint_template&order=name.asc&limit=5000`;
        res = await fetch(legacyUrl, { headers });
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} al descargar huellas de Supabase`);
      }
      const rows = await res.json();
      const extraRows = [];
      try {
        const fpUrl = `${url}/rest/v1/member_fingerprints?select=id,member_id,fingerprint_id,fingerprint_template,finger_label&limit=10000`;
        const fpRes = await fetch(fpUrl, { headers });
        if (fpRes.ok) {
          const parsedExtras = await fpRes.json();
          if (Array.isArray(parsedExtras)) extraRows.push(...parsedExtras);
        }
      } catch {
        // optional table
      }

      const extraByMember = new Map();
      for (const fp of extraRows) {
        if (!fp?.member_id || typeof fp.fingerprint_template !== 'string') continue;
        const tpl = fp.fingerprint_template.trim();
        if (tpl.length <= 20) continue;
        const mid = String(fp.member_id).trim();
        const list = extraByMember.get(mid) || [];
        list.push({ ...fp, fingerprint_template: tpl });
        extraByMember.set(mid, list);
      }

      const nextTemplates = [];
      const seenTpl = new Set();
      const todayIso = new Date().toISOString().slice(0, 10);

      for (const row of Array.isArray(rows) ? rows : []) {
        if (!row?.id) continue;
        const memberId = String(row.id).trim();
        const statusLow = String(row.status || 'active').trim().toLowerCase();
        const expDate = typeof row.expiry_date === 'string' ? row.expiry_date.slice(0, 10) : '';
        const allowed = statusLow !== 'inactive' && statusLow !== 'suspended' && (!expDate || expDate >= todayIso);
        const fpId = String(row.fingerprint_id || memberId).trim();

        const pushTpl = (rawTpl, customFpId = fpId) => {
          const clean = String(rawTpl || '').trim();
          if (clean.length <= 20 || clean.startsWith('FP-')) return;
          const dedup = `${memberId}::${clean}`;
          if (seenTpl.has(dedup)) return;
          seenTpl.add(dedup);
          nextTemplates.push({
            memberId,
            id: memberId,
            memberName: String(row.name || 'Socio').trim(),
            huellaId: customFpId || memberId,
            fingerprintId: customFpId || memberId,
            template: clean,
            allowed,
          });
        };

        pushTpl(row.fingerprint_template, fpId);
        pushTpl(row.fingerprint_template_alt, fpId);
        for (const extra of extraByMember.get(memberId) || []) {
          pushTpl(extra.fingerprint_template, extra.fingerprint_id || fpId);
        }
      }

      this.cachedSupabaseTemplates = nextTemplates;
      this.state.enrolledTemplatesCount = nextTemplates.length;
      this.state.lastTemplateSyncAt = new Date().toISOString();
      this.state.lastTemplateSyncError = '';
      console.log(`[JSO Bridge] Plantillas activas cargadas desde Supabase (${gymId}): ${nextTemplates.length}`);
      this.broadcastAll('status', this.getStatusPayload());
      this.emit('state-changed', this.getStatusPayload());
      return { ok: true, count: nextTemplates.length, templates: nextTemplates };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error sincronizando plantillas desde Supabase';
      this.state.lastTemplateSyncError = msg;
      console.warn(`[JSO Bridge] Error sync Supabase: ${msg}`);
      return { ok: false, count: this.cachedSupabaseTemplates.length, error: msg };
    }
  }

  resolveBundledDpfpDir() {
    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, 'bundled-drivers', 'dpfp') : '',
      path.join(this.resourcesPath, 'bundled-drivers', 'dpfp'),
      path.join(this.appRoot, 'bundled-drivers', 'dpfp'),
      'C:\\gym 2.0\\gym hdeleon 2.0',
      'C:\\Program Files\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
      'C:\\Program Files (x86)\\DigitalPersona\\One Touch SDK\\.NET\\Bin',
    ].filter(Boolean);

    for (const dir of candidates) {
      const hasAll = REQUIRED_DLLS.every((dll) => fs.existsSync(path.join(dir, dll)));
      if (hasAll) {
        return { dir, hasAll: true };
      }
    }
    return { dir: candidates[0] || '', hasAll: false };
  }

  checkDllDiagnostics() {
    const resolved = this.resolveBundledDpfpDir();
    const status = {};
    for (const dll of REQUIRED_DLLS) {
      status[dll] = resolved.dir ? fs.existsSync(path.join(resolved.dir, dll)) : false;
    }
    this.state.dllStatus = status;
    if (resolved.dir && resolved.hasAll) {
      this.state.sdkDir = resolved.dir;
    }
    return { ...resolved, status };
  }

  loadManifest() {
    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, 'drivers-manifest.json') : '',
      path.join(this.resourcesPath, 'drivers-manifest.json'),
      path.join(this.appRoot, 'drivers-manifest.json'),
    ].filter(Boolean);

    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          this.manifest = JSON.parse(fs.readFileSync(p, 'utf8'));
          return this.manifest;
        }
      } catch {
        // continue
      }
    }
    return this.manifest;
  }

  loadConfig() {
    try {
      fs.mkdirSync(this.configDir, { recursive: true });
      if (fs.existsSync(this.configFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
        this.config = { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch {
      this.config = { ...DEFAULT_CONFIG };
    }
    return this.config;
  }

  saveConfig(partial = {}) {
    this.config = { ...this.config, ...partial };
    try {
      fs.mkdirSync(this.configDir, { recursive: true });
      fs.writeFileSync(this.configFile, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      this.state.lastError = err.message;
    }
    const profile = (this.manifest.gateProfiles || []).find((p) => p.id === this.config.gateProfile);
    if (profile) {
      this.config.gateCommand = profile.command || '@';
      this.config.baudRate = Number(profile.baudRate) || 9600;
      if (this.residentProc && !this.residentProc.killed) {
        try {
          this.residentProc.stdin.write(`SET_GATE_CMD ${this.config.gateCommand}\n`);
        } catch {
          // ignore
        }
      }
    }
    this.broadcastAll('config', { config: this.config });
    this.emit('state-changed', this.getStatusPayload());
    return this.config;
  }

  queryWbioService() {
    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          '$s = Get-Service -Name WbioSrvc -ErrorAction SilentlyContinue; if ($s) { @{ status = [string]$s.Status; startType = [string]$s.StartType } | ConvertTo-Json -Compress } else { @{ status = "NotInstalled"; startType = "Unknown" } | ConvertTo-Json -Compress }',
        ],
        { windowsHide: true, timeout: 4000 },
        (err, stdout) => {
          if (err || !stdout) {
            this.state.wbioService = { status: 'Unknown', healthy: true };
            resolve(this.state.wbioService);
            return;
          }
          try {
            const parsed = JSON.parse(stdout.trim());
            const status = parsed.status || 'Unknown';
            this.state.wbioService = {
              status,
              startType: parsed.startType || 'Unknown',
              healthy: status === 'Running' || status === 'NotInstalled',
            };
          } catch {
            this.state.wbioService = { status: 'Unknown', healthy: true };
          }
          resolve(this.state.wbioService);
        }
      );
    });
  }

  getResidentScriptPath() {
    const candidates = [
      path.join(__dirname, 'ps', 'resident-hardware.ps1'),
      path.join(this.appRoot, 'src', 'ps', 'resident-hardware.ps1'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return candidates[0];
  }

  startResidentWorker() {
    if (this.skipResident || this.stopping) return;
    if (this.residentProc && !this.residentProc.killed) return;

    const dllCheck = this.checkDllDiagnostics();
    const psScript = this.getResidentScriptPath();
    if (!fs.existsSync(psScript)) {
      this.state.lastError = `No se encontro script residente en ${psScript}`;
      return;
    }

    const args = [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-STA',
      '-File',
      psScript,
      '-SdkDir',
      dllCheck.dir || '',
      '-FallbackSdkDir',
      'C:\\gym 2.0\\gym hdeleon 2.0',
      '-ComPort',
      this.config.comPort || 'AUTO',
      '-BaudRate',
      String(this.config.baudRate || 9600),
      '-GateCommand',
      this.config.gateCommand || '@',
    ];
    if (this.skipReader) {
      args.push('-SkipReader');
    }

    const child = spawn(getPowerShell32Exe(), args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.residentProc = child;
    this.state.residentRunning = true;
    let buf = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const clean = line.trim();
        if (!clean.startsWith('{')) continue;
        try {
          const msg = JSON.parse(clean);
          this.handleResidentMessage(msg);
        } catch {
          // ignore non-json noise
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const txt = chunk.toString('utf8').trim();
      if (txt) {
        this.state.lastError = txt.slice(0, 300);
      }
    });

    child.on('exit', () => {
      if (this.residentProc === child) {
        this.residentProc = null;
      }
      this.state.residentRunning = false;
      this.state.readerConnected = false;
      this.state.serialConnected = false;
      // Fail pending command promises fast
      for (const [reqId, pending] of this.pendingRequests.entries()) {
        clearTimeout(pending.timer);
        pending.resolve({ ok: false, error: 'Proceso residente reiniciandose.' });
        this.pendingRequests.delete(reqId);
      }
      this.broadcastAll('status', this.getStatusPayload());
      this.emit('state-changed', this.getStatusPayload());

      if (!this.stopping) {
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => {
          this.startResidentWorker();
        }, 2500);
      }
    });

    // Warm up printers & port list right after launch
    setTimeout(() => {
      if (this.residentProc === child && !child.killed) {
        this.sendResidentCommand('LIST_PRINTERS', '', 5000).catch(() => {});
        this.sendResidentCommand('SCAN_PORTS', '', 4000).catch(() => {});
      }
    }, 900);
  }

  sendResidentCommand(op, argsStr = '', timeoutMs = 8000) {
    return new Promise((resolve) => {
      if (!this.residentProc || this.residentProc.killed || !this.residentProc.stdin.writable) {
        resolve({ ok: false, error: 'Proceso residente de hardware no disponible.' });
        return;
      }
      const reqId = `r${++this.reqSeq}`;
      const timer = setTimeout(() => {
        this.pendingRequests.delete(reqId);
        resolve({ ok: false, timeout: true, error: `Timeout ejecutando ${op}` });
      }, timeoutMs);

      this.pendingRequests.set(reqId, { resolve, timer });
      try {
        const line = argsStr ? `${op} ${reqId} ${argsStr}\n` : `${op} ${reqId}\n`;
        this.residentProc.stdin.write(line);
      } catch (err) {
        clearTimeout(timer);
        this.pendingRequests.delete(reqId);
        resolve({ ok: false, error: err.message });
      }
    });
  }

  handleResidentMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.reqId && this.pendingRequests.has(msg.reqId)) {
      const pending = this.pendingRequests.get(msg.reqId);
      clearTimeout(pending.timer);
      this.pendingRequests.delete(msg.reqId);
      pending.resolve(msg);
    }

    if (msg.type === 'ready' || msg.type === 'status') {
      const wasConnected = this.state.readerConnected;
      const isNowConnected = Boolean(msg.connected);
      this.state.readerConnected = isNowConnected;
      if (msg.readerLabel) this.state.readerLabel = msg.readerLabel;
      if (typeof msg.sdkLoaded === 'boolean') this.state.sdkLoaded = msg.sdkLoaded;
      if (msg.sdkDir) this.state.sdkDir = msg.sdkDir;
      if (msg.mode) this.listenerMode = msg.mode;
      if (msg.error) this.state.lastError = msg.error;
      else if (msg.connected) this.state.lastError = '';
      if (isNowConnected && !wasConnected) {
        this.loadTemplatesFromSupabase().catch(() => {});
      }
      this.broadcastAll('status', this.getStatusPayload());
      this.emit('state-changed', this.getStatusPayload());
      return;
    }

    if (msg.type === 'serial_status' || msg.type === 'ports_result') {
      this.state.serialConnected = Boolean(msg.connected);
      if (msg.port) this.state.serialPort = msg.port;
      if (msg.baudRate) this.state.baudRate = msg.baudRate;
      if (Array.isArray(msg.availablePorts)) this.state.availablePorts = msg.availablePorts;
      this.state.serialError = msg.error || '';
      this.broadcastAll('status', this.getStatusPayload());
      this.emit('state-changed', this.getStatusPayload());
      return;
    }

    if (msg.type === 'printers_result') {
      this.state.printers = Array.isArray(msg.printers) ? msg.printers : [];
      this.state.defaultPrinter = msg.defaultPrinter || '';
      if (!this.config.selectedPrinter && msg.defaultPrinter) {
        this.config.selectedPrinter = msg.defaultPrinter;
      }
      this.emit('state-changed', this.getStatusPayload());
      return;
    }

    if (msg.type === 'gate_result') {
      if (typeof msg.latencyMs === 'number') this.state.lastGateLatencyMs = msg.latencyMs;
      if (msg.opened) {
        this.state.serialConnected = true;
        this.state.serialError = '';
        this.broadcastAll('gate_opened', {
          ok: true,
          port: msg.port || this.state.serialPort,
          latencyMs: msg.latencyMs ?? 0,
          timestamp: Date.now(),
        });
      }
      this.emit('state-changed', this.getStatusPayload());
      return;
    }

    if (msg.type === 'scan' || msg.type === 'retry' || msg.type === 'error') {
      const evt = {
        ok: msg.ok !== false,
        type: msg.type,
        mode: msg.mode || this.listenerMode,
        sample: msg.sample || null,
        template: msg.template || null,
        progress: typeof msg.progress === 'number' ? msg.progress : 0,
        done: Boolean(msg.done),
        fpHash: msg.fpHash || '',
        message: msg.message || msg.error || '',
        timestamp: Date.now(),
      };
      this.state.lastScan = evt;
      this.broadcastAll('scan', evt);
      this.emit('scan', evt);

      if (msg.type === 'scan') {
        for (const waiter of Array.from(this.scanWaiters)) {
          if (waiter.modeFilter && waiter.modeFilter !== evt.mode) continue;
          if (waiter.requireDone && !evt.done) continue;
          this.scanWaiters.delete(waiter);
          clearTimeout(waiter.timer);
          waiter.resolve(evt);
        }
      }
    }
  }

  setListenerMode(mode = 'verify') {
    const clean = mode === 'enroll' ? 'enroll' : 'verify';
    this.listenerMode = clean;
    if (this.residentProc && !this.residentProc.killed && this.residentProc.stdin.writable) {
      try {
        this.residentProc.stdin.write(`MODE ${clean}\n`);
      } catch {
        // ignore
      }
    }
    this.broadcastAll('mode', { ok: true, mode: clean });
    return clean;
  }

  waitForListenerScan({ modeFilter = '', requireDone = false, timeoutMs = 25000, signal = null } = {}) {
    return new Promise((resolve) => {
      if (signal && signal.aborted) {
        resolve({ ok: false, aborted: true });
        return;
      }
      const waiter = { modeFilter, requireDone, timer: null, resolve: null };
      const cleanup = () => {
        if (waiter.timer) clearTimeout(waiter.timer);
        this.scanWaiters.delete(waiter);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        cleanup();
        resolve({ ok: false, aborted: true, error: 'Operacion cancelada.' });
      };
      waiter.resolve = (payload) => {
        cleanup();
        resolve(payload);
      };
      waiter.timer = setTimeout(() => {
        cleanup();
        resolve({
          ok: false,
          timeout: true,
          code: 'CAPTURE_TIMEOUT',
          error: 'Tiempo de espera agotado esperando huella.',
        });
      }, timeoutMs);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      this.scanWaiters.add(waiter);
    });
  }

  broadcastAll(eventName, data) {
    const jsonLine = JSON.stringify({ event: eventName, type: eventName, ...data });
    for (const res of Array.from(this.sseClients)) {
      try {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {
        this.sseClients.delete(res);
      }
    }
    for (const ws of Array.from(this.wsClients)) {
      if (ws.readyState === 1) {
        try {
          ws.send(jsonLine);
        } catch {
          this.wsClients.delete(ws);
        }
      }
    }
  }

  getDiagnosticsSummary() {
    const issues = [];
    const dllValues = Object.values(this.state.dllStatus || {});
    const missingDlls = REQUIRED_DLLS.filter((dll) => !this.state.dllStatus?.[dll]);
    if (dllValues.length > 0 && missingDlls.length > 0) {
      issues.push({
        code: 'MISSING_DLLS',
        device: 'lector',
        message: `Faltan DLLs de DigitalPersona: ${missingDlls.join(', ')}`,
      });
    }
    if (!this.state.wbioService?.healthy) {
      issues.push({
        code: 'WBIO_STOPPED',
        device: 'lector',
        message: `Servicio biometrico de Windows (WbioSrvc) detenido (${this.state.wbioService?.status}).`,
      });
    }
    if (!this.state.readerConnected) {
      issues.push({
        code: 'READER_DISCONNECTED',
        device: 'lector',
        message: 'Lector U.are.U 4500 no detectado o en espera de reconexion.',
      });
    }
    if (!this.state.serialConnected) {
      issues.push({
        code: 'SERIAL_DISCONNECTED',
        device: 'torniquete',
        message: this.state.serialError
          ? `Torniquete ${this.state.serialPort}: ${this.state.serialError}`
          : `Puerto del torniquete (${this.state.serialPort}) desconectado u ocupado.`,
      });
    }
    return {
      healthy: issues.length === 0,
      issues,
    };
  }

  getStatusPayload() {
    return {
      ok: true,
      service: 'JSO-Hardware-Agent',
      version: this.version,
      mode: this.listenerMode,
      config: this.config,
      hardware: {
        lector: {
          connected: this.state.readerConnected,
          label: this.state.readerLabel,
          modelId: this.config.readerModel,
          sdkLoaded: this.state.sdkLoaded,
          sdkDir: this.state.sdkDir,
          dllStatus: this.state.dllStatus,
          wbioService: this.state.wbioService,
          status: this.state.readerConnected ? 'connected' : 'disconnected',
        },
        torniquete: {
          connected: this.state.serialConnected,
          port: this.state.serialPort || this.config.resolvedComPort || 'COM5',
          baudRate: this.config.baudRate || 9600,
          profile: this.config.gateProfile,
          command: this.config.gateCommand || '@',
          persistent: this.state.serialConnected,
          lastLatencyMs: this.state.lastGateLatencyMs,
          error: this.state.serialError || '',
          status: this.state.serialConnected ? 'connected' : 'disconnected',
        },
        impresora: {
          connected: this.state.printers.length > 0,
          selectedPrinter: this.config.selectedPrinter || this.state.defaultPrinter || '',
          defaultPrinter: this.state.defaultPrinter || '',
          printers: this.state.printers,
        },
      },
      availablePorts: this.state.availablePorts,
      printers: this.state.printers,
      lastGateLatencyMs: this.state.lastGateLatencyMs,
      lastVerifyLatencyMs: this.state.lastVerifyLatencyMs,
      lastScan: this.state.lastScan,
      lastCheckinDisplay: this.state.lastCheckinDisplay,
      lastError: this.state.lastError,
      enrolledTemplatesCount: this.state.enrolledTemplatesCount || this.cachedSupabaseTemplates.length,
      lastTemplateSyncAt: this.state.lastTemplateSyncAt || '',
      lastTemplateSyncError: this.state.lastTemplateSyncError || '',
      diagnostics: this.getDiagnosticsSummary(),
    };
  }

  async openGateFast({ port = '', baudRate = 0 } = {}) {
    const targetPort = port || this.config.comPort || this.state.serialPort || 'COM5';
    const targetBaud = Number(baudRate) || Number(this.config.baudRate) || 9600;
    const res = await this.sendResidentCommand('OPEN_GATE', `${targetPort} ${targetBaud}`, 4000);
    return {
      ok: Boolean(res?.ok && res?.opened),
      opened: Boolean(res?.opened),
      port: res?.port || targetPort,
      latencyMs: typeof res?.latencyMs === 'number' ? res.latencyMs : null,
      persistent: Boolean(res?.persistent),
      message: res?.message || res?.error || 'Pulso enviado.',
      error: res?.ok ? '' : res?.error || 'No se pudo abrir el torniquete.',
    };
  }

  async verifySample({ sample = '', templates = [], openGate = false, port = '' } = {}) {
    const incomingTemplates = Array.isArray(templates) ? templates.filter(Boolean) : [];
    const seenKeys = new Set(
      incomingTemplates.map((t) => `${t?.memberId || t?.id || ''}::${String(t?.template || '').trim()}`)
    );
    const cleanTemplates = [...incomingTemplates];
    for (const cached of this.cachedSupabaseTemplates) {
      const k = `${cached.memberId || ''}::${cached.template}`;
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        cleanTemplates.push(cached);
      }
    }
    const tmpFile = path.join(
      os.tmpdir(),
      `jso-verify-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
    );
    try {
      let useSample = sample;
      if (!useSample) {
        const scan = await this.waitForListenerScan({
          modeFilter: 'verify',
          requireDone: true,
          timeoutMs: 18000,
        });
        if (!scan?.ok || !scan?.sample) {
          return {
            ok: false,
            verified: false,
            matched: false,
            timeout: Boolean(scan?.timeout),
            code: scan?.code || 'CAPTURE_TIMEOUT',
            error: scan?.error || 'Tiempo de espera agotado esperando huella.',
          };
        }
        useSample = scan.sample;
      }

      fs.writeFileSync(
        tmpFile,
        JSON.stringify({
          sample: useSample,
          openGate: Boolean(openGate),
          port: port || this.config.comPort || this.state.serialPort || 'COM5',
          baudRate: this.config.baudRate || 9600,
          command: this.config.gateCommand || '@',
          templates: cleanTemplates,
        }),
        'utf8'
      );

      const res = await this.sendResidentCommand('VERIFY', tmpFile, 8000);
      if (typeof res?.latencyMs === 'number') {
        this.state.lastVerifyLatencyMs = res.latencyMs;
      }
      if (typeof res?.gateLatencyMs === 'number' && res.gateOpened) {
        this.state.lastGateLatencyMs = res.gateLatencyMs;
      }
      if (res?.gateOpened) {
        this.broadcastAll('gate_opened', {
          ok: true,
          port: this.state.serialPort,
          latencyMs: res.gateLatencyMs ?? res.latencyMs ?? 0,
          timestamp: Date.now(),
        });
      }
      return res;
    } finally {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore
      }
    }
  }

  async printTicket(payload = {}) {
    const tmpFile = path.join(
      os.tmpdir(),
      `jso-print-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
    );
    try {
      fs.writeFileSync(
        tmpFile,
        JSON.stringify({
          printerName: payload.printerName || this.config.selectedPrinter || this.state.defaultPrinter || '',
          title: payload.title || 'J$O GYM · TICKET DE RECEPCION',
          lines: Array.isArray(payload.lines) ? payload.lines : [],
        }),
        'utf8'
      );
      return await this.sendResidentCommand('PRINT_TICKET', tmpFile, 12000);
    } finally {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore
      }
    }
  }

  async repairHardware(options = {}) {
    const actions = [];
    // 1. Check / re-verify bundled DLLs
    const dlls = this.checkDllDiagnostics();
    actions.push(`DLLs DPFP verificadas en ${dlls.dir || 'equipo'} (completas: ${dlls.hasAll})`);

    // 2. Release and re-connect serial port
    if (!options.target || options.target === 'all' || options.target === 'torniquete') {
      await this.sendResidentCommand('PORT_RELEASE', '', 3000);
      await new Promise((r) => setTimeout(r, 250));
      const portRes = await this.sendResidentCommand(
        'PORT_CONNECT',
        `${this.config.comPort || 'AUTO'} ${this.config.baudRate || 9600}`,
        5000
      );
      actions.push(
        portRes?.connected
          ? `Puerto serial reconectado (${portRes.port})`
          : `Puerto serial (${portRes?.error || 'sin adaptador CH340 conectado'})`
      );
    }

    // 3. Cerrar procesos heredados conflictivos, reiniciar DpHostW/WbioSrvc y reiniciar listener DPFP residente
    if (!options.target || options.target === 'all' || options.target === 'lector') {
      const svcMsg = await new Promise((resolve) => {
        execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            '$me=$PID; $kws=@("gimnasio","gym hdeleon","gymhdeleon","zkfinger","dpfpdemo","biometrico"); Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $me -and $_.ProcessName -ne "JSO-Recepcion" -and ($kws | Where-Object { $_.ProcessName -like ("*"+$_+"*") }).Count -gt 0 } | ForEach-Object { try { $_.Kill() } catch {} }; cmd /c "net stop DpHostW /y >nul 2>&1 & net start DpHostW >nul 2>&1"; try { Restart-Service -Name WbioSrvc -Force -ErrorAction Stop; "DpHostW y WbioSrvc reiniciados" } catch { $_.Exception.Message }',
          ],
          { windowsHide: true, timeout: 9000 },
          (_err, stdout) => resolve((stdout || '').trim())
        );
      });
      actions.push(`Servicios biométricos: ${svcMsg || 'verificados'}`);
      await this.queryWbioService();

      if (this.residentProc && !this.residentProc.killed) {
        try {
          this.residentProc.stdin.write('STOP\n');
          this.residentProc.kill();
        } catch {
          // ignore
        }
        this.residentProc = null;
      }
      if (!this.skipResident) {
        this.startResidentWorker();
        actions.push('Proceso biometrico residente reiniciado.');
      }
    }

    this.emit('state-changed', this.getStatusPayload());
    return {
      ok: true,
      actions,
      status: this.getStatusPayload(),
    };
  }

  async start() {
    this.stopping = false;
    this.loadManifest();
    this.loadConfig();
    this.checkDllDiagnostics();
    await this.queryWbioService();

    this.httpServer = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        });
        res.end();
        return;
      }

      const urlObj = new URL(req.url || '/', `http://localhost:${this.port}`);
      const route = urlObj.pathname.replace(/\/+$/, '') || '/';

      if (req.method === 'GET' && ['/status', '/api/status', '/health'].includes(route)) {
        sendJson(res, 200, this.getStatusPayload());
        return;
      }

      if (req.method === 'GET' && route === '/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Private-Network': 'true',
        });
        this.sseClients.add(res);
        res.write(`event: status\ndata: ${JSON.stringify(this.getStatusPayload())}\n\n`);
        const hb = setInterval(() => {
          if (!res.writableEnded) res.write(': keepalive\n\n');
        }, 15000);
        req.on('close', () => {
          clearInterval(hb);
          this.sseClients.delete(res);
        });
        return;
      }

      if (req.method === 'GET' && route === '/next-scan') {
        const modeFilter = urlObj.searchParams.get('mode') || '';
        const timeoutMs = Math.min(30000, Math.max(200, Number(urlObj.searchParams.get('timeoutMs')) || 22000));
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        const scan = await this.waitForListenerScan({
          modeFilter,
          requireDone: modeFilter === 'enroll',
          timeoutMs,
          signal: ac.signal,
        });
        if (!res.writableEnded) sendJson(res, 200, scan);
        return;
      }

      if (req.method === 'GET' && route === '/config') {
        sendJson(res, 200, { ok: true, config: this.config });
        return;
      }

      if (req.method === 'POST' && route === '/config') {
        const body = await readJsonBody(req);
        const updated = this.saveConfig(body);
        if (body.comPort || body.baudRate) {
          await this.sendResidentCommand(
            'PORT_CONNECT',
            `${updated.comPort || 'AUTO'} ${updated.baudRate || 9600}`,
            5000
          );
        }
        sendJson(res, 200, { ok: true, config: updated, status: this.getStatusPayload() });
        return;
      }

      if (req.method === 'GET' && route === '/manifest') {
        sendJson(res, 200, { ok: true, manifest: this.manifest });
        return;
      }

      if (req.method === 'POST' && route === '/scan-ports') {
        const out = await this.sendResidentCommand('SCAN_PORTS', '', 4000);
        sendJson(res, 200, { ok: true, availablePorts: this.state.availablePorts, ...out });
        return;
      }

      if (req.method === 'POST' && route === '/scan-printers') {
        const out = await this.sendResidentCommand('LIST_PRINTERS', '', 5000);
        sendJson(res, 200, { ok: true, printers: this.state.printers, defaultPrinter: this.state.defaultPrinter, ...out });
        return;
      }

      if (req.method === 'POST' && route === '/listener-mode') {
        const body = await readJsonBody(req);
        const mode = this.setListenerMode(body?.mode === 'enroll' ? 'enroll' : 'verify');
        sendJson(res, 200, { ok: true, mode });
        return;
      }

      if (req.method === 'POST' && ['/open-gate', '/api/open-gate'].includes(route)) {
        const body = await readJsonBody(req);
        const out = await this.openGateFast({ port: body?.port, baudRate: body?.baudRate });
        sendJson(res, out.ok ? 200 : 500, { ...out, hardware: this.getStatusPayload().hardware });
        return;
      }

      if (
        req.method === 'POST' &&
        [
          '/capture-fingerprint',
          '/fingerprint',
          '/scan',
          '/read-fingerprint',
          '/api/capture-fingerprint',
          '/capture-sample',
        ].includes(route)
      ) {
        if (this.hardwareBusy) {
          sendJson(res, 409, { ok: false, error: 'El lector ya esta ocupado en otra captura.' });
          return;
        }
        this.hardwareBusy = true;
        const isSampleOnly = route.includes('sample');
        const ac = new AbortController();
        req.on('close', () => ac.abort());
        try {
          this.setListenerMode(isSampleOnly ? 'verify' : 'enroll');
          const scan = await this.waitForListenerScan({
            modeFilter: isSampleOnly ? 'verify' : 'enroll',
            requireDone: !isSampleOnly,
            timeoutMs: 25000,
            signal: ac.signal,
          });
          this.setListenerMode('verify');
          const tpl = isSampleOnly ? scan?.sample : scan?.template;
          if (!res.writableEnded) {
            if (scan?.ok && tpl) {
              sendJson(res, 200, {
                ok: true,
                template: tpl,
                sample: scan.sample || tpl,
                huellaId: `FP-${Date.now().toString().slice(-6)}`,
                fpHash: scan.fpHash || '',
                format: isSampleOnly ? 'DPFP_FEATURESET' : 'DPFP_TEMPLATE',
                message: 'Huella capturada correctamente.',
              });
            } else {
              sendJson(res, 400, {
                ok: false,
                timeout: Boolean(scan?.timeout),
                error: scan?.error || 'No se pudo capturar la huella.',
              });
            }
          }
        } finally {
          this.setListenerMode('verify');
          this.hardwareBusy = false;
        }
        return;
      }

      if (
        req.method === 'POST' &&
        ['/verify-fingerprint', '/verify', '/api/verify-fingerprint', '/api/verify'].includes(route)
      ) {
        const body = await readJsonBody(req);
        const out = await this.verifySample(body || {});
        sendJson(res, out?.ok ? 200 : 400, {
          ok: Boolean(out?.ok),
          verified: Boolean(out?.verified),
          matched: Boolean(out?.matched),
          allowed: out?.allowed !== false,
          timeout: Boolean(out?.timeout),
          code: out?.code || '',
          matchedId: out?.matchedId || out?.memberId || '',
          memberId: out?.memberId || out?.matchedId || '',
          huellaId: out?.huellaId || '',
          matchedIndex: typeof out?.matchedIndex === 'number' ? out.matchedIndex : -1,
          fpHash: out?.fpHash || '',
          gateOpened: Boolean(out?.gateOpened),
          latencyMs: out?.latencyMs ?? null,
          error: out?.ok ? undefined : out?.error || 'Error al verificar huella.',
        });
        return;
      }

      if (req.method === 'POST' && ['/print-ticket', '/api/print-ticket'].includes(route)) {
        const body = await readJsonBody(req);
        const out = await this.printTicket(body || {});
        sendJson(res, out?.ok ? 200 : 500, out);
        return;
      }

      if (req.method === 'POST' && route === '/checkin-display') {
        const body = await readJsonBody(req);
        const payload = {
          memberId: body?.memberId || '',
          nombre: body?.nombre || 'Socio',
          foto: body?.foto || '',
          plan: body?.plan || 'Mensualidad',
          diasRestantes: body?.diasRestantes ?? 0,
          status: body?.status || 'granted',
          motivo: body?.motivo || '',
          timestamp: body?.timestamp || Date.now(),
        };
        this.state.lastCheckinDisplay = payload;
        this.broadcastAll('checkin_display', { payload });
        sendJson(res, 200, { ok: true, payload });
        return;
      }

      if (req.method === 'POST' && ['/sync-templates', '/api/sync-templates', '/reload-templates'].includes(route)) {
        const syncRes = await this.loadTemplatesFromSupabase();
        sendJson(res, syncRes.ok ? 200 : 500, {
          ok: syncRes.ok,
          count: syncRes.count,
          enrolledTemplatesCount: syncRes.count,
          error: syncRes.error || '',
          status: this.getStatusPayload(),
        });
        return;
      }

      if (req.method === 'POST' && ['/repair', '/release-reader', '/api/release-reader'].includes(route)) {
        const body = await readJsonBody(req);
        const out = await this.repairHardware(body || {});
        sendJson(res, 200, out);
        return;
      }

      sendJson(res, 404, { ok: false, error: `Ruta no encontrada: ${route}` });
    });

    this.wss = new WebSocketServer({ server: this.httpServer });
    this.wss.on('error', (err) => {
      if (err?.code === 'EADDRINUSE') {
        this.state.lastError = `Puerto ${this.port} ya está siendo atendido por otra instancia.`;
        return;
      }
      this.state.lastError = err?.message || 'Error WebSocket';
    });
    this.wss.on('connection', (ws) => {
      this.wsClients.add(ws);
      ws.send(JSON.stringify({ event: 'hello', type: 'hello', status: this.getStatusPayload() }));
      ws.on('message', async (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8'));
          if (msg.type === 'OPEN_GATE') {
            const out = await this.openGateFast(msg);
            ws.send(JSON.stringify({ type: 'gate_result', ...out }));
          } else if (msg.type === 'CAPTURE_MODE') {
            const mode = this.setListenerMode(msg.mode);
            ws.send(JSON.stringify({ type: 'mode', mode }));
          } else if (msg.type === 'CHECKIN_DISPLAY' && msg.payload) {
            this.state.lastCheckinDisplay = msg.payload;
            this.broadcastAll('checkin_display', { payload: msg.payload });
          } else if (msg.type === 'VERIFY') {
            const out = await this.verifySample(msg);
            ws.send(JSON.stringify({ type: 'verify_result', reqId: msg.reqId, ...out }));
          }
        } catch {
          // ignore malformed ws json
        }
      });
      ws.on('close', () => this.wsClients.delete(ws));
    });

    this.httpServer.on('error', (err) => {
      if (err?.code === 'EADDRINUSE') {
        this.state.lastError = `Puerto ${this.port} en uso por otra instancia de J$O Hardware Agent.`;
        return;
      }
      this.state.lastError = err?.message || 'Error del servidor HTTP local';
    });

    const listenOk = await new Promise((resolve) => {
      const onBootError = (err) => {
        if (err?.code === 'EADDRINUSE') {
          this.state.lastError = `Puerto ${this.port} ocupado (EADDRINUSE). Usando instancia activa.`;
          resolve(false);
          return;
        }
        this.state.lastError = err?.message || 'Error al iniciar servidor HTTP';
        resolve(false);
      };
      this.httpServer.once('error', onBootError);
      this.httpServer.listen(this.port, this.host, () => {
        this.httpServer.removeListener('error', onBootError);
        resolve(true);
      });
    });

    if (listenOk) {
      await this.loadTemplatesFromSupabase();
      this.startResidentWorker();
    }
    return this.getStatusPayload();
  }

  async stop() {
    this.stopping = true;
    clearTimeout(this.restartTimer);
    if (this.residentProc && !this.residentProc.killed) {
      try {
        this.residentProc.stdin.write('STOP\n');
        this.residentProc.kill();
      } catch {
        // ignore
      }
      this.residentProc = null;
    }
    for (const ws of Array.from(this.wsClients)) {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    }
    for (const res of Array.from(this.sseClients)) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    if (this.wss) {
      await new Promise((r) => this.wss.close(() => r()));
    }
    if (this.httpServer) {
      try {
        this.httpServer.closeAllConnections?.();
      } catch {
        // ignore
      }
      await new Promise((r) => this.httpServer.close(() => r()));
    }
  }
}

module.exports = {
  JsoBridgeEngine,
  REQUIRED_DLLS,
  DEFAULT_CONFIG,
};
