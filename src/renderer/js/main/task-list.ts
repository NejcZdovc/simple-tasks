import type { Task } from '../../../shared/types'
import { h } from '../dom'
import { checkButton, taskMeta } from '../task-meta'

export interface TaskListHandlers {
  onSelect(taskId: number): void
  onToggle(task: Task): void
  onSearch(text: string): void
}

const EMPTY_MESSAGES: Record<string, string> = {
  done: 'Completed tasks show up here.',
  default: 'No tasks here. Record one with your shortcut or press ⌘N.',
}

/** Header (title + search) is built once so the search box keeps focus while the rows re-render. */
export class TaskList {
  private readonly titleEl = h('h1', { class: 'text-[15px] font-semibold truncate' })
  private readonly countEl = h('span', { class: 'text-[12px] text-text-muted' })
  readonly searchInput: HTMLInputElement
  private readonly rows = h('div', { class: 'flex-1 overflow-y-auto px-2 pb-3', role: 'listbox' })

  constructor(
    container: HTMLElement,
    private readonly handlers: TaskListHandlers,
  ) {
    this.searchInput = h('input', {
      type: 'search',
      class: 'field no-drag',
      placeholder: 'Search tasks',
      oninput: () => handlers.onSearch(this.searchInput.value),
    })
    container.replaceChildren(
      h(
        'div',
        { class: 'titlebar-drag px-4 pt-[14px] pb-3 shrink-0 flex flex-col gap-2.5' },
        h('div', { class: 'flex items-baseline gap-2 min-w-0 pt-[18px]' }, this.titleEl, this.countEl),
        this.searchInput,
      ),
      this.rows,
    )
  }

  render(title: string, tasks: Task[], selectedId: number | null, emptyKey: string) {
    this.titleEl.textContent = title
    this.countEl.textContent = tasks.length > 0 ? String(tasks.length) : ''

    if (tasks.length === 0) {
      this.rows.replaceChildren(
        h(
          'p',
          { class: 'px-3 py-10 text-center text-text-muted text-[12px]' },
          EMPTY_MESSAGES[emptyKey] ?? EMPTY_MESSAGES.default,
        ),
      )
      return
    }
    this.rows.replaceChildren(...tasks.map((task) => this.row(task, task.id === selectedId)))
  }

  private row(task: Task, selected: boolean): HTMLElement {
    const done = task.status === 'done'
    return h(
      'div',
      {
        class: `flex items-start gap-2.5 px-2.5 py-2 rounded-sm cursor-pointer ${
          selected ? 'bg-accent/20' : 'hover:bg-white/5'
        }`,
        role: 'option',
        'aria-selected': String(selected),
        'data-task-id': String(task.id),
        onclick: () => this.handlers.onSelect(task.id),
      },
      h(
        'div',
        { class: 'pt-0.5' },
        checkButton(done, () => this.handlers.onToggle(task), done ? 'Mark open' : 'Mark complete'),
      ),
      h(
        'div',
        { class: 'flex-1 min-w-0' },
        h('p', { class: `truncate ${done ? 'line-through text-text-muted' : ''}` }, task.title),
        h('div', { class: 'flex flex-wrap items-center gap-2 mt-1 empty:hidden' }, ...taskMeta(task)),
      ),
    )
  }
}
