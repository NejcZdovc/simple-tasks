import { describeDeadline } from '../../shared/deadline'
import type { Task } from '../../shared/types'
import { h, icon } from './dom'

export function deadlineBadge(task: Task, now = Date.now()): HTMLElement | null {
  if (task.deadlineAt === null) return null
  const { label, tone } = describeDeadline(task.deadlineAt, task.deadlineHasTime, now)
  return h('span', { class: `badge tone-${task.status === 'done' ? 'later' : tone}` }, label)
}

export function categoryChip(task: Task): HTMLElement | null {
  if (!task.categoryName) return null
  return h(
    'span',
    { class: 'inline-flex items-center gap-1.5 text-[11px] text-text-secondary min-w-0' },
    h('span', { class: 'w-2 h-2 rounded-full shrink-0', style: `background:${task.categoryColor}` }),
    h('span', { class: 'truncate' }, task.categoryName),
  )
}

export function openBlockerCount(task: Task): number {
  return task.blockers.filter((blocker) => blocker.resolvedAt === null).length
}

export function blockerChip(task: Task): HTMLElement | null {
  const count = openBlockerCount(task)
  if (count === 0) return null
  return h(
    'span',
    { class: 'inline-flex items-center gap-1 text-[11px] text-orange', title: `${count} open blocker(s)` },
    icon('block', 'w-3 h-3'),
    String(count),
  )
}

export function taskMeta(task: Task): HTMLElement[] {
  return [deadlineBadge(task), categoryChip(task), blockerChip(task)].filter((el): el is HTMLElement => el !== null)
}

export function checkButton(done: boolean, onToggle: () => void, label = 'Mark complete'): HTMLButtonElement {
  return h(
    'button',
    {
      type: 'button',
      class: 'check',
      role: 'checkbox',
      'aria-checked': String(done),
      'aria-label': label,
      onclick: (event: MouseEvent) => {
        event.stopPropagation()
        onToggle()
      },
    },
    icon('check', 'w-2.5 h-2.5'),
  )
}
