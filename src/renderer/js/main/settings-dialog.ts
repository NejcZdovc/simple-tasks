import { acceleratorFromKeyPress, formatAccelerator } from '../../../shared/accelerator'
import { nextCategoryColor } from '../../../shared/palette'
import type { Category, SettingsSnapshot, VoiceStatus } from '../../../shared/types'
import { errorMessage, h, icon } from '../dom'
import { attempt } from './toast'

const SILENCE_OPTIONS = [1.5, 2, 3, 4, 6]

const section = (title: string, ...children: (HTMLElement | null)[]) =>
  h('section', { class: 'flex flex-col gap-2' }, h('h3', { class: 'field-label mb-0' }, title), ...children)

const row = (labelText: string, hint: string | null, control: HTMLElement) =>
  h(
    'div',
    { class: 'flex items-center justify-between gap-4' },
    h(
      'div',
      { class: 'min-w-0' },
      h('p', { class: 'text-[13px]' }, labelText),
      hint ? h('p', { class: 'text-[11px] text-text-muted mt-0.5' }, hint) : null,
    ),
    control,
  )

export class SettingsDialog {
  private snapshot: SettingsSnapshot | null = null
  private categories: Category[] = []
  private voice: VoiceStatus | { error: string } | 'loading' = 'loading'

