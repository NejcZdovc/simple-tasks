import { acceleratorFromKeyPress, formatAccelerator, type KeyPress } from '../src/shared/accelerator'

const press = (code: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
})

describe('acceleratorFromKeyPress', () => {
  it('builds modifier+key accelerators from physical key codes', () => {
    expect(acceleratorFromKeyPress(press('Space', { altKey: true, shiftKey: true }))).toBe('Alt+Shift+Space')
    expect(acceleratorFromKeyPress(press('KeyT', { metaKey: true, ctrlKey: true }))).toBe('Command+Control+T')
    expect(acceleratorFromKeyPress(press('Digit5', { ctrlKey: true }))).toBe('Control+5')
    expect(acceleratorFromKeyPress(press('Slash', { metaKey: true }))).toBe('Command+/')
  })

  it('allows bare function keys', () => {
    expect(acceleratorFromKeyPress(press('F13'))).toBe('F13')
  })

  it('rejects modifier-only presses and keys without a real modifier', () => {
    expect(acceleratorFromKeyPress(press('ShiftLeft', { shiftKey: true }))).toBeNull()
    expect(acceleratorFromKeyPress(press('KeyA'))).toBeNull()
    expect(acceleratorFromKeyPress(press('KeyA', { shiftKey: true }))).toBeNull()
    expect(acceleratorFromKeyPress(press('IntlBackslash', { metaKey: true }))).toBeNull()
  })
})

describe('formatAccelerator', () => {
  it('uses macOS menu symbols', () => {
    expect(formatAccelerator('Alt+Shift+Space')).toBe('⌥⇧Space')
    expect(formatAccelerator('Command+Control+Up')).toBe('⌘⌃↑')
  })
})
