import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('trayApi', {
  get: () => ipcRenderer.invoke('tray:get'),
  setDone: (id: number, done: boolean) => ipcRenderer.invoke('tray:set-done', id, done),
  resize: (height: number) => ipcRenderer.send('tray:resize', height),
  openTask: (id: number) => ipcRenderer.send('tray:open-task', id),
  openApp: () => ipcRenderer.send('tray:open-app'),
  record: () => ipcRenderer.send('tray:record'),
  quit: () => ipcRenderer.send('tray:quit'),
  onRefresh: (callback: () => void) => {
    ipcRenderer.removeAllListeners('tray-refresh')
    ipcRenderer.removeAllListeners('tasks-changed')
    ipcRenderer.on('tray-refresh', () => callback())
    ipcRenderer.on('tasks-changed', () => callback())
  },
})
