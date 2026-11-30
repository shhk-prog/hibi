'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('hibi', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  chooseRoot: () => ipcRenderer.invoke('settings:chooseRoot'),
  revealRoot: () => ipcRenderer.invoke('settings:reveal'),
  list: () => ipcRenderer.invoke('entries:list'),
  save: (entry) => ipcRenderer.invoke('entries:save', entry),
  remove: (rel) => ipcRenderer.invoke('entries:delete', rel),
  reveal: (rel) => ipcRenderer.invoke('entries:reveal', rel),
  choosePhotos: () => ipcRenderer.invoke('photos:choose'),
  importPhotos: (paths, date) => ipcRenderer.invoke('photos:import', paths, date),
  pathForFile: (file) => webUtils.getPathForFile(file),
  notionScan: () => ipcRenderer.invoke('notion:scan'),
  notionImport: (groups) => ipcRenderer.invoke('notion:import', groups),
  onNotionProgress: (cb) => ipcRenderer.on('notion:progress', (_e, n, t) => cb(n, t)),
  onVaultChanged: (cb) => ipcRenderer.on('vault-changed', () => cb()),
});
