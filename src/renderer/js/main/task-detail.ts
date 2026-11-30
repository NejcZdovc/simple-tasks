import { deadlineToMs, msToDeadlineParts } from '../../../shared/deadline'
import type { Category, Task, TaskPatch } from '../../../shared/types'
import { debounce, h, icon } from '../dom'
import { checkButton, deadlineBadge } from '../task-meta'
import { attempt } from './toast'

const NEW_CATEGORY = '__new__'
const SAVE_DELAY_MS = 400

type SectionName = 'header' | 'schedule' | 'notes' | 'blockers' | 'footer'

function localDate(offsetDays: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return msToDeadlineParts(date.getTime(), false).date
}

function daysUntilNextMonday(): number {
  const monday = 1
  return (monday - new Date().getDay() + 7) % 7 || 7
}

const label = (text: string) => h('span', { class: 'field-label' }, text)

/**
 * Editor for one task. Sections re-render independently and a section holding focus is left alone,
 * so refreshes triggered by our own saves never steal the caret.
 */
export class TaskDetail {
  private task: Task | null = null
  private categories: Category[] = []
  private readonly sections: Record<SectionName, HTMLElement>
  private readonly empty = h(
    'div',
    { class: 'flex-1 flex items-center justify-center text-text-muted text-[13px]' },
    'Select a task to see its details.',
  )
  private readonly body: HTMLElement
  private flushPending: (() => void) | null = null

  constructor(private readonly container: HTMLElement) {
    this.sections = {
      header: h('div'),
      schedule: h('div', { class: 'grid grid-cols-[1fr_200px] gap-5' }),
      notes: h('div'),
      blockers: h('div'),
      footer: h('div'),
    }
    this.body = h(
      'div',
      { class: 'flex-1 overflow-y-auto px-8 pb-8' },
      h('div', { class: 'max-w-[680px] flex flex-col gap-6' }, ...Object.values(this.sections)),
    )
    container.replaceChildren(h('div', { class: 'titlebar-drag h-[46px] shrink-0' }), this.empty)
  }

  get currentId(): number | null {
    return this.task?.id ?? null
  }

  show(task: Task | null, categories: Category[]) {
    const switched = task?.id !== this.task?.id
    if (switched) this.flushPending?.()
    this.task = task
    this.categories = categories

    if (!task) {
      this.container.replaceChildren(h('div', { class: 'titlebar-drag h-[46px] shrink-0' }), this.empty)
      return
    }
    if (!this.body.isConnected) {
      this.container.replaceChildren(h('div', { class: 'titlebar-drag h-[46px] shrink-0' }), this.body)
    }

    const focused = document.activeElement
    for (const name of Object.keys(this.sections) as SectionName[]) {
      const section = this.sections[name]
      if (!switched && focused && section.contains(focused)) continue
      section.replaceChildren(...this.renderSection(name, task))
    }
    if (switched) this.body.scrollTop = 0
  }

  focusTitle(selectAll = false) {
    const input = this.sections.header.querySelector('input')
    input?.focus()
    if (selectAll) input?.select()
  }

  private save(patch: TaskPatch) {
    const id = this.task!.id
    return attempt(() => window.api.updateTask(id, patch))
  }

  private renderSection(name: SectionName, task: Task): HTMLElement[] {
    switch (name) {
      case 'header':
        return this.header(task)
      case 'schedule':
        return [this.deadline(task), this.category(task)]
      case 'notes':
        return this.notes(task)
      case 'blockers':
        return this.blockers(task)
      case 'footer':
        return this.footer(task)
    }
  }

