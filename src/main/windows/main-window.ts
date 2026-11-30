import { app, BrowserWindow, nativeImage, screen } from 'electron'
import type { MainRoute } from '../../shared/types'
import { assetPath, loadRenderer, preloadPath } from './renderer-url'

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined

let mainWindow: BrowserWindow | null = null

export function routeToHash(route: MainRoute): string {
  switch (route.kind) {
    case 'task':
      return `task=${route.taskId}`
    case 'settings':
      return 'settings'
    case 'home':
      return ''
  }
}

/** Opens (or focuses) the main window and lands it on `route`. */
export function openMainWindow(route: MainRoute = { kind: 'home' }): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    const win = mainWindow
    const navigate = () => win.webContents.send('navigate', route)
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', navigate)
    else if (route.kind !== 'home') navigate()
    win.show()
    win.focus()
    app.focus({ steal: true })
    return win
  }

  const { workArea } = screen.getPrimaryDisplay()
  const icon = nativeImage.createFromPath(assetPath('icon.png'))
  const win = new BrowserWindow({
    width: Math.min(1180, workArea.width),
    height: Math.min(760, workArea.height),
    minWidth: 860,
    minHeight: 520,
    title: 'Simple Tasks',
    icon,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 },
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: preloadPath('preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  // The route rides in the hash so a freshly created window does not miss it.
  loadRenderer(win, 'main_window', MAIN_WINDOW_VITE_DEV_SERVER_URL, routeToHash(route))

  if (app.dock) {
    app.dock.setIcon(icon)
    app.dock.show()
  }
  app.focus({ steal: true })

  win.on('closed', () => {
    mainWindow = null
    app.dock?.hide()
  })

  mainWindow = win
  return win
}

export function broadcast(channel: string, ...args: unknown[]) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, ...args)
  }
}
