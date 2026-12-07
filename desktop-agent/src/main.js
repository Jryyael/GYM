'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage } = require('electron');
const { JsoBridgeEngine } = require('./bridgeEngine');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let engine = null;

function resolveIconPath() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'build', 'icon.png') : '',
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

function createWindow() {
  const iconPath = resolveIconPath();
  mainWindow = new BrowserWindow({
    width: 1020,
    height: 780,
    minWidth: 820,
    minHeight: 640,
    title: 'JSO Hardware Agent · Centro de Diagnóstico y Control',
    icon: iconPath || undefined,
    backgroundColor: '#f5f5f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const iconPath = resolveIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('JSO Hardware Agent (http://localhost:5000)');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Abrir Panel JSO Hardware Agent',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Abrir Torniquete (Test instantáneo)',
      click: async () => {
        if (engine) await engine.openGateFast();
      },
    },
    { type: 'separator' },
    {
      label: 'Reparar / Reconectar Hardware',
      click: async () => {
        if (engine) await engine.repairHardware({ target: 'all' });
      },
    },
    { type: 'separator' },
    {
      label: 'Salir por completo',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function bootstrapElectronAgent() {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    app.exit(0);
    return;
  }

  process.on('uncaughtException', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.warn('[JSO Hardware Agent] Puerto en uso; omitiendo apertura duplicada:', err.message);
      return;
    }
    console.error('[JSO Hardware Agent] uncaughtException:', err);
  });

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    if (app.isPackaged) {
      try {
        app.setLoginItemSettings({
          openAtLogin: true,
          path: process.execPath,
        });
      } catch {
        // ignore if restricted
      }
    }

    engine = new JsoBridgeEngine({
      port: Number(process.env.PORT) || 5000,
      configDir: app.getPath('userData'),
      resourcesPath: process.resourcesPath || path.resolve(__dirname, '..'),
      appRoot: path.resolve(__dirname, '..'),
    });

    engine.on('state-changed', (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('jso:state-changed', payload);
      }
    });
    engine.on('scan', (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('jso:scan', payload);
      }
    });

    try {
      await engine.start();
    } catch (err) {
      console.error('[JSO Hardware Agent] Error iniciando puente:', err.message);
    }

    ipcMain.handle('jso:get-status', () => engine.getStatusPayload());
    ipcMain.handle('jso:get-manifest', () => engine.manifest);
    ipcMain.handle('jso:save-config', async (_e, partial) => {
      const cfg = engine.saveConfig(partial || {});
      if (partial?.comPort || partial?.baudRate) {
        await engine.sendResidentCommand(
          'PORT_CONNECT',
          `${cfg.comPort || 'AUTO'} ${cfg.baudRate || 9600}`,
          5000
        );
      }
      if (typeof partial?.autoStartWithWindows === 'boolean' && app.isPackaged) {
        try {
          app.setLoginItemSettings({
            openAtLogin: partial.autoStartWithWindows,
            path: process.execPath,
          });
        } catch {
          // ignore
        }
      }
      return engine.getStatusPayload();
    });
    ipcMain.handle('jso:open-gate', (_e, opts) => engine.openGateFast(opts || {}));
    ipcMain.handle('jso:scan-ports', () => engine.sendResidentCommand('SCAN_PORTS', '', 4000));
    ipcMain.handle('jso:scan-printers', () => engine.sendResidentCommand('LIST_PRINTERS', '', 5000));
    ipcMain.handle('jso:print-ticket', (_e, opts) => engine.printTicket(opts || {}));
    ipcMain.handle('jso:set-mode', (_e, mode) => engine.setListenerMode(mode));
    ipcMain.handle('jso:repair', (_e, opts) => engine.repairHardware(opts || {}));
    ipcMain.handle('jso:open-external', (_e, url) => shell.openExternal(url));
    ipcMain.handle('jso:minimize-tray', () => {
      if (mainWindow) mainWindow.hide();
    });

    createWindow();
    createTray();
  });

  app.on('before-quit', async () => {
    isQuitting = true;
    if (engine) {
      await engine.stop().catch(() => {});
    }
  });
}

bootstrapElectronAgent();
