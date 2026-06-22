/**
 * Editable keyboard shortcuts. Every discrete app command has a built-in
 * default binding; the user can rebind any of them in Settings. Overrides live
 * in AppSettings.keybindings (command id → canonical string) and merge over the
 * defaults below.
 *
 * A binding is always the platform modifier (⌘ on macOS, Ctrl elsewhere) plus
 * an optional Shift plus one key. Alt is intentionally excluded so AltGr layouts
 * keep typing (same rule as lib/keys.ts isMod). Tab-by-number (⌘1–9) and arrow
 * tab navigation stay fixed — they are ranges/navigation, not single commands.
 */

const isMac = (): boolean => window.api.platform === 'darwin'

export type CommandId =
  | 'palette'
  | 'newTab'
  | 'closeTab'
  | 'split'
  | 'toggleSidebar'
  | 'find'
  | 'clear'
  | 'saveScrollback'
  | 'prevTab'
  | 'nextTab'
  | 'shortcuts'
  | 'newSnippet'
  | 'newRunbook'
  | 'newConnection'

export interface CommandDef {
  id: CommandId
  /** i18n key + English fallback for the action label. */
  labelKey: string
  label: string
  /** Built-in binding, canonical form (e.g. "Mod+Shift+s"). */
  defaultBinding: string
  /**
   * Where the binding is dispatched: 'window' commands are handled by App's
   * window keydown handler; 'terminal' commands are caught inside the focused
   * TerminalPane (find / save scrollback) before they reach the shell.
   */
  scope: 'window' | 'terminal'
}

export const COMMANDS: CommandDef[] = [
  { id: 'palette', labelKey: 'shortcut.palette', label: 'Command palette (snippets, runbooks, connections)', defaultBinding: 'Mod+p', scope: 'window' },
  { id: 'newTab', labelKey: 'shortcut.newTab', label: 'New tab', defaultBinding: 'Mod+t', scope: 'window' },
  { id: 'closeTab', labelKey: 'shortcut.closeTab', label: 'Close tab (or the focused pane in a split)', defaultBinding: 'Mod+w', scope: 'window' },
  { id: 'split', labelKey: 'shortcut.split', label: 'Split pane', defaultBinding: 'Mod+d', scope: 'window' },
  { id: 'toggleSidebar', labelKey: 'shortcut.toggleSidebar', label: 'Toggle library sidebar', defaultBinding: 'Mod+b', scope: 'window' },
  { id: 'find', labelKey: 'shortcut.find', label: 'Find in scrollback', defaultBinding: 'Mod+f', scope: 'terminal' },
  { id: 'clear', labelKey: 'shortcut.clear', label: 'Clear terminal (screen and scrollback)', defaultBinding: 'Mod+k', scope: 'terminal' },
  { id: 'saveScrollback', labelKey: 'shortcut.saveScrollback', label: 'Save scrollback to a file', defaultBinding: 'Mod+s', scope: 'terminal' },
  { id: 'prevTab', labelKey: 'shortcut.prevTab', label: 'Previous tab', defaultBinding: 'Mod+[', scope: 'window' },
  { id: 'nextTab', labelKey: 'shortcut.nextTab', label: 'Next tab', defaultBinding: 'Mod+]', scope: 'window' },
  { id: 'shortcuts', labelKey: 'shortcut.shortcuts', label: 'Show keyboard shortcuts', defaultBinding: 'Mod+/', scope: 'window' },
  { id: 'newSnippet', labelKey: 'sidebar.newSnippet', label: 'New snippet', defaultBinding: 'Mod+Shift+s', scope: 'window' },
  { id: 'newRunbook', labelKey: 'sidebar.newRunbook', label: 'New runbook', defaultBinding: 'Mod+Shift+r', scope: 'window' },
  { id: 'newConnection', labelKey: 'sidebar.newConnection', label: 'New connection', defaultBinding: 'Mod+Shift+c', scope: 'window' }
]

const DEFAULTS: Record<string, string> = Object.fromEntries(
  COMMANDS.map((c) => [c.id, c.defaultBinding])
)

/** The command ids handled by App's window keydown handler. */
export const WINDOW_COMMAND_IDS: CommandId[] = COMMANDS.filter((c) => c.scope === 'window').map(
  (c) => c.id
)

/** A user override wins over the built-in default. */
export function effectiveBinding(
  keybindings: Record<string, string> | undefined,
  id: CommandId
): string {
  return (keybindings && keybindings[id]) || DEFAULTS[id]
}

