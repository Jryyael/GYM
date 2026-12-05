'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jsoDesktop', {
  getStatus: () => ipcRenderer.invoke('jso:get-status'),
  getManifest: () => ipcRenderer.invoke('jso:get-manifest'),
  saveConfig: (partial) => ipcRenderer.invoke('jso:save-config', partial),
  openGate: (opts) => ipcRenderer.invoke('jso:open-gate', opts),
  scanPorts: () => ipcRenderer.invoke('jso:scan-ports'),
  scanPrinters: () => ipcRenderer.invoke('jso:scan-printers'),
  printTicket: (opts) => ipcRenderer.invoke('jso:print-ticket', opts),
  setCaptureMode: (mode) => ipcRenderer.invoke('jso:set-mode', mode),
  repairHardware: (opts) => ipcRenderer.invoke('jso:repair', opts),
  openExternal: (url) => ipcRenderer.invoke('jso:open-external', url),
  minimizeToTray: () => ipcRenderer.invoke('jso:minimize-tray'),
  onStateChanged: (cb) => {
    const handler = (_evt, payload) => cb(payload);
    ipcRenderer.on('jso:state-changed', handler);
    return () => ipcRenderer.removeListener('jso:state-changed', handler);
  },
  onScan: (cb) => {
    const handler = (_evt, payload) => cb(payload);
    ipcRenderer.on('jso:scan', handler);
    return () => ipcRenderer.removeListener('jso:scan', handler);
  },
});
