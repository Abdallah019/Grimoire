const isMac = window.api.platform === 'darwin'

/** Human-readable modifier prefix for hints, e.g. "⌘T" / "Ctrl+T". */
export const modLabel = isMac ? '⌘' : 'Ctrl+'

/** mod = Cmd on macOS, Ctrl elsewhere. Alt excluded so AltGr layouts still type. */
export function isMod(event: KeyboardEvent): boolean {
  return (isMac ? event.metaKey : event.ctrlKey) && !event.altKey
}

/**
 * mod+<key> combos owned by the app shell (palette, tabs, split, sidebar).
 * TerminalPane returns these to the browser so they bubble to the window
 * handler instead of being sent to the shell as control characters.
 * Digit keys 1-9, [ ], and the arrow keys are added for tab switching.
 */
export const APP_SHORTCUT_KEYS: ReadonlySet<string> = new Set([
  'k', 't', 'w', 'd', 'b', '/',
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '[', ']', 'arrowleft', 'arrowright'
])
