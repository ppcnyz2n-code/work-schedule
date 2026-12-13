// Runs in a sandboxed preload: only a small, explicit API is exposed.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('planner', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  hide: () => ipcRenderer.invoke('window:hide'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:setAlwaysOnTop', Boolean(flag)),
  getAlwaysOnTop: () => ipcRenderer.invoke('window:getAlwaysOnTop'),
  // Fires when the pin changes from anywhere (📌 or the tray). Returns an unsubscribe.
  onAlwaysOnTopChanged: (callback) => {
    const listener = (_event, on) => callback(on === true)
    ipcRenderer.on('window:alwaysOnTopChanged', listener)
    return () => ipcRenderer.removeListener('window:alwaysOnTopChanged', listener)
  },

  // A reminder notification was clicked: show that plan's day. Returns an unsubscribe.
  onOpenDay: (callback) => {
    const listener = (_event, day) => {
      if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) callback(day)
    }
    ipcRenderer.on('planner:openDay', listener)
    return () => ipcRenderer.removeListener('planner:openDay', listener)
  },

  load: () => ipcRenderer.invoke('planner:load'),
  save: (data) => ipcRenderer.invoke('planner:save', data),
  saveSync: (data) => ipcRenderer.sendSync('planner:saveSync', data),
})