export interface Binding {
  /** Always true: the platform modifier (⌘/Ctrl) is required. */
  mod: boolean
  shift: boolean
  /** Lowercased single key, e.g. 'k', '/', '['. */
  key: string
}

export function parseBinding(s: string): Binding | null {
  if (!s) return null
  let mod = false
  let shift = false
  let key = ''
  for (const part of s.split('+')) {
    const t = part.trim()
    const tl = t.toLowerCase()
    if (tl === 'mod') mod = true
    else if (tl === 'shift') shift = true
    else if (t) key = tl
  }
  return key ? { mod, shift, key } : null
}

export function bindingToString(b: Binding): string {
  return `${b.mod ? 'Mod+' : ''}${b.shift ? 'Shift+' : ''}${b.key}`
}

/** Does this keyboard event match the given binding on the current platform? */
export function matchEvent(event: KeyboardEvent, b: Binding): boolean {
  const mod = isMac() ? event.metaKey : event.ctrlKey
  if (mod !== b.mod) return false
  if (event.altKey) return false
  if (event.shiftKey !== b.shift) return false
  return event.key.toLowerCase() === b.key
}

/** True when the event matches the effective binding for a single command. */
export function commandMatches(
  event: KeyboardEvent,
  keybindings: Record<string, string> | undefined,
  id: CommandId
): boolean {
  const b = parseBinding(effectiveBinding(keybindings, id))
  return b ? matchEvent(event, b) : false
}

/** The first window-scoped command whose binding matches, or null. */
export function matchWindowCommand(
  event: KeyboardEvent,
  keybindings: Record<string, string> | undefined
): CommandId | null {
  for (const id of WINDOW_COMMAND_IDS) {
    if (commandMatches(event, keybindings, id)) return id
  }
  return null
}

/**
 * Whether a mod+key event belongs to the app shell (so the terminal should let
 * it bubble to the window handler instead of sending it to the shell). Covers
 * every window command plus the fixed tab-number / arrow navigation.
 */
export function isWindowShortcutEvent(
  event: KeyboardEvent,
  keybindings: Record<string, string> | undefined
): boolean {
  if (matchWindowCommand(event, keybindings)) return true
  const key = event.key.toLowerCase()
  if (!event.shiftKey && /^[1-9]$/.test(key)) return true
  return key === 'arrowleft' || key === 'arrowright'
}

/**
 * Build a binding from a captured keydown, or null if it isn't a usable combo
 * (lone modifier, or no ⌘/Ctrl — plain keys must keep reaching the shell).
 */
export function bindingFromEvent(event: KeyboardEvent): Binding | null {
  const k = event.key
  if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta' || k === 'CapsLock') {
    return null
  }
  const mod = isMac() ? event.metaKey : event.ctrlKey
  if (!mod || event.altKey) return null
  return { mod: true, shift: event.shiftKey, key: k.toLowerCase() }
}

function keyLabel(key: string): string {
  if (key === 'arrowleft') return '←'
  if (key === 'arrowright') return '→'
  if (key === ' ') return 'Space'
  return key.length === 1 ? key.toUpperCase() : key
}

/** Human-readable label for a binding, e.g. "⌘⇧S" on macOS, "Ctrl+Shift+S" elsewhere. */
export function formatBinding(s: string, mac: boolean = isMac()): string {
  const b = parseBinding(s)
  if (!b) return s
  if (mac) {
    return `${b.mod ? '⌘' : ''}${b.shift ? '⇧' : ''}${keyLabel(b.key)}`
  }
  const parts: string[] = []
  if (b.mod) parts.push('Ctrl')
  if (b.shift) parts.push('Shift')
  parts.push(keyLabel(b.key))
  return parts.join('+')
}

/**
 * If `candidate` is already taken by another command (or by fixed tab/arrow
 * navigation), return that command's id (or 'navigation'); otherwise null.
 */
export function findConflict(
  keybindings: Record<string, string> | undefined,
  candidate: Binding,
  exceptId: CommandId
): CommandId | 'navigation' | null {
  for (const c of COMMANDS) {
    if (c.id === exceptId) continue
    const b = parseBinding(effectiveBinding(keybindings, c.id))
    if (b && b.mod === candidate.mod && b.shift === candidate.shift && b.key === candidate.key) {
      return c.id
    }
  }
  if (!candidate.shift && /^[1-9]$/.test(candidate.key)) return 'navigation'
  if (candidate.key === 'arrowleft' || candidate.key === 'arrowright') return 'navigation'
  return null
}
