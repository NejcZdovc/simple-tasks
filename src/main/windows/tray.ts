import { BrowserWindow, nativeImage, screen, Tray } from 'electron'
import { assetPath, loadRenderer, preloadPath } from './renderer-url'

declare const TRAY_POPUP_VITE_DEV_SERVER_URL: string | undefined

const POPUP_WIDTH = 320
const INITIAL_HEIGHT = 360
const MAX_HEIGHT = 560

let tray: Tray | null = null
let popup: BrowserWindow | null = null

function createPopup(): BrowserWindow {
  const win = new BrowserWindow({
    width: POPUP_WIDTH,
    height: INITIAL_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#1e1e1e',
    roundedCorners: true,
    hasShadow: true,
    webPreferences: {
      preload: preloadPath('tray-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  win.setAlwaysOnTop(true, 'pop-up-menu')
  win.on('blur', () => {
    if (!win.isDestroyed() && win.isVisible()) win.hide()
  })
  win.on('closed', () => {
    popup = null
  })
  loadRenderer(win, 'tray_popup', TRAY_POPUP_VITE_DEV_SERVER_URL)
  return win
}

function positionPopup(win: BrowserWindow) {
  const trayBounds = tray!.getBounds()
  const { workArea } = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y })
  const width = win.getBounds().width
  const centred = Math.round(trayBounds.x + trayBounds.width / 2 - width / 2)
  const x = Math.min(Math.max(centred, workArea.x), workArea.x + workArea.width - width)
  win.setPosition(x, Math.round(trayBounds.y + trayBounds.height + 4))
}

function showPopup() {
  if (!popup || popup.isDestroyed()) {
    const win = createPopup()
    popup = win
    win.webContents.once('did-finish-load', () => {
      if (win.isDestroyed()) return
      positionPopup(win)
      win.show()
      win.focus()
    })
    return
  }
  positionPopup(popup)
  popup.webContents.send('tray-refresh')
  popup.show()
  popup.focus()
}

function togglePopup() {
  if (popup && !popup.isDestroyed() && popup.isVisible()) popup.hide()
  else showPopup()
}

export function hidePopup() {
  if (popup && !popup.isDestroyed() && popup.isVisible()) popup.hide()
}

/** The popup sizes itself to its content (0-5 tasks). */
export function resizePopup(height: number) {
  if (!popup || popup.isDestroyed()) return
  popup.setSize(POPUP_WIDTH, Math.min(Math.max(Math.ceil(height), 120), MAX_HEIGHT))
}

export function createTray(): Tray {
  tray = new Tray(nativeImage.createFromPath(assetPath('iconTemplate.png')))
  tray.setToolTip('Simple Tasks')
  tray.on('click', togglePopup)
  tray.on('right-click', togglePopup)
  return tray
}
