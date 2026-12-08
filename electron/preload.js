'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nspire', {
  platform: process.platform,
  call: (cmd, args) => ipcRenderer.invoke('bridge', cmd, args),
  // Pfad einer aus dem Finder/Explorer hineingezogenen Datei
  pathForFile: file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } }
});
