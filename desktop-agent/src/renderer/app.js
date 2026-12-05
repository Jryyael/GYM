'use strict';

let currentStatus = null;
let currentManifest = null;
let lastScanKeyAt = 0;
let scanBufferStartedAt = 0;

const el = (id) => document.getElementById(id);

function setPill(node, ok, okText, badText) {
  if (!node) return;
  node.className = `pill ${ok ? 'pill-ok' : 'pill-danger'}`;
  node.textContent = ok ? okText : badText;
}

function renderStatus(st) {
  if (!st) return;
  currentStatus = st;

  // Banner rojo con botón Solucionar ahora
  const banner = el('alertBanner');
  const alertList = el('alertList');
  const issues = st.diagnostics?.issues || [];
  if (issues.length > 0) {
    alertList.innerHTML = issues
      .map((i) => `<li><strong>${i.device.toUpperCase()}:</strong> ${i.message}</li>`)
      .join('');
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  // Tarjeta Lector
  const lector = st.hardware?.lector || {};
  setPill(el('lectorBadge'), Boolean(lector.connected), 'Conectado ✓', 'Desconectado');
  el('lectorLabel').textContent = lector.label || 'DigitalPersona U.are.U 4500';
  el('wbioStatus').textContent = `${lector.wbioService?.status || 'Unknown'} (${
    lector.wbioService?.healthy ? 'OK' : 'Requiere reinicio'
  })`;
  el('sdkDirText').textContent = `Ruta SDK activa: ${lector.sdkDir || 'No detectada'}`;

  const dllStatus = lector.dllStatus || {};
  el('dllBadges').innerHTML = Object.keys(dllStatus)
    .map(
      (dll) =>
        `<span class="dll-chip ${dllStatus[dll] ? 'dll-ok' : 'dll-bad'}">${dll.replace(
          '.dll',
          ''
        )} ${dllStatus[dll] ? '✓' : '✗'}</span>`
    )
    .join('');

  if (lector.modelId && el('readerModelSelect').value !== lector.modelId) {
    el('readerModelSelect').value = lector.modelId;
  }

  // Tarjeta Torniquete
  const gate = st.hardware?.torniquete || {};
  setPill(el('gateBadge'), Boolean(gate.connected), 'Conectado ✓', 'Desconectado');
  el('activePortLabel').textContent = `${gate.port || 'COM5'} · ${gate.baudRate || 9600} bps (${
    gate.persistent ? 'Abierto en memoria' : 'Sin abrir'
  })`;
  el('gateLatencyLabel').textContent =
    typeof gate.lastLatencyMs === 'number' ? `${gate.lastLatencyMs} ms` : 'Sin probar';

  const portSelect = el('comPortSelect');
  const ports = Array.isArray(st.availablePorts) ? st.availablePorts : [];
  const existingVal = st.config?.comPort || 'AUTO';
  const portOpts = [`<option value="AUTO">Auto-detectar CH340 (${gate.port || 'COM5'})</option>`];
  for (const p of ports) {
    portOpts.push(
      `<option value="${p.port}">${p.port} — ${p.description}${p.isCh340 ? ' [CH340]' : ''}</option>`
    );
  }
  if (existingVal !== 'AUTO' && !ports.some((p) => p.port === existingVal)) {
    portOpts.push(`<option value="${existingVal}">${existingVal} (Configurado)</option>`);
  }
  portSelect.innerHTML = portOpts.join('');
  portSelect.value = existingVal;

  if (st.config?.gateProfile && el('gateProfileSelect').value !== st.config.gateProfile) {
    el('gateProfileSelect').value = st.config.gateProfile;
  }

  // Tarjeta Impresora
  const imp = st.hardware?.impresora || {};
  const printers = Array.isArray(imp.printers) ? imp.printers : [];
  setPill(
    el('printerBadge'),
    printers.length > 0,
    `${printers.length} detectada(s)`,
    'Sin impresoras'
  );
  const printerSelect = el('printerSelect');
  printerSelect.innerHTML =
    printers.length > 0
      ? printers.map((p) => `<option value="${p}">${p}</option>`).join('')
      : '<option value="">Sin impresoras instaladas</option>';
  if (imp.selectedPrinter && printers.includes(imp.selectedPrinter)) {
    printerSelect.value = imp.selectedPrinter;
  }
}

function populateManifestOptions(manifest) {
  currentManifest = manifest || {};
  const readers = currentManifest.readers || [];
  el('readerModelSelect').innerHTML = readers
    .map((r) => `<option value="${r.id}">${r.label}</option>`)
    .join('');
  const profiles = currentManifest.gateProfiles || [];
  el('gateProfileSelect').innerHTML = profiles
    .map((p) => `<option value="${p.id}">${p.label}</option>`)
    .join('');
}

function showRepairToast(msg, isError = false) {
  const box = el('repairLog');
  box.textContent = msg;
  box.style.background = isError ? '#fef2f2' : '#ecfdf5';
  box.style.borderColor = isError ? '#ef4444' : '#10b981';
  box.style.color = isError ? '#991b1b' : '#065f46';
  box.classList.remove('hidden');
}

function connectWebSocket() {
  const badge = el('wsBadge');
  try {
    const ws = new WebSocket('ws://localhost:5000');
    ws.onopen = () => {
      badge.className = 'pill pill-ok';
      badge.textContent = 'WS ws://localhost:5000 ✓';
    };
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'hello' && msg.status) renderStatus(msg.status);
        else if (msg.type === 'status') renderStatus(msg);
        else if (msg.type === 'scan') {
          el('fpFeedback').textContent =
            msg.type === 'retry'
              ? msg.message
              : `Huella detectada (${msg.mode}) · Hash ${String(msg.fpHash || '').slice(0, 12)} ✓`;
        } else if (msg.type === 'gate_opened') {
          el('gateLatencyLabel').textContent = `${msg.latencyMs ?? 0} ms`;
          el('gateFeedback').textContent = `Pulso '@' enviado por ${msg.port} en ${msg.latencyMs ?? 0} ms ✓`;
        }
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      badge.className = 'pill pill-danger';
      badge.textContent = 'WS Reconectando...';
      setTimeout(connectWebSocket, 2500);
    };
  } catch {
    badge.className = 'pill pill-danger';
    badge.textContent = 'WS Sin conexión';
  }
}

