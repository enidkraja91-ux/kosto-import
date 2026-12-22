const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kosto', {
  list: () => ipcRenderer.invoke('reg:list'),
  load: k => ipcRenderer.invoke('reg:load', k),
  save: (k, json) => ipcRenderer.invoke('reg:save', k, json),
  del: k => ipcRenderer.invoke('reg:del', k),
  info: () => ipcRenderer.invoke('app:info'),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  openData: () => ipcRenderer.invoke('app:openData'),
  chooseData: () => ipcRenderer.invoke('app:chooseData'),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  onUpdate: cb => ipcRenderer.on('update-ready', (e, d) => cb(d)),
  onShellUpdate: cb => ipcRenderer.on('update-shell', (e, d) => cb(d)),
});