  constructor(private readonly dialog: HTMLDialogElement) {
    dialog.addEventListener('close', () => this.endRecording?.())
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close()
    })
  }

  get isOpen(): boolean {
    return this.dialog.open
  }

  async open() {
    await this.reload()
    if (!this.dialog.open) this.dialog.showModal()
    // Spawns the helper, so it loads after the dialog is already visible.
    this.voice = 'loading'
    this.voice = await window.api.voiceStatus().catch((error: unknown) => ({ error: errorMessage(error) }))
    this.render()
  }

  /** Called when settings or categories change while the dialog is open. */
  async reload() {
    const [snapshot, categories] = await Promise.all([window.api.getSettings(), window.api.listCategories()])
    this.snapshot = snapshot
    this.categories = categories
    this.render()
  }

  private voiceSummary(): HTMLElement {
    const voice = this.voice
    const text =
      voice === 'loading'
        ? 'Checking Apple Intelligence…'
        : 'error' in voice
          ? `The voice helper could not be started: ${voice.error}`
          : voice.modelAvailable
            ? 'Apple Intelligence is on: tasks are understood by the on-device model.'
            : 'Apple Intelligence is off: tasks are parsed with basic rules. Turn it on in System Settings for better results.'
    const tone =
      voice !== 'loading' && 'modelAvailable' in voice && voice.modelAvailable ? 'text-green' : 'text-text-muted'
    return h('p', { class: `text-[11px] ${tone}` }, text)
  }

  private render() {
    const { settings, openAtLogin } = this.snapshot!
    const voice = this.voice !== 'loading' && 'locales' in this.voice ? this.voice : null
    const shortcutError = h('p', { class: 'text-[11px] text-red hidden', role: 'alert' })

    this.dialog.replaceChildren(
      h(
        'div',
        { class: 'flex items-center justify-between px-5 py-3.5 border-b border-border' },
        h('h2', { class: 'text-[15px] font-semibold' }, 'Settings'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost px-1.5',
            'aria-label': 'Close',
            onclick: () => this.dialog.close(),
          },
          icon('x'),
        ),
      ),
      h(
        'div',
        { class: 'px-5 py-4 flex flex-col gap-6 overflow-y-auto max-h-[calc(85vh-60px)]' },
        section(
          'Recording',
          row(
            'Shortcut',
            'Press once to start, again to stop early.',
            this.shortcutButton(settings.shortcut, shortcutError),
          ),
          shortcutError,
          row('Stop after silence', null, this.silenceSelect(settings.silenceSeconds)),
          row('Speech language', null, this.localeSelect(settings.locale, voice)),
          this.voiceSummary(),
        ),
        section(
          'Permissions',
          h(
            'div',
            { class: 'flex gap-2' },
            h(
              'button',
              { type: 'button', class: 'btn', onclick: () => window.api.openPrivacySettings('microphone') },
              'Microphone…',
            ),
            h(
              'button',
              { type: 'button', class: 'btn', onclick: () => window.api.openPrivacySettings('speech') },
              'Speech Recognition…',
            ),
          ),
        ),
        section('General', row('Open at login', null, this.loginToggle(openAtLogin))),
        section('Categories', ...this.categoryRows(), this.newCategoryInput()),
      ),
    )
  }

  /** Click, then press the new combination. The global shortcut is suspended meanwhile so it can be re-pressed. */
  private shortcutButton(shortcut: string, errorEl: HTMLElement): HTMLButtonElement {
    const button = h(
      'button',
      { type: 'button', class: 'btn min-w-[120px] justify-center' },
      formatAccelerator(shortcut),
    )

    const onKey = async (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const accelerator = event.key === 'Escape' ? null : acceleratorFromKeyPress(event)
      if (event.key !== 'Escape' && !accelerator) return

      this.endRecording?.()
      button.textContent = formatAccelerator(accelerator ?? shortcut)
      if (!accelerator) return
      try {
        this.snapshot = await window.api.updateSettings({ shortcut: accelerator })
        errorEl.classList.add('hidden')
        this.render()
      } catch (error) {
        errorEl.textContent = errorMessage(error)
        errorEl.classList.remove('hidden')
        button.textContent = formatAccelerator(shortcut)
      }
    }

    button.addEventListener('click', () => {
      if (this.endRecording) return
      button.textContent = 'Press keys… (Esc to cancel)'
      button.classList.add('btn-primary')
      window.api.suspendShortcut(true)
      document.addEventListener('keydown', onKey, { capture: true })
      this.endRecording = () => {
        document.removeEventListener('keydown', onKey, { capture: true })
        window.api.suspendShortcut(false)
        button.classList.remove('btn-primary')
        this.endRecording = null
      }
    })
    return button
  }

  private endRecording: (() => void) | null = null

  private silenceSelect(current: number): HTMLSelectElement {
    const select = h(
      'select',
      { class: 'field select w-[110px]' },
      ...SILENCE_OPTIONS.map((seconds) =>
        h('option', { value: String(seconds), selected: seconds === current }, `${seconds} s`),
      ),
    )
    select.addEventListener('change', async () => {
      this.snapshot = await attempt(() => window.api.updateSettings({ silenceSeconds: Number(select.value) }))
    })
    return select
  }

  private localeSelect(current: string, voice: VoiceStatus | null): HTMLSelectElement {
    const locales = voice?.locales ?? []
    const select = h(
      'select',
      { class: 'field select w-[180px]' },
      h('option', { value: '', selected: current === '' }, `System (${voice?.defaultLocale ?? 'default'})`),
      ...locales.map((locale) => h('option', { value: locale, selected: locale === current }, locale)),
    )
    select.addEventListener('change', async () => {
      this.snapshot = await attempt(() => window.api.updateSettings({ locale: select.value }))
    })
    return select
  }

  private loginToggle(openAtLogin: boolean): HTMLInputElement {
    const checkbox = h('input', { type: 'checkbox', class: 'w-4 h-4 accent-accent', checked: openAtLogin })
    checkbox.addEventListener('change', async () => {
      this.snapshot = await attempt(() => window.api.setOpenAtLogin(checkbox.checked))
    })
    return checkbox
  }

  private categoryRows(): HTMLElement[] {
    return this.categories.map((category) => {
      const swatch = h('button', {
        type: 'button',
        class: 'w-4 h-4 rounded-full shrink-0 ring-1 ring-white/10',
        style: `background:${category.color}`,
        title: 'Change colour',
        onclick: async () => {
          const next = nextCategoryColor(category.color)
          await attempt(() => window.api.updateCategory(category.id, { color: next }))
        },
      })
      const name = h('input', {
        type: 'text',
        class: 'field py-1',
        value: category.name,
        'aria-label': 'Category name',
      })
      name.addEventListener('change', () => attempt(() => window.api.updateCategory(category.id, { name: name.value })))
      const remove = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-ghost px-1.5',
          'aria-label': `Delete ${category.name}`,
          title: 'Delete category (tasks keep existing, uncategorised)',
          onclick: () => attempt(() => window.api.deleteCategory(category.id)),
        },
        icon('trash'),
      )
      return h(
        'div',
        { class: 'flex items-center gap-2.5' },
        swatch,
        name,
        h('span', { class: 'text-[11px] text-text-muted w-14 text-right shrink-0' }, `${category.openCount} open`),
        remove,
      )
    })
  }

  private newCategoryInput(): HTMLInputElement {
    const input = h('input', { type: 'text', class: 'field', placeholder: 'Add a category and press Enter' })
    input.addEventListener('keydown', async (event) => {
      if (event.key !== 'Enter' || !input.value.trim()) return
      await attempt(() => window.api.createCategory(input.value))
      input.value = ''
    })
    return input
  }
}
