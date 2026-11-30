import { contextBridge, ipcRenderer } from 'electron'
import type { MainRoute, NewTask, Settings, TaskPatch, TaskQuery } from '../shared/types'

contextBridge.exposeInMainWorld('api', {
  listTasks: (query: TaskQuery) => ipcRenderer.invoke('tasks:list', query),
  viewCounts: () => ipcRenderer.invoke('tasks:counts'),
  getTask: (id: number) => ipcRenderer.invoke('tasks:get', id),
  createTask: (input: NewTask) => ipcRenderer.invoke('tasks:create', input),
  updateTask: (id: number, patch: TaskPatch) => ipcRenderer.invoke('tasks:update', id, patch),
  setDone: (id: number, done: boolean) => ipcRenderer.invoke('tasks:set-done', id, done),
  deleteTask: (id: number) => ipcRenderer.invoke('tasks:delete', id),
  addBlocker: (taskId: number, description: string) => ipcRenderer.invoke('blockers:add', taskId, description),
  setBlockerResolved: (id: number, resolved: boolean) => ipcRenderer.invoke('blockers:set-resolved', id, resolved),
  deleteBlocker: (id: number) => ipcRenderer.invoke('blockers:delete', id),
  listCategories: () => ipcRenderer.invoke('categories:list'),
  createCategory: (name: string) => ipcRenderer.invoke('categories:create', name),
  updateCategory: (id: number, patch: { name?: string; color?: string }) =>
    ipcRenderer.invoke('categories:update', id, patch),
  deleteCategory: (id: number) => ipcRenderer.invoke('categories:delete', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  voiceStatus: () => ipcRenderer.invoke('voice:status'),
  updateSettings: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:update', patch),
  setOpenAtLogin: (openAtLogin: boolean) => ipcRenderer.invoke('settings:set-open-at-login', openAtLogin),
  suspendShortcut: (suspended: boolean) => ipcRenderer.invoke('shortcut:suspend', suspended),
  openPrivacySettings: (pane: 'microphone' | 'speech') => ipcRenderer.invoke('app:open-privacy-settings', pane),
  startCapture: () => ipcRenderer.invoke('capture:start'),
  onTasksChanged: (callback: () => void) => {
    ipcRenderer.removeAllListeners('tasks-changed')
    ipcRenderer.on('tasks-changed', () => callback())
  },
  onNavigate: (callback: (route: MainRoute) => void) => {
    ipcRenderer.removeAllListeners('navigate')
    ipcRenderer.on('navigate', (_event, route: MainRoute) => callback(route))
  },
})
