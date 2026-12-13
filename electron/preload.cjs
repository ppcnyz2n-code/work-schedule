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

  // Data: main holds it. load() → { data, readOnly, rev }. A window sends only
  // what it changed: { patch, base } (see src/shared/patch.js). Main answers
  // { rev, patch } with what it now holds, and announces the same to the other
  // windows through onChanged (which returns an unsubscribe).
  // applyChangesSync returns that answer, or null if the save failed.
  load: () => ipcRenderer.invoke('planner:load'),
  applyChanges: (change) => ipcRenderer.invoke('planner:applyChanges', change),
  applyChangesSync: (change) => ipcRenderer.sendSync('planner:applyChangesSync', change),
  onChanged: (callback) => {
    const listener = (_event, message) => {
      if (message && typeof message === 'object') callback(message)
    }
    ipcRenderer.on('planner:changed', listener)
    return () => ipcRenderer.removeListener('planner:changed', listener)
  },

  // The selected day, shared by every window and never saved.
  getSelectedDay: () => ipcRenderer.invoke('planner:getSelectedDay'),
  setSelectedDay: (day) => ipcRenderer.send('planner:setSelectedDay', String(day)),
  onSelectedDay: (callback) => {
    const listener = (_event, day) => {
      if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) callback(day)
    }
    ipcRenderer.on('planner:selectedDay', listener)
    return () => ipcRenderer.removeListener('planner:selectedDay', listener)
  },
})
