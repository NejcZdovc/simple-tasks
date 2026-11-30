import type {
  Category,
  HudState,
  MainRoute,
  NewTask,
  Settings,
  SettingsSnapshot,
  Task,
  TaskPatch,
  TaskQuery,
  ViewCounts,
  VoiceStatus,
} from '../shared/types'

export interface MainAPI {
  listTasks(query: TaskQuery): Promise<Task[]>
  viewCounts(): Promise<ViewCounts>
  getTask(id: number): Promise<Task>
  createTask(input: NewTask): Promise<Task>
  updateTask(id: number, patch: TaskPatch): Promise<Task>
  setDone(id: number, done: boolean): Promise<Task>
  deleteTask(id: number): Promise<void>
  addBlocker(taskId: number, description: string): Promise<Task>
  setBlockerResolved(id: number, resolved: boolean): Promise<Task>
  deleteBlocker(id: number): Promise<Task>
  listCategories(): Promise<Category[]>
  createCategory(name: string): Promise<Category>
  updateCategory(id: number, patch: { name?: string; color?: string }): Promise<void>
  deleteCategory(id: number): Promise<void>
  getSettings(): Promise<SettingsSnapshot>
  voiceStatus(): Promise<VoiceStatus>
  updateSettings(patch: Partial<Settings>): Promise<SettingsSnapshot>
  setOpenAtLogin(openAtLogin: boolean): Promise<SettingsSnapshot>
  suspendShortcut(suspended: boolean): Promise<void>
  openPrivacySettings(pane: 'microphone' | 'speech'): Promise<void>
  startCapture(): Promise<void>
  onTasksChanged(callback: () => void): void
  onNavigate(callback: (route: MainRoute) => void): void
}

export interface TrayData {
  tasks: Task[]
  openCount: number
  shortcut: string
}

export interface TrayAPI {
  get(): Promise<TrayData>
  setDone(id: number, done: boolean): Promise<Task>
  resize(height: number): void
  openTask(id: number): void
  openApp(): void
  record(): void
  quit(): void
  onRefresh(callback: () => void): void
}

export interface HudAPI {
  stop(): void
  cancel(): void
  undo(): void
  edit(): void
  hover(hovering: boolean): void
  dismiss(): void
  resize(height: number): void
  openPrivacySettings(pane: 'microphone' | 'speech'): void
  onState(callback: (state: HudState) => void): void
  onLevel(callback: (level: number) => void): void
}

declare global {
  interface Window {
    api: MainAPI
    trayApi: TrayAPI
    hudApi: HudAPI
  }
}
