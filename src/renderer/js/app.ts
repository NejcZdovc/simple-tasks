import type { Category, MainRoute, Task, TaskView, ViewCounts } from '../../shared/types'
import { debounce, errorMessage } from './dom'
import { SettingsDialog } from './main/settings-dialog'
import { renderSidebar, VIEWS } from './main/sidebar'
import { TaskDetail } from './main/task-detail'
import { TaskList } from './main/task-list'
import { attempt, showToast } from './main/toast'

const LABEL_REFRESH_MS = 60_000

const state: {
  view: TaskView
  categoryId: number | undefined
  search: string
  tasks: Task[]
  selectedId: number | null
  counts: ViewCounts
  categories: Category[]
  shortcut: string
} = {
  view: 'open',
  categoryId: undefined,
  search: '',
  tasks: [],
  selectedId: null,
  counts: { open: 0, today: 0, upcoming: 0, 'no-deadline': 0, blocked: 0, done: 0 },
  categories: [],
  shortcut: '',
}

const sidebarEl = document.getElementById('sidebar')!
const settingsDialog = new SettingsDialog(document.getElementById('settings') as HTMLDialogElement)
const detail = new TaskDetail(document.getElementById('task-detail')!)
const list = new TaskList(document.getElementById('task-list')!, {
  onSelect: (taskId) => select(taskId),
  onToggle: (task) => attempt(() => window.api.setDone(task.id, task.status !== 'done')),
  onSearch: debounce((text: string) => {
    state.search = text
    refresh()
  }, 150),
})

async function load() {
  const [tasks, counts, categories, snapshot] = await Promise.all([
    window.api.listTasks({ view: state.view, categoryId: state.categoryId, search: state.search }),
    window.api.viewCounts(),
    window.api.listCategories(),
    window.api.getSettings(),
  ])
  Object.assign(state, { tasks, counts, categories, shortcut: snapshot.settings.shortcut })

  let selected = tasks.find((task) => task.id === state.selectedId) ?? null
  if (!selected && state.selectedId !== null) {
    // Selected task left this view (e.g. completed) or was deleted.
    selected = await window.api.getTask(state.selectedId).catch(() => null)
    if (!selected) state.selectedId = null
  }
  render(selected)
}

let loading = false
let reloadQueued = false

/** Coalesces bursts of `tasks-changed` into at most one extra load. */
async function refresh() {
  if (loading) {
    reloadQueued = true
    return
  }
  loading = true
  try {
    do {
      reloadQueued = false
      await load()
    } while (reloadQueued)
  } catch (error) {
    showToast(`Could not load tasks: ${errorMessage(error)}`, 'error')
  } finally {
    loading = false
  }
  if (settingsDialog.isOpen) await settingsDialog.reload()
}

function viewTitle(): string {
  if (state.categoryId !== undefined) {
    return state.categories.find((category) => category.id === state.categoryId)?.name ?? 'Category'
  }
  return VIEWS.find((view) => view.view === state.view)!.label
}

function render(selected: Task | null) {
  renderSidebar(sidebarEl, state, {
    onSelect: (view, categoryId) => {
      Object.assign(state, { view, categoryId })
      refresh()
    },
    onRecord: () => window.api.startCapture(),
    onNewTask: () => newTask(),
    onSettings: () => settingsDialog.open(),
  })
  list.render(viewTitle(), state.tasks, state.selectedId, state.view)
  detail.show(selected, state.categories)
}

async function select(taskId: number | null) {
  state.selectedId = taskId
  await refresh()
  document.querySelector(`[data-task-id="${taskId}"]`)?.scrollIntoView({ block: 'nearest' })
}

async function newTask() {
  const task = await attempt(() =>
    window.api.createTask({
      title: 'New task',
      categoryName: state.categories.find((category) => category.id === state.categoryId)?.name ?? null,
    }),
  )
  await select(task.id)
  detail.focusTitle(true)
}

/** Opens a task from elsewhere (tray, HUD) in a view that contains it. */
async function openTask(taskId: number) {
  const task = await attempt(() => window.api.getTask(taskId))
  Object.assign(state, { view: task.status === 'done' ? 'done' : 'open', categoryId: undefined, search: '' })
  list.searchInput.value = ''
  await select(task.id)
}

function navigate(route: MainRoute) {
  if (route.kind === 'task') openTask(route.taskId)
  if (route.kind === 'settings') settingsDialog.open()
}

function routeFromHash(hash: string): MainRoute {
  const task = /^#task=(\d+)$/.exec(hash)
  if (task) return { kind: 'task', taskId: Number(task[1]) }
  if (hash === '#settings') return { kind: 'settings' }
  return { kind: 'home' }
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}

document.addEventListener('keydown', (event) => {
  if (settingsDialog.isOpen) return
  if (event.metaKey && event.key === 'n') {
    event.preventDefault()
    newTask()
  } else if (event.metaKey && event.key === 'f') {
    event.preventDefault()
    list.searchInput.focus()
  } else if (event.metaKey && event.key === 'Enter' && state.selectedId !== null) {
    event.preventDefault()
    const task = state.tasks.find((t) => t.id === state.selectedId)
    if (task) attempt(() => window.api.setDone(task.id, task.status !== 'done'))
  } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !isTyping(event.target)) {
    event.preventDefault()
    const index = state.tasks.findIndex((task) => task.id === state.selectedId)
    const next = state.tasks[event.key === 'ArrowDown' ? index + 1 : Math.max(index - 1, 0)]
    if (next) select(next.id)
  }
})

window.api.onTasksChanged(() => refresh())
window.api.onNavigate(navigate)
setInterval(refresh, LABEL_REFRESH_MS)

refresh().then(() => navigate(routeFromHash(window.location.hash)))