async function init() {
  const manifest = await window.jsoDesktop.getManifest();
  populateManifestOptions(manifest);
  const st = await window.jsoDesktop.getStatus();
  renderStatus(st);
  connectWebSocket();

  window.jsoDesktop.onStateChanged((nextSt) => renderStatus(nextSt));
  window.jsoDesktop.onScan((scanEvt) => {
    if (scanEvt?.type === 'scan') {
      el('fpFeedback').textContent = `Lectura viva OK (${scanEvt.mode}) · ${String(
        scanEvt.fpHash || ''
      ).slice(0, 12)} ✓`;
    } else if (scanEvt?.message) {
      el('fpFeedback').textContent = scanEvt.message;
    }
  });

  el('btnRefreshAll').addEventListener('click', async () => {
    const next = await window.jsoDesktop.getStatus();
    renderStatus(next);
  });

  el('btnMinimizeTray').addEventListener('click', () => window.jsoDesktop.minimizeToTray());

  el('btnFixNow').addEventListener('click', async () => {
    el('btnFixNow').disabled = true;
    showRepairToast('Ejecutando reparación automática (WbioSrvc + puertos COM + DLLs)...');
    try {
      const res = await window.jsoDesktop.repairHardware({ target: 'all' });
      renderStatus(res.status);
      showRepairToast((res.actions || []).join(' · '));
    } catch (err) {
      showRepairToast(`Error al reparar: ${err.message}`, true);
    } finally {
      el('btnFixNow').disabled = false;
    }
  });

  el('readerModelSelect').addEventListener('change', async (e) => {
    const next = await window.jsoDesktop.saveConfig({ readerModel: e.target.value });
    renderStatus(next);
  });

  el('btnTestCapture').addEventListener('click', async () => {
    el('fpFeedback').textContent = 'Coloca tu dedo en el lector U.are.U 4500 ahora...';
    await window.jsoDesktop.setCaptureMode('verify');
  });

  el('btnRepairReader').addEventListener('click', async () => {
    el('btnRepairReader').disabled = true;
    try {
      const res = await window.jsoDesktop.repairHardware({ target: 'lector' });
      renderStatus(res.status);
      el('fpFeedback').textContent = (res.actions || []).join(' · ');
      const readerCfg = (currentManifest?.readers || []).find(
        (r) => r.id === el('readerModelSelect').value
      );
      if (!res.status?.hardware?.lector?.sdkLoaded && readerCfg?.driverDownloadUrl) {
        await window.jsoDesktop.openExternal(readerCfg.driverDownloadUrl);
      }
    } finally {
      el('btnRepairReader').disabled = false;
    }
  });

  el('btnScanPorts').addEventListener('click', async () => {
    await window.jsoDesktop.scanPorts();
    const stNow = await window.jsoDesktop.getStatus();
    renderStatus(stNow);
  });

  el('btnSaveGateCfg').addEventListener('click', async () => {
    const next = await window.jsoDesktop.saveConfig({
      comPort: el('comPortSelect').value,
      gateProfile: el('gateProfileSelect').value,
    });
    renderStatus(next);
    el('gateFeedback').textContent = 'Configuración guardada en config.json y puerto reasignado ✓';
  });

  el('btnOpenGate').addEventListener('click', async () => {
    el('btnOpenGate').disabled = true;
    try {
      const res = await window.jsoDesktop.openGate({
        port: el('comPortSelect').value,
      });
      el('gateFeedback').textContent = res.ok
        ? `${res.message} (${res.latencyMs ?? 0} ms)`
        : res.error || 'Error abriendo torniquete.';
      if (typeof res.latencyMs === 'number') {
        el('gateLatencyLabel').textContent = `${res.latencyMs} ms`;
      }
    } finally {
      el('btnOpenGate').disabled = false;
    }
  });

  el('btnScanPrinters').addEventListener('click', async () => {
    await window.jsoDesktop.scanPrinters();
    const stNow = await window.jsoDesktop.getStatus();
    renderStatus(stNow);
  });

  el('btnSavePrinter').addEventListener('click', async () => {
    const next = await window.jsoDesktop.saveConfig({
      selectedPrinter: el('printerSelect').value,
    });
    renderStatus(next);
    el('printerFeedback').textContent = `Impresora predeterminada guardada: ${
      el('printerSelect').value || 'Predeterminada Windows'
    } ✓`;
  });

  el('btnPrintTest').addEventListener('click', async () => {
    el('btnPrintTest').disabled = true;
    try {
      const res = await window.jsoDesktop.printTicket({
        printerName: el('printerSelect').value,
      });
      el('printerFeedback').textContent = res.ok
        ? 'Ticket de prueba enviado correctamente ✓'
        : `Error de impresión: ${res.error || 'desconocido'}`;
    } finally {
      el('btnPrintTest').disabled = false;
    }
  });

  // Pistola Escáner USB (velocidad HID + sufijo Enter)
  const scanInp = el('scannerInput');
  scanInp.addEventListener('keydown', (evt) => {
    const now = performance.now();
    if (!scanInp.value) scanBufferStartedAt = now;
    lastScanKeyAt = now;

    if (evt.key === 'Enter') {
      evt.preventDefault();
      const code = scanInp.value.trim();
      const elapsed = Math.round(now - (scanBufferStartedAt || now));
      if (code) {
        setPill(el('scannerBadge'), true, 'Escáner OK (Enter ✓)', 'Sin lectura');
        el('scannerFeedback').textContent = `Código leído: "${code}" (${code.length} chars en ${elapsed} ms) · Sufijo Enter detectado ✓`;
        scanInp.value = '';
      } else {
        el('scannerFeedback').textContent = 'Enter detectado sin código de barras previo.';
      }
    }
  });

  el('btnFocusScanner').addEventListener('click', () => scanInp.focus());
  el('btnClearScanner').addEventListener('click', () => {
    scanInp.value = '';
    el('scannerFeedback').textContent =
      'Campo limpiado. Apunta la pistola y escanea un código de barras.';
  });
}

init();
