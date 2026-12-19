const { contextBridge, ipcRenderer } = require('electron')

/**
 * A tiny, explicit bridge for the two overlay renderers. No Node primitives
 * are exposed; the main process owns HTTP, focus, and window geometry.
 */
function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {}
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('deepdive', {
  // Shared state and bridge traffic.
  getState: () => ipcRenderer.invoke('overlay:state'),
  onBridgeStatus: (callback) => subscribe('bridge:status', callback),
  onBridgeEvent: (callback) => subscribe('bridge:event', callback),
  onBridgeUser: (callback) => subscribe('bridge:user', callback),
  onBridgeReset: (callback) => subscribe('bridge:reset', callback),

  // Pet window.
  onAction: callback => subscribe("pet:action", callback),
  saveMemory: text => ipcRenderer.invoke("pet:memory", text),
  onCursor: (callback) => subscribe('cursor', callback),
  sendMessage: (text) => ipcRenderer.invoke('bridge:send', text),
  cancelResponse: () => ipcRenderer.invoke('bridge:cancel'),
  getControlOptions: () => ipcRenderer.invoke('controls:get'),
  setSelection: (selection) => ipcRenderer.invoke('controls:set', selection),
  focusPet: () => ipcRenderer.invoke('pet:focus'),
  blurPet: () => ipcRenderer.invoke('pet:blur'),
  showMenu: () => ipcRenderer.invoke('pet:menu'),
  qaMark: (payload) => ipcRenderer.send('qa:mark', payload),

  // Clouds window.
  resizeClouds: (height) => ipcRenderer.send('cloud:resize', height),

  // Ink window.
  onInk: (callback) => subscribe('ink:update', callback),
})