  private header(task: Task): HTMLElement[] {
    const done = task.status === 'done'
    const saveTitle = debounce((value: string) => {
      this.flushPending = null
      if (value.trim()) this.save({ title: value })
    }, SAVE_DELAY_MS)

    const input = h('input', {
      type: 'text',
      class: `w-full bg-transparent outline-none text-[22px] font-semibold leading-tight ${
        done ? 'line-through text-text-muted' : ''
      }`,
      value: task.title,
      'aria-label': 'Title',
      oninput: () => {
        input.classList.toggle('placeholder:text-red', !input.value.trim())
        this.flushPending = () => saveTitle.flush(input.value)
        saveTitle(input.value)
      },
      onblur: () => this.flushPending?.(),
      onkeydown: (event: KeyboardEvent) => {
        if (event.key === 'Enter') input.blur()
      },
      placeholder: 'Title is required',
    })

    return [
      h(
        'div',
        { class: 'flex items-start gap-3' },
        h(
          'div',
          { class: 'pt-[7px]' },
          checkButton(
            done,
            () => attempt(() => window.api.setDone(task.id, !done)),
            done ? 'Mark open' : 'Mark complete',
          ),
        ),
        input,
      ),
      h(
        'div',
        { class: 'flex items-center gap-2 mt-2 pl-7' },
        deadlineBadge(task),
        done && task.completedAt
          ? h('span', { class: 'text-[12px] text-green' }, `Completed ${new Date(task.completedAt).toLocaleString()}`)
          : null,
      ),
    ]
  }

