const isMac = window.api.platform === 'darwin'

/** Human-readable modifier prefix for hints, e.g. "⌘T" / "Ctrl+T". */
export const modLabel = isMac ? '⌘' : 'Ctrl+'

/** Human-readable Alt/Option prefix for hints, e.g. "⌥" / "Alt+". */
export const altLabel = isMac ? '⌥' : 'Alt+'

/** mod = Cmd on macOS, Ctrl elsewhere. Alt excluded so AltGr layouts still type. */
export function isMod(event: KeyboardEvent): boolean {
  return (isMac ? event.metaKey : event.ctrlKey) && !event.altKey
}

const ARROWS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown'])

/**
 * The fixed split-pane navigation gesture: mod + Alt/Option + an arrow. Kept out
 * of the rebindable keybinding system (which excludes Alt on purpose) and out of
 * isMod, so it never collides with the shell's own Option+Arrow word-jump.
 */
export function isPaneNav(event: KeyboardEvent): boolean {
  const mod = isMac ? event.metaKey : event.ctrlKey
  return mod && event.altKey && !event.shiftKey && ARROWS.has(event.key.toLowerCase())
}
