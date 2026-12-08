'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nspire', {
  platform: process.platform,
  call: (cmd, args) => ipcRenderer.invoke('bridge', cmd, args),
  // Meldungen „Rechner verbunden / getrennt“
  onCalc: cb => ipcRenderer.on('calc', (_e, status) => cb(status)),
  // Fortschritt beim Tippen einer Formel
  onTyping: cb => ipcRenderer.on('typing', (_e, p) => cb(p)),
  // Befehl aus der Menüleiste von macOS
  onMenu: cb => ipcRenderer.on('menu', (_e, m) => cb(m)),
  // Pfad einer aus dem Finder/Explorer hineingezogenen Datei
  pathForFile: file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } }
});
