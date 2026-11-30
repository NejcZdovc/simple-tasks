import type { HudState } from '../../shared/types'
import { h, icon } from './dom'
import { taskMeta } from './task-meta'

const root = document.getElementById('hud')!
const BAR_WEIGHTS = [0.55, 0.8, 1, 0.8, 0.55]
let bars: HTMLElement[] = []

function levelMeter(): HTMLElement {
  bars = BAR_WEIGHTS.map(() => h('span', { class: 'level-bar w-[3px] rounded-full bg-red', style: 'height:4px' }))
  return h(
    'div',
    { class: 'flex items-center justify-center gap-[3px] w-8 h-8 rounded-full bg-red/15 shrink-0' },
    ...bars,
  )
}

function transcriptLine(text: string, placeholder: string): HTMLElement {
  return h(
    'p',
    { class: `text-[13px] leading-snug line-clamp-2 ${text ? 'text-text-primary' : 'text-text-muted'}` },
    text || placeholder,
  )
}

function header(title: string, ...actions: (HTMLElement | null)[]): HTMLElement {
  return h(
    'div',
    { class: 'flex items-center justify-between gap-3 mb-1' },
    h('span', { class: 'text-[11px] font-semibold uppercase tracking-wider text-text-muted whitespace-nowrap' }, title),
    h('div', { class: 'flex items-center gap-1.5' }, ...actions),
  )
}

const button = (label: string, onclick: () => void, extra = '') =>
  h('button', { type: 'button', class: `btn ${extra}`, onclick }, label)

function render(state: HudState) {
  root.replaceChildren(...view(state))
  window.hudApi.resize(document.body.scrollHeight)
}

function view(state: HudState): HTMLElement[] {
  switch (state.kind) {
    case 'listening':
      return [
        h(
          'div',
          { class: 'flex items-start gap-3' },
          levelMeter(),
          h(
            'div',
            { class: 'flex-1 min-w-0' },
            header(
              state.ready ? 'Listening' : 'Starting',
              button('Cancel', () => window.hudApi.cancel(), 'btn-ghost'),
              button('Done', () => window.hudApi.stop(), 'btn-primary'),
            ),
            transcriptLine(
              state.text,
              state.ready
                ? 'Say the task, when it is due, a category and any blockers…'
                : 'Waiting for microphone access…',
            ),
          ),
        ),
      ]
    case 'processing':
      return [
        h(
          'div',
          { class: 'flex items-start gap-3' },
          h(
            'div',
            { class: 'w-8 h-8 flex items-center justify-center shrink-0' },
            h('span', { class: 'spinner w-5 h-5 rounded-full border-2 border-accent/30 border-t-accent' }),
          ),
          h(
            'div',
            { class: 'flex-1 min-w-0' },
            header(
              'Understanding',
              button('Cancel', () => window.hudApi.cancel(), 'btn-ghost'),
            ),
            transcriptLine(state.text, ''),
          ),
        ),
      ]
    case 'saved':
      return [
        h(
          'div',
          { class: 'flex items-start gap-3' },
          h(
            'div',
            { class: 'w-8 h-8 rounded-full bg-green/15 text-green flex items-center justify-center shrink-0' },
            icon('check', 'w-4 h-4'),
          ),
          h(
            'div',
            { class: 'flex-1 min-w-0' },
            header(
              'Task saved',
              button('Undo', () => window.hudApi.undo(), 'btn-ghost'),
              button('Edit', () => window.hudApi.edit()),
            ),
            h('p', { class: 'text-[14px] font-medium truncate' }, state.task.title),
            h('div', { class: 'flex flex-wrap items-center gap-2 mt-1.5' }, ...taskMeta(state.task)),
            state.usedModel
              ? null
              : h(
                  'p',
                  { class: 'text-[11px] text-text-muted mt-1.5' },
                  'Apple Intelligence is off, so basic rules were used.',
                ),
          ),
        ),
      ]
    case 'empty':
      return [
        h(
          'div',
          { class: 'flex items-center gap-3' },
          h(
            'div',
            { class: 'w-8 h-8 rounded-full bg-white/5 text-text-muted flex items-center justify-center' },
            icon('mic', 'w-4 h-4'),
          ),
          h('p', { class: 'text-text-secondary' }, "Didn't catch anything. Press the shortcut and try again."),
        ),
      ]
    case 'error': {
      const permission = state.permission
      return [
        h(
          'div',
          { class: 'flex items-start gap-3' },
          h(
            'div',
            { class: 'w-8 h-8 rounded-full bg-red/15 text-red flex items-center justify-center shrink-0' },
            icon('x', 'w-4 h-4'),
          ),
          h(
            'div',
            { class: 'flex-1 min-w-0' },
            header(
              'Could not record',
              permission ? button('Open Privacy Settings', () => window.hudApi.openPrivacySettings(permission)) : null,
              button('Dismiss', () => window.hudApi.dismiss(), 'btn-ghost'),
            ),
            h('p', { class: 'text-text-secondary leading-snug' }, state.message),
          ),
        ),
      ]
    }
  }
}

window.hudApi.onState(render)
window.hudApi.onLevel((level) => {
  bars.forEach((bar, i) => {
    bar.style.height = `${4 + level * 20 * BAR_WEIGHTS[i]}px`
  })
})
root.addEventListener('mouseenter', () => window.hudApi.hover(true))
root.addEventListener('mouseleave', () => window.hudApi.hover(false))
