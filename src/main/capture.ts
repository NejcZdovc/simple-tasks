import { globalShortcut } from 'electron'
import type { HudState } from '../shared/types'
import type { SettingsStore } from './data/settings-store'
import type { TaskStore } from './data/task-store'
import { type HelperEvent, parsedToNewTask } from './voice/protocol'
import { ListenSession } from './voice/voice-helper'
import type { HudWindow } from './windows/hud-window'

export const SAVED_VISIBLE_MS = 5000
const EMPTY_VISIBLE_MS = 2500
const ERROR_VISIBLE_MS = 7000

const PERMISSION_ERRORS: Record<string, 'microphone' | 'speech'> = {
  'mic-denied': 'microphone',
  'speech-denied': 'speech',
}

interface CaptureDeps {
  store: TaskStore
  settings: SettingsStore
  hud: HudWindow
  onTasksChanged: () => void
  openTask: (taskId: number) => void
}

type Phase = 'idle' | 'listening' | 'processing'

/** Runs one voice capture at a time: shortcut → record → parse → save, with the HUD showing progress. */
export class CaptureController {
  private session: ListenSession | null = null
  private phase: Phase = 'idle'
  private transcript = ''
  private resolved = false
  private lastCreatedId: number | null = null

  constructor(private readonly deps: CaptureDeps) {}

  /** First press starts recording, a second press stops it early. */
  toggle() {
    if (this.phase === 'idle') this.start()
    else if (this.phase === 'listening') this.session?.stop()
  }

  stop() {
    if (this.phase === 'listening') this.session?.stop()
  }

  cancel() {
    if (this.phase === 'idle') return
    this.resolved = true
    this.session?.cancel()
    this.deps.hud.hide()
  }

  undo() {
    const id = this.lastCreatedId
    this.lastCreatedId = null
    this.deps.hud.hide()
    if (id === null) return
    this.deps.store.deleteTask(id)
    this.deps.onTasksChanged()
  }

  edit() {
    const id = this.lastCreatedId
    this.deps.hud.hide()
    if (id !== null) this.deps.openTask(id)
  }

  private start() {
    const settings = this.deps.settings.get()
    this.phase = 'listening'
    this.transcript = ''
    this.resolved = false
    this.lastCreatedId = null
    this.deps.hud.show({ kind: 'listening', text: '', ready: false })
    globalShortcut.register('Escape', () => this.cancel())

    this.session = new ListenSession(
      {
        locale: settings.locale,
        silenceSeconds: settings.silenceSeconds,
        categories: this.deps.store.listCategories().map((category) => category.name),
      },
      (event) => this.handle(event),
      () => this.finish(),
    )
  }

  private handle(event: HelperEvent) {
    if (this.resolved) return
    switch (event.type) {
      case 'level':
        this.deps.hud.level(event.level)
        break
      case 'partial':
        this.transcript = event.text
        this.deps.hud.show({ kind: 'listening', text: event.text, ready: true })
        break
      case 'transcript':
        this.transcript = event.text
        if (event.text) {
          this.phase = 'processing'
          this.deps.hud.show({ kind: 'processing', text: event.text })
        }
        break
      case 'parsed':
        this.save(event)
        break
      case 'warning':
        console.warn(`voice helper warning ${event.code}: ${event.message}`)
        break
      case 'error':
        this.show({ kind: 'error', message: event.message, permission: PERMISSION_ERRORS[event.code] ?? null })
        break
      case 'ready':
        this.deps.hud.show({ kind: 'listening', text: this.transcript, ready: true })
        break
      case 'status':
        break
    }
  }

  private save(event: Extract<HelperEvent, { type: 'parsed' }>) {
    try {
      const task = this.deps.store.createTask(parsedToNewTask(event.task, this.transcript))
      this.lastCreatedId = task.id
      this.deps.onTasksChanged()
      this.show({ kind: 'saved', task, usedModel: event.source === 'model' }, SAVED_VISIBLE_MS)
    } catch (error) {
      console.error('Saving captured task failed', error)
      this.show({ kind: 'error', message: `Could not save the task: ${(error as Error).message}`, permission: null })
    }
  }

  private show(state: HudState, autoHideMs = ERROR_VISIBLE_MS) {
    this.resolved = true
    this.deps.hud.show(state, autoHideMs)
  }

  private finish() {
    globalShortcut.unregister('Escape')
    this.session = null
    this.phase = 'idle'
    if (!this.resolved) this.show({ kind: 'empty' }, EMPTY_VISIBLE_MS)
  }
}
