export type TaskStatus = 'open' | 'done'

export interface Blocker {
  id: number
  taskId: number
  description: string
  resolvedAt: number | null
  createdAt: number
}

export interface Task {
  id: number
  title: string
  notes: string
  status: TaskStatus
  /** Epoch ms. Date-only deadlines point at the last millisecond of that local day. */
  deadlineAt: number | null
  deadlineHasTime: boolean
  categoryId: number | null
  categoryName: string | null
  categoryColor: string | null
  blockers: Blocker[]
  transcript: string | null
  createdAt: number
  updatedAt: number
  completedAt: number | null
}

export interface Category {
  id: number
  name: string
  color: string
  openCount: number
}

export interface NewTask {
  title: string
  notes?: string
  deadlineAt?: number | null
  deadlineHasTime?: boolean
  categoryName?: string | null
  blockers?: string[]
  transcript?: string | null
}

export interface TaskPatch {
  title?: string
  notes?: string
  deadlineAt?: number | null
  deadlineHasTime?: boolean
  categoryId?: number | null
}

export type TaskView = 'open' | 'today' | 'upcoming' | 'no-deadline' | 'blocked' | 'done'

export interface TaskQuery {
  view: TaskView
  categoryId?: number
  search?: string
}

export type ViewCounts = Record<TaskView, number>

export interface Settings {
  shortcut: string
  silenceSeconds: number
  /** Empty string means the system language. */
  locale: string
}

export interface VoiceStatus {
  modelAvailable: boolean
  locales: string[]
  defaultLocale: string
}

export interface SettingsSnapshot {
  settings: Settings
  openAtLogin: boolean
}

export type HudState =
  | { kind: 'listening'; text: string; ready: boolean }
  | { kind: 'processing'; text: string }
  | { kind: 'saved'; task: Task; usedModel: boolean }
  | { kind: 'empty' }
  | { kind: 'error'; message: string; permission: 'microphone' | 'speech' | null }

/** Where the main window should land when opened from elsewhere. */
export type MainRoute = { kind: 'task'; taskId: number } | { kind: 'settings' } | { kind: 'home' }
