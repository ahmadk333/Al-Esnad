const { contextBridge, ipcRenderer } = require('electron');

// Expose minimal, safe desktop metadata and in-app updater controls.
contextBridge.exposeInMainWorld('alEsnadDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('updater:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  savePdf: (options) => ipcRenderer.invoke('print:save-pdf', options),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },
});
