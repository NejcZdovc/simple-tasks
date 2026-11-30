import path from 'node:path'
import type { BrowserWindow } from 'electron'

/** Loads a Forge/Vite renderer entry, from the dev server when running `npm start`. */
export function loadRenderer(win: BrowserWindow, name: string, devServerUrl: string | undefined, hash = '') {
  if (devServerUrl) {
    win.loadURL(`${devServerUrl}/${name}/index.html${hash ? `#${hash}` : ''}`)
  } else {
    win.loadFile(path.join(__dirname, `../renderer/${name}/${name}/index.html`), hash ? { hash } : undefined)
  }
}

export function preloadPath(file: string): string {
  return path.join(__dirname, file)
}

export function assetPath(file: string): string {
  return path.join(__dirname, '../../assets', file)
}
