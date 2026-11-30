import type { DatabaseSync } from 'node:sqlite'
import type { Settings } from '../../shared/types'

export const DEFAULT_SETTINGS: Settings = {
  shortcut: 'Alt+Shift+Space',
  silenceSeconds: 2,
  locale: '',
}

const SILENCE_RANGE = { min: 1, max: 10 }

export function validateSettings(patch: Partial<Settings>): Partial<Settings> {
  if (patch.shortcut !== undefined && !patch.shortcut.trim()) throw new Error('Shortcut cannot be empty')
  if (
    patch.silenceSeconds !== undefined &&
    !(patch.silenceSeconds >= SILENCE_RANGE.min && patch.silenceSeconds <= SILENCE_RANGE.max)
  ) {
    throw new Error(`Silence timeout must be between ${SILENCE_RANGE.min} and ${SILENCE_RANGE.max} seconds`)
  }
  return patch
}

export class SettingsStore {
  constructor(private readonly db: DatabaseSync) {}

  get(): Settings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as unknown as { key: string; value: string }[]
    const stored = Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]))
    return { ...DEFAULT_SETTINGS, ...stored }
  }

  update(patch: Partial<Settings>): Settings {
    validateSettings(patch)
    const upsert = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) upsert.run(key, JSON.stringify(value))
    }
    return this.get()
  }
}
