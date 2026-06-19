const isMac = window.api.platform === 'darwin'

/** Human-readable modifier prefix for hints, e.g. "⌘T" / "Ctrl+T". */
export const modLabel = isMac ? '⌘' : 'Ctrl+'

/** mod = Cmd on macOS, Ctrl elsewhere. Alt excluded so AltGr layouts still type. */
export function isMod(event: KeyboardEvent): boolean {
  return (isMac ? event.metaKey : event.ctrlKey) && !event.altKey
}
