import { BrowserWindow, screen } from 'electron'
import type { HudState } from '../../shared/types'
import { loadRenderer, preloadPath } from './renderer-url'

declare const HUD_VITE_DEV_SERVER_URL: string | undefined

const WIDTH = 460
const INITIAL_HEIGHT = 96
const MAX_HEIGHT = 240
const TOP_OFFSET = 10

/** Floating panel near the top of the screen that shows recording progress without taking focus. */
export class HudWindow {
  private win: BrowserWindow | null = null
  private ready = false
  private pending: HudState | null = null
  private hideTimer: NodeJS.Timeout | null = null

  show(state: HudState, autoHideMs?: number) {
    this.clearHideTimer()
    const win = this.ensureWindow()
    this.position(win)
    if (this.ready) {
      win.webContents.send('hud-state', state)
    } else {
      this.pending = state
    }
    if (!win.isVisible()) win.showInactive()
    if (autoHideMs) this.hideTimer = setTimeout(() => this.hide(), autoHideMs)
  }

  /** Keeps the panel up while the pointer is over it, so Undo/Edit stay reachable. */
  holdOpen(hold: boolean, autoHideMs: number) {
    this.clearHideTimer()
    if (!hold && this.win?.isVisible()) this.hideTimer = setTimeout(() => this.hide(), autoHideMs)
  }

  /** Fits the window to the card so its transparent area never blocks clicks on apps below. */
  resize(height: number) {
    if (!this.win || this.win.isDestroyed()) return
    this.win.setSize(WIDTH, Math.min(Math.max(Math.ceil(height), 60), MAX_HEIGHT))
  }

  level(value: number) {
    if (this.ready && this.win?.isVisible()) this.win.webContents.send('hud-level', value)
  }

  hide() {
    this.clearHideTimer()
    if (this.win && !this.win.isDestroyed()) this.win.hide()
  }

  private clearHideTimer() {
    if (this.hideTimer) clearTimeout(this.hideTimer)
    this.hideTimer = null
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win

    const win = new BrowserWindow({
      width: WIDTH,
      height: INITIAL_HEIGHT,
      show: false,
      type: 'panel',
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      acceptFirstMouse: true,
      webPreferences: {
        preload: preloadPath('hud-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

    win.webContents.once('did-finish-load', () => {
      this.ready = true
      if (this.pending) win.webContents.send('hud-state', this.pending)
      this.pending = null
    })
    win.on('closed', () => {
      this.win = null
      this.ready = false
    })

    loadRenderer(win, 'hud', HUD_VITE_DEV_SERVER_URL)
    this.win = win
    return win
  }

  private position(win: BrowserWindow) {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    win.setPosition(Math.round(workArea.x + (workArea.width - WIDTH) / 2), workArea.y + TOP_OFFSET)
  }
}
