import { contextBridge, ipcRenderer } from 'electron'
import type { HudState } from '../shared/types'

contextBridge.exposeInMainWorld('hudApi', {
  stop: () => ipcRenderer.send('hud:stop'),
  cancel: () => ipcRenderer.send('hud:cancel'),
  undo: () => ipcRenderer.send('hud:undo'),
  edit: () => ipcRenderer.send('hud:edit'),
  hover: (hovering: boolean) => ipcRenderer.send('hud:hover', hovering),
  dismiss: () => ipcRenderer.send('hud:dismiss'),
  resize: (height: number) => ipcRenderer.send('hud:resize', height),
  openPrivacySettings: (pane: 'microphone' | 'speech') => ipcRenderer.send('hud:open-privacy-settings', pane),
  onState: (callback: (state: HudState) => void) => {
    ipcRenderer.removeAllListeners('hud-state')
    ipcRenderer.on('hud-state', (_event, state: HudState) => callback(state))
  },
  onLevel: (callback: (level: number) => void) => {
    ipcRenderer.removeAllListeners('hud-level')
    ipcRenderer.on('hud-level', (_event, level: number) => callback(level))
  },
})
