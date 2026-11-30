import path from 'node:path'
import { app, globalShortcut, Menu, Notification } from 'electron'
import {
  checkForUpdates,
  checkForUpdatesSilently,
  getPendingVersion,
  initAutoUpdater,
  quitAndInstall,
} from './auto-updater'
import { CaptureController } from './capture'
import { openDatabase } from './data/database'
import { SettingsStore } from './data/settings-store'
import { TaskStore } from './data/task-store'
import { registerIpcHandlers } from './ipc-handlers'
import { ShortcutManager } from './shortcut'
import { HudWindow } from './windows/hud-window'
import { broadcast, openMainWindow } from './windows/main-window'
import { createTray } from './windows/tray'

if (!app.requestSingleInstanceLock()) app.quit()

// Menu bar app: the Dock icon only shows while the main window is open.
app.dock?.hide()

let closeDatabase: (() => void) | null = null

function buildMenu() {
  const pendingVersion = getPendingVersion()
  const updateItem: Electron.MenuItemConstructorOptions = pendingVersion
    ? { label: `Upgrade to ${pendingVersion}`, click: () => quitAndInstall() }
    : { label: 'Check for Updates...', click: () => checkForUpdates() }

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          {
            label: `About ${app.name}`,
            click: () => {
              app.showAboutPanel()
              checkForUpdatesSilently()
            },
          },
          { type: 'separator' },
          updateItem,
          { label: 'Settings...', accelerator: 'Command+,', click: () => openMainWindow({ kind: 'settings' }) },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }],
      },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
    ]),
  )
}

app.on('second-instance', () => openMainWindow())

app.whenReady().then(() => {
  const db = openDatabase(path.join(app.getPath('userData'), app.isPackaged ? 'tasks.db' : 'tasks-dev.db'))
  closeDatabase = () => db.close()
  const store = new TaskStore(db)
  const settings = new SettingsStore(db)
  const onTasksChanged = () => broadcast('tasks-changed')

  const hud = new HudWindow()
  const capture = new CaptureController({
    store,
    settings,
    hud,
    onTasksChanged,
    openTask: (taskId) => openMainWindow({ kind: 'task', taskId }),
  })
  const shortcut = new ShortcutManager(() => capture.toggle())

  registerIpcHandlers({ store, settings, shortcut, capture, hud, onTasksChanged })
  createTray()
  buildMenu()

  try {
    shortcut.apply(settings.get().shortcut)
  } catch (error) {
    // Recoverable: the user picks another shortcut in Settings.
    new Notification({ title: 'Recording shortcut unavailable', body: (error as Error).message }).show()
    openMainWindow({ kind: 'settings' })
  }

  if (!app.getLoginItemSettings().wasOpenedAtLogin) openMainWindow()
  initAutoUpdater(() => buildMenu())
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  closeDatabase?.()
})

app.on('window-all-closed', () => {
  // Keep running in the menu bar.
})
