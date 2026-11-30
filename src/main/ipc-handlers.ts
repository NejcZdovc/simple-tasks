import { app, ipcMain, shell } from 'electron'
import type { NewTask, Settings, SettingsSnapshot, TaskPatch, TaskQuery } from '../shared/types'
import type { CaptureController } from './capture'
import { SAVED_VISIBLE_MS } from './capture'
import type { SettingsStore } from './data/settings-store'
import type { TaskStore } from './data/task-store'
import type { ShortcutManager } from './shortcut'
import { readVoiceStatus } from './voice/voice-helper'
import type { HudWindow } from './windows/hud-window'
import { openMainWindow } from './windows/main-window'
import { hidePopup, resizePopup } from './windows/tray'

const TRAY_TASK_LIMIT = 5

const PRIVACY_PANES = {
  microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  speech: 'x-apple.systempreferences:com.apple.preference.security?Privacy_SpeechRecognition',
} as const

interface IpcDeps {
  store: TaskStore
  settings: SettingsStore
  shortcut: ShortcutManager
  capture: CaptureController
  hud: HudWindow
  onTasksChanged: () => void
}

export function registerIpcHandlers({ store, settings, shortcut, capture, hud, onTasksChanged }: IpcDeps) {
  /** Registers a handler whose call changes tasks, then tells every window to refresh. */
  const mutation = <A extends unknown[], R>(channel: string, run: (...args: A) => R) => {
    ipcMain.handle(channel, (_event, ...args) => {
      const result = run(...(args as A))
      onTasksChanged()
      return result
    })
  }

  // Main window: tasks
  ipcMain.handle('tasks:list', (_event, query: TaskQuery) => store.listTasks(query))
  ipcMain.handle('tasks:counts', () => store.viewCounts())
  ipcMain.handle('tasks:get', (_event, id: number) => store.getTask(id))
  mutation('tasks:create', (input: NewTask) => store.createTask(input))
  mutation('tasks:update', (id: number, patch: TaskPatch) => store.updateTask(id, patch))
  mutation('tasks:set-done', (id: number, done: boolean) => store.setDone(id, done))
  mutation('tasks:delete', (id: number) => store.deleteTask(id))
  mutation('blockers:add', (taskId: number, description: string) => store.addBlocker(taskId, description))
  mutation('blockers:set-resolved', (id: number, resolved: boolean) => store.setBlockerResolved(id, resolved))
  mutation('blockers:delete', (id: number) => store.deleteBlocker(id))

  // Main window: categories
  ipcMain.handle('categories:list', () => store.listCategories())
  mutation('categories:create', (name: string) => store.ensureCategory(name))
  mutation('categories:update', (id: number, patch: { name?: string; color?: string }) =>
    store.updateCategory(id, patch),
  )
  mutation('categories:delete', (id: number) => store.deleteCategory(id))

  // Main window: settings
  const snapshot = (): SettingsSnapshot => ({
    settings: settings.get(),
    openAtLogin: app.getLoginItemSettings().openAtLogin,
  })
  ipcMain.handle('settings:get', snapshot)
  ipcMain.handle('voice:status', () => readVoiceStatus())
  ipcMain.handle('settings:update', (_event, patch: Partial<Settings>) => {
    if (patch.shortcut !== undefined) shortcut.apply(patch.shortcut)
    settings.update(patch)
    onTasksChanged()
    return snapshot()
  })
  ipcMain.handle('settings:set-open-at-login', (_event, openAtLogin: boolean) => {
    app.setLoginItemSettings({ openAtLogin })
    return snapshot()
  })
  ipcMain.handle('shortcut:suspend', (_event, suspended: boolean) => shortcut.suspend(suspended))
  ipcMain.handle('app:open-privacy-settings', (_event, pane: keyof typeof PRIVACY_PANES) =>
    shell.openExternal(PRIVACY_PANES[pane]),
  )
  ipcMain.handle('capture:start', () => capture.toggle())

  // Tray popup
  ipcMain.handle('tray:get', () => ({
    tasks: store.topTasks(TRAY_TASK_LIMIT),
    openCount: store.viewCounts().open,
    shortcut: settings.get().shortcut,
  }))
  mutation('tray:set-done', (id: number, done: boolean) => store.setDone(id, done))
  ipcMain.on('tray:resize', (_event, height: number) => resizePopup(height))
  ipcMain.on('tray:open-task', (_event, taskId: number) => {
    hidePopup()
    setImmediate(() => openMainWindow({ kind: 'task', taskId }))
  })
  ipcMain.on('tray:open-app', () => {
    hidePopup()
    setImmediate(() => openMainWindow())
  })
  ipcMain.on('tray:record', () => {
    hidePopup()
    capture.toggle()
  })
  ipcMain.on('tray:quit', () => app.quit())

  // HUD
  ipcMain.on('hud:stop', () => capture.stop())
  ipcMain.on('hud:cancel', () => capture.cancel())
  ipcMain.on('hud:undo', () => capture.undo())
  ipcMain.on('hud:edit', () => capture.edit())
  ipcMain.on('hud:hover', (_event, hovering: boolean) => hud.holdOpen(hovering, SAVED_VISIBLE_MS))
  ipcMain.on('hud:dismiss', () => hud.hide())
  ipcMain.on('hud:resize', (_event, height: number) => hud.resize(height))
  ipcMain.on('hud:open-privacy-settings', (_event, pane: keyof typeof PRIVACY_PANES) => {
    hud.hide()
    shell.openExternal(PRIVACY_PANES[pane])
  })
}
