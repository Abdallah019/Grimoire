/** Domain types — names follow CONTEXT.md. Library items are stored as portable JSON files. */

/** A named fillable slot in a command. Values are NOT stored here (see values store). */
export interface Placeholder {
  key: string
  /** Friendly label shown in the fill form instead of the raw key. */
  label?: string
  /** Pre-filled value when there's no last-used value yet. */
  default?: string
  /** Fixed choices — renders a dropdown instead of a free text field. */
  options?: string[]
  /** Masked input; the value is kept in the OS keychain, never in plain files (gap 36). */
  secret?: boolean
}

/** A single saved command with placeholders. */
export interface Snippet {
  id: string
  name: string
  description?: string
  folder?: string
  /** Command text with `{{key}}` placeholder slots. */
  command: string
  placeholders: Placeholder[]
  /** Require a confirmation before typing this command (gap 38). */
  dangerous?: boolean
  /** Hide the delete button to protect a canonical item (gap 39). */
  locked?: boolean
}

/** One item in a runbook: a description plus an optional command; may be note-only. */
export interface RunbookStep {
  id: string
  title: string
  note?: string
  /** Optional command with `{{key}}` slots; keys resolve from the runbook-level fill. */
  command?: string
  /** Require a confirmation before typing this step's command (gap 38). */
  dangerous?: boolean
}

/** An ordered list of steps for a procedure. Placeholders are filled once, at start. */
export interface Runbook {
  id: string
  name: string
  description?: string
  folder?: string
  /** Optional connection to open as step 0 (the server this runbook targets). */
  connectionId?: string
  placeholders: Placeholder[]
  steps: RunbookStep[]
  /** Hide the delete button to protect a compliance procedure (gap 39). */
  locked?: boolean
}

/** One recorded runbook execution, for the local run log (gap 23). */
export interface RunLogEntry {
  runbookId: string
  name: string
  startedAt: number
  values: Record<string, string>
}

/** One entry in the local activity log of commands typed via the library (gap 37). */
export interface ActivityEntry {
  at: number
  kind: 'snippet' | 'runbook-step'
  name: string
  /** The command TEMPLATE (unfilled), so secret values never reach the log. */
  command: string
}

/** A saved host that opens a terminal tab via the system `ssh` command. */
export interface Connection {
  id: string
  name: string
  folder?: string
  /** Passed as the ssh destination, e.g. "user@10.0.0.5" or a ~/.ssh/config alias. May contain {{placeholders}}. */
  host: string
  /** Optional accent color (CSS color) tinting this connection's tab + pane border. */
  color?: string
  /** Extra ssh arguments, e.g. "-p 2222 -L 8080:localhost:80 -J bastion". */
  sshOptions?: string
  /** Hide the delete button to protect a canonical connection (gap 39). */
  locked?: boolean
}

/** Small fixed palette offered for Connection.color (prod=red, etc.). */
export const CONNECTION_COLORS: ReadonlyArray<{ id: string; value: string }> = [
  { id: 'none', value: '' },
  { id: 'red', value: '#f7768e' },
  { id: 'green', value: '#9ece6a' },
  { id: 'yellow', value: '#e0af68' },
  { id: 'blue', value: '#7aa2f7' },
  { id: 'magenta', value: '#bb9af7' },
  { id: 'cyan', value: '#7dcfff' }
]

export type LibraryKind = 'snippets' | 'runbooks' | 'connections'

export interface LibraryItemMap {
  snippets: Snippet
  runbooks: Runbook
  connections: Connection
}

/** Per-machine memory of placeholder values, keyed by library item id then placeholder key. */
export interface PlaceholderMemory {
  /** Most recent value, used to pre-fill the form. */
  last: string
  /** Older values, most recent first, capped (e.g. 20). */
  history: string[]
}

export type ItemValues = Record<string, PlaceholderMemory>

/** Per-item usage stats, for recency ordering in the palette. */
export interface UsageEntry {
  count: number
  lastUsedAt: number
}

export type UsageMap = Record<string, UsageEntry>

/** User-tunable appearance settings, persisted per machine. */
export interface AppSettings {
  themeId: string
  fontSize: number
  fontFamily: string
  /** Terminal scrollback line count (1000–100000). */
  scrollback: number
  /** Global summon hotkey accelerator (Electron format, e.g. "CommandOrControl+Shift+`"). */
  summonHotkey: string
  /** Copy selected text to clipboard on selection change. */
  copyOnSelect: boolean
  /** Right-click pastes clipboard text. */
  rightClickPaste: boolean
  /** Reopen the previous tabs/connections on launch. */
  restoreTabsOnLaunch: boolean
  /**
   * Opt-in (default off): append a trailing Enter so a command runs the moment
   * it's typed from the library (snippet click) or pasted, instead of waiting
   * for the user to press Enter. Off preserves the ADR 0002 transparency rule
   * (every keystroke visible before it runs). Multi-line text still goes through
   * the paste guard regardless.
   */
  autoRun: boolean
  /** UI language; 'ar' switches the interface to Arabic + RTL (gap 42). */
  language: 'en' | 'ar'
  /**
   * User-customized keyboard shortcuts: command id → canonical binding string
   * (e.g. "Mod+Shift+s"). Only overrides are stored; any command absent here
   * uses its built-in default (see renderer lib/keybindings.ts).
   */
  keybindings: Record<string, string>
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'tokyo-night',
  fontSize: 13,
  fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace',
  scrollback: 10000,
  summonHotkey: 'CommandOrControl+Shift+`',
  copyOnSelect: false,
  rightClickPaste: false,
  restoreTabsOnLaunch: true,
  autoRun: false,
  language: 'en',
  keybindings: {}
}

export interface PtyCreateOptions {
  cols: number
  rows: number
  /** When set, the pty runs `ssh <sshHost>` instead of the default local shell. */
  sshHost?: string
  /** Raw extra ssh arguments (parsed in main), e.g. "-p 2222 -L 8080:localhost:80". */
  sshOptions?: string
  /** Starting directory for the pty; falls back to homedir() when omitted. */
  cwd?: string
  /**
   * Local shell to launch (full path, e.g. "/bin/bash"). Ignored for ssh ptys.
   * Validated in main against the OS allowlist; anything else falls back to the
   * default shell so the renderer can never request an arbitrary binary.
   */
  shell?: string
}

/** Extract `{{key}}` placeholder keys from a command string, in order, deduplicated. */
export function extractPlaceholderKeys(command: string): string[] {
  const keys: string[] = []
  for (const match of command.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)) {
    if (!keys.includes(match[1])) keys.push(match[1])
  }
  return keys
}

/** Substitute `{{key}}` slots in a command with provided values (missing keys left as-is). */
export function fillCommand(command: string, values: Record<string, string>): string {
  return command.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, key: string) =>
    key in values ? values[key] : whole
  )
}
