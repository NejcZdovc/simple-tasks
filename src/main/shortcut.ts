import { globalShortcut } from 'electron'
import { formatAccelerator } from '../shared/accelerator'

/** Owns the single global "record a task" shortcut. */
export class ShortcutManager {
  private current: string | null = null
  private suspended = false

  constructor(private readonly onPress: () => void) {}

  /** Registers `accelerator`, restoring the previous one and throwing if macOS refuses it. */
  apply(accelerator: string) {
    const previous = this.current
    if (previous) globalShortcut.unregister(previous)

    if (!globalShortcut.register(accelerator, this.onPress)) {
      if (previous) globalShortcut.register(previous, this.onPress)
      throw new Error(`${formatAccelerator(accelerator)} is already used by another app`)
    }
    this.current = accelerator
  }

  /** Lets the settings recorder capture the current shortcut without triggering a recording. */
  suspend(suspended: boolean) {
    if (suspended === this.suspended || !this.current) return
    this.suspended = suspended
    if (suspended) globalShortcut.unregister(this.current)
    else globalShortcut.register(this.current, this.onPress)
  }
}
