import { formatAccelerator } from '../../shared/accelerator'
import type { Task } from '../../shared/types'
import type { TrayData } from '../window'
import { errorMessage, h, type IconName, icon } from './dom'
import { checkButton, taskMeta } from './task-meta'

const root = document.getElementById('popup')!

function taskRow(task: Task): HTMLElement {
  return h(
    'div',
    {
      class: 'group flex items-start gap-2.5 px-2 py-2 rounded-sm hover:bg-white/5 cursor-pointer',
      onclick: () => window.trayApi.openTask(task.id),
    },
    h(
      'div',
      { class: 'pt-0.5' },
      checkButton(false, () => complete(task)),
    ),
    h(
      'div',
      { class: 'flex-1 min-w-0' },
      h('p', { class: 'truncate text-[13px]' }, task.title),
      h('div', { class: 'flex items-center gap-2 mt-1 empty:hidden' }, ...taskMeta(task)),
    ),
  )
}

function action(label: string, iconName: IconName, onclick: () => void, hint?: string, extra = ''): HTMLElement {
  return h(
    'button',
    {
      type: 'button',
      class: `flex items-center gap-2.5 w-full px-2 py-1.5 rounded-sm text-left text-[12px] hover:bg-white/8 ${extra}`,
      onclick,
    },
    icon(iconName, 'w-3.5 h-3.5 text-text-secondary'),
    h('span', { class: 'flex-1' }, label),
    hint ? h('span', { class: 'kbd' }, hint) : null,
  )
}

function render({ tasks, openCount, shortcut }: TrayData) {
  const shortcutLabel = formatAccelerator(shortcut)
  const list =
    tasks.length > 0
      ? h('div', { class: 'flex flex-col' }, ...tasks.map(taskRow))
      : h(
          'div',
          { class: 'px-2 py-5 text-center text-text-muted text-[12px] leading-relaxed' },
          'Nothing to do.',
          h('br'),
          `Press ${shortcutLabel} to add a task by voice.`,
        )

  root.replaceChildren(
    h(
      'div',
      { class: 'flex items-baseline justify-between px-2 mb-1.5' },
      h('span', { class: 'text-[11px] font-semibold uppercase tracking-wider text-text-muted' }, 'Up next'),
      h('span', { class: 'text-[11px] text-text-muted' }, `${openCount} open`),
    ),
    list,
    h('div', { class: 'h-px bg-white/8 my-2 mx-1' }),
    action('Record a task', 'mic', () => window.trayApi.record(), shortcutLabel),
    action('Open Simple Tasks', 'list', () => window.trayApi.openApp()),
    action('Quit', 'x', () => window.trayApi.quit(), undefined, 'text-text-muted'),
  )
  window.trayApi.resize(document.body.scrollHeight)
}

function renderError(error: unknown) {
  root.replaceChildren(h('p', { class: 'p-3 text-red text-[12px]' }, `Could not load tasks: ${errorMessage(error)}`))
  window.trayApi.resize(document.body.scrollHeight)
}

async function complete(task: Task) {
  await window.trayApi.setDone(task.id, true).catch(renderError)
}

async function refresh() {
  await window.trayApi.get().then(render, renderError)
}

window.trayApi.onRefresh(refresh)
refresh()
