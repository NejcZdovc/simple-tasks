export interface KeyPress {
  code: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

const NAMED_CODES: Record<string, string> = {
  Space: 'Space',
  Enter: 'Return',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
}

const SYMBOLS: Record<string, string> = {
  Command: '⌘',
  Control: '⌃',
  Alt: '⌥',
  Shift: '⇧',
  Space: 'Space',
  Return: '↩',
  Tab: '⇥',
  Backspace: '⌫',
  Delete: '⌦',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
}

/**
 * Maps a key press to an Electron accelerator. Uses `code`, not `key`, because Option changes
 * the produced character on macOS. Returns null for presses that cannot be a global shortcut:
 * modifier-only presses, and keys without a modifier (or with only Shift) other than F-keys.
 */
export function acceleratorFromKeyPress(press: KeyPress): string | null {
  const key = keyName(press.code)
  if (!key) return null

  const modifiers = [
    press.metaKey && 'Command',
    press.ctrlKey && 'Control',
    press.altKey && 'Alt',
    press.shiftKey && 'Shift',
  ].filter((modifier): modifier is string => Boolean(modifier))

  const isFunctionKey = /^F\d{1,2}$/.test(key)
  const hasRealModifier = press.metaKey || press.ctrlKey || press.altKey
  if (!isFunctionKey && !hasRealModifier) return null

  return [...modifiers, key].join('+')
}

function keyName(code: string): string | null {
  const letter = /^Key([A-Z])$/.exec(code)
  if (letter) return letter[1]
  const digit = /^Digit(\d)$/.exec(code)
  if (digit) return digit[1]
  if (/^F\d{1,2}$/.test(code)) return code
  return NAMED_CODES[code] ?? null
}

/** Renders an accelerator the way macOS menus do, e.g. `Alt+Shift+Space` → `⌥⇧Space`. */
export function formatAccelerator(accelerator: string): string {
  return accelerator
    .split('+')
    .map((part) => SYMBOLS[part] ?? part)
    .join('')
}
