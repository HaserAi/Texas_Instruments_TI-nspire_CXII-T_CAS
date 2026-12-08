'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nspire', {
  platform: process.platform,
  call: (cmd, args) => ipcRenderer.invoke('bridge', cmd, args),
  // Meldungen „Rechner verbunden / getrennt“
  onCalc: cb => ipcRenderer.on('calc', (_e, status) => cb(status)),
  // Pfad einer aus dem Finder/Explorer hineingezogenen Datei
  pathForFile: file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } }
});
