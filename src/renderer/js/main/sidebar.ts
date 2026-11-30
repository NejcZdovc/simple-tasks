import { formatAccelerator } from '../../../shared/accelerator'
import type { Category, TaskView, ViewCounts } from '../../../shared/types'
import { h, type IconName, icon } from '../dom'

export const VIEWS: { view: TaskView; label: string; icon: IconName }[] = [
  { view: 'open', label: 'All open', icon: 'inbox' },
  { view: 'today', label: 'Today', icon: 'sun' },
  { view: 'upcoming', label: 'Upcoming', icon: 'calendar' },
  { view: 'no-deadline', label: 'No deadline', icon: 'list' },
  { view: 'blocked', label: 'Blocked', icon: 'block' },
  { view: 'done', label: 'Done', icon: 'done' },
]

export interface SidebarState {
  view: TaskView
  categoryId: number | undefined
  counts: ViewCounts
  categories: Category[]
  shortcut: string
}

export interface SidebarHandlers {
  onSelect(view: TaskView, categoryId?: number): void
  onRecord(): void
  onNewTask(): void
  onSettings(): void
}

function navItem(label: string, leading: HTMLElement, count: number, active: boolean, onclick: () => void) {
  return h(
    'button',
    {
      type: 'button',
      class: `flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-sm text-left text-[13px] ${
        active ? 'bg-accent/15 text-text-primary' : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
      }`,
      'aria-current': active ? 'page' : undefined,
      onclick,
    },
    leading,
    h('span', { class: 'flex-1 truncate' }, label),
    count > 0 ? h('span', { class: 'text-[11px] text-text-muted tabular-nums' }, String(count)) : null,
  )
}

export function renderSidebar(container: HTMLElement, state: SidebarState, handlers: SidebarHandlers) {
  const isView = (view: TaskView) => state.categoryId === undefined && state.view === view

  container.replaceChildren(
    h('div', { class: 'titlebar-drag h-[46px] shrink-0' }),
    h(
      'div',
      { class: 'px-3 pb-3 flex flex-col gap-1.5' },
      h(
        'button',
        { type: 'button', class: 'btn btn-primary justify-between w-full py-1.5', onclick: handlers.onRecord },
        h('span', { class: 'inline-flex items-center gap-2' }, icon('mic'), 'Record task'),
        h('span', { class: 'text-[11px] opacity-80' }, formatAccelerator(state.shortcut)),
      ),
      h(
        'button',
        { type: 'button', class: 'btn justify-between w-full py-1.5', onclick: handlers.onNewTask },
        h('span', { class: 'inline-flex items-center gap-2' }, icon('plus'), 'New task'),
        h('span', { class: 'text-[11px] text-text-muted' }, '⌘N'),
      ),
    ),
    h(
      'nav',
      { class: 'flex-1 overflow-y-auto px-2 pb-2 flex flex-col gap-0.5' },
      ...VIEWS.map(({ view, label, icon: name }) =>
        navItem(label, icon(name, 'w-3.5 h-3.5'), view === 'done' ? 0 : state.counts[view], isView(view), () =>
          handlers.onSelect(view),
        ),
      ),
      state.categories.length > 0
        ? h(
            'div',
            { class: 'px-2.5 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted' },
            'Categories',
          )
        : null,
      ...state.categories.map((category) =>
        navItem(
          category.name,
          h('span', { class: 'w-2.5 h-2.5 rounded-full mx-0.5', style: `background:${category.color}` }),
          category.openCount,
          state.categoryId === category.id,
          () => handlers.onSelect('open', category.id),
        ),
      ),
    ),
    h(
      'div',
      { class: 'p-2 border-t border-border' },
      h(
        'button',
        { type: 'button', class: 'btn btn-ghost w-full justify-start', onclick: handlers.onSettings },
        icon('gear'),
        'Settings',
      ),
    ),
  )
}