  private deadline(task: Task): HTMLElement {
    const parts = task.deadlineAt === null ? null : msToDeadlineParts(task.deadlineAt, task.deadlineHasTime)
    const dateInput = h('input', { type: 'date', class: 'field', value: parts?.date ?? '', 'aria-label': 'Due date' })
    const timeInput = h('input', {
      type: 'time',
      class: 'field w-[110px]',
      value: parts?.time ?? '',
      'aria-label': 'Due time',
    })

    const commit = (date: string, time: string) => {
      if (!date) return this.save({ deadlineAt: null, deadlineHasTime: false })
      return this.save({ deadlineAt: deadlineToMs({ date, time: time || null }), deadlineHasTime: Boolean(time) })
    }
    dateInput.addEventListener('change', () => commit(dateInput.value, timeInput.value))
    timeInput.addEventListener('change', () => commit(dateInput.value || localDate(0), timeInput.value))

    const quick = (text: string, offset: number) =>
      h(
        'button',
        { type: 'button', class: 'btn btn-ghost px-2 py-0.5', onclick: () => commit(localDate(offset), '') },
        text,
      )

    return h(
      'div',
      {},
      label('Deadline'),
      h(
        'div',
        { class: 'flex items-center gap-2' },
        dateInput,
        timeInput,
        task.deadlineAt !== null
          ? h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => commit('', '') }, 'Clear')
          : null,
      ),
      h(
        'div',
        { class: 'flex gap-1 mt-1.5' },
        quick('Today', 0),
        quick('Tomorrow', 1),
        quick('Next Monday', daysUntilNextMonday()),
      ),
    )
  }

  private category(task: Task): HTMLElement {
    const wrapper = h('div', {}, label('Category'))
    const select = h(
      'select',
      { class: 'field select', 'aria-label': 'Category' },
      h('option', { value: '' }, 'No category'),
      ...this.categories.map((category) =>
        h('option', { value: String(category.id), selected: category.id === task.categoryId }, category.name),
      ),
      h('option', { value: NEW_CATEGORY }, 'New category…'),
    )
    select.value = task.categoryId === null ? '' : String(task.categoryId)

    select.addEventListener('change', () => {
      if (select.value !== NEW_CATEGORY) {
        this.save({ categoryId: select.value ? Number(select.value) : null })
        return
      }
      const input = h('input', { type: 'text', class: 'field', placeholder: 'Name, then Enter' })
      input.addEventListener('keydown', async (event) => {
        if (event.key === 'Escape') input.replaceWith(select)
        if (event.key !== 'Enter' || !input.value.trim()) return
        const category = await attempt(() => window.api.createCategory(input.value))
        await this.save({ categoryId: category.id })
        input.blur()
      })
      input.addEventListener('blur', () => {
        if (input.isConnected) input.replaceWith(select)
        select.value = task.categoryId === null ? '' : String(task.categoryId)
      })
      select.replaceWith(input)
      input.focus()
    })

    wrapper.append(select)
    return wrapper
  }

  private notes(task: Task): HTMLElement[] {
    const saveNotes = debounce((value: string) => {
      this.flushPending = null
      this.save({ notes: value })
    }, SAVE_DELAY_MS)
    const textarea = h('textarea', {
      class: 'field min-h-[110px] leading-relaxed resize-none',
      placeholder: 'Add details, links, context…',
      'aria-label': 'Notes',
    })
    textarea.value = task.notes
    const autosize = () => {
      textarea.style.height = 'auto'
      textarea.style.height = `${textarea.scrollHeight + 2}px`
    }
    textarea.addEventListener('input', () => {
      autosize()
      this.flushPending = () => saveNotes.flush(textarea.value)
      saveNotes(textarea.value)
    })
    textarea.addEventListener('blur', () => this.flushPending?.())
    requestAnimationFrame(autosize)
    return [label('Notes'), textarea]
  }

  private blockers(task: Task): HTMLElement[] {
    const add = h('input', {
      type: 'text',
      class: 'field',
      placeholder: 'Add a blocker and press Enter',
      'aria-label': 'New blocker',
    })
    add.addEventListener('keydown', async (event) => {
      if (event.key !== 'Enter' || !add.value.trim()) return
      await attempt(() => window.api.addBlocker(task.id, add.value))
      add.value = ''
    })

    const rows = task.blockers.map((blocker) => {
      const resolved = blocker.resolvedAt !== null
      return h(
        'div',
        { class: 'group flex items-center gap-2.5 py-1.5' },
        checkButton(
          resolved,
          () => attempt(() => window.api.setBlockerResolved(blocker.id, !resolved)),
          resolved ? 'Mark unresolved' : 'Mark resolved',
        ),
        h('span', { class: `flex-1 ${resolved ? 'line-through text-text-muted' : ''}` }, blocker.description),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost px-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100',
            'aria-label': `Remove blocker ${blocker.description}`,
            onclick: () => attempt(() => window.api.deleteBlocker(blocker.id)),
          },
          icon('x', 'w-3 h-3'),
        ),
      )
    })

    return [label('Blockers'), h('div', { class: 'flex flex-col mb-2 empty:hidden' }, ...rows), add]
  }

  private footer(task: Task): HTMLElement[] {
    const deleteButton = h(
      'button',
      { type: 'button', class: 'btn btn-ghost btn-danger' },
      icon('trash'),
      h('span', {}, 'Delete task'),
    )
    let armed = false
    deleteButton.addEventListener('click', () => {
      if (!armed) {
        armed = true
        deleteButton.lastElementChild!.textContent = 'Click again to delete'
        setTimeout(() => {
          armed = false
          if (deleteButton.isConnected) deleteButton.lastElementChild!.textContent = 'Delete task'
        }, 3000)
        return
      }
      attempt(() => window.api.deleteTask(task.id))
    })

    const parts: (HTMLElement | null)[] = [
      task.transcript
        ? h(
            'details',
            { class: 'mb-4 text-[12px]' },
            h('summary', { class: 'cursor-pointer text-text-muted select-none' }, 'Original dictation'),
            h(
              'p',
              { class: 'mt-2 p-3 rounded-sm bg-bg-secondary text-text-secondary leading-relaxed' },
              task.transcript,
            ),
          )
        : null,
      h(
        'div',
        { class: 'flex items-center justify-between border-t border-border pt-3 text-[11px] text-text-muted' },
        h(
          'span',
          {},
          `Created ${new Date(task.createdAt).toLocaleString()} · Updated ${new Date(task.updatedAt).toLocaleString()}`,
        ),
        deleteButton,
      ),
    ]
    return parts.filter((el): el is HTMLElement => el !== null)
  }
}
