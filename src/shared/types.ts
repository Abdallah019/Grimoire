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
  /** UI language; 'ar' switches the interface to Arabic + RTL (gap 42). */
  language: 'en' | 'ar'
  /**
   * User-customized keyboard shortcuts: command id → canonical binding string
   * (e.g. "Mod+Shift+s"). Only overrides are stored; any command absent here
   * uses its built-in default (see renderer lib/keybindings.ts).
   */
  keybindings: Record<string, string>
  /**
   * Shell for new tabs (a shell-list entry from main), or '' for the system
   * default. Ignored if it's no longer installed.
   */
  defaultShell: string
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
  language: 'en',
  keybindings: {},
  defaultShell: ''
}

/**
 * What xterm needs to know about a Windows pty (its `windowsPty` option).
 * Undefined off Windows, where none of these heuristics apply.
 */
export interface WindowsPtyInfo {
  backend: 'conpty' | 'winpty'
  buildNumber: number
}

/**
 * The Windows build where node-pty switches from winpty to ConPTY. node-pty makes
 * the same check internally against os.release(), so deriving our value from the
 * same string keeps the two in agreement about which backend is actually running.
 */
const CONPTY_MIN_BUILD = 18309

/** ConPTY reflows wrapped lines itself from this build on. */
const CONPTY_REFLOW_BUILD = 21376

/**
 * Derive xterm's `windowsPty` option from `os.release()` ("10.0.19045").
 *
 * Describes **Windows' built-in ConPTY**, the fallback backend. When node-pty's
 * bundled conpty.dll is available the app runs ConPTY in passthrough mode, where
 * the program's own escape sequences reach xterm and none of the workarounds
 * below apply — main passes `undefined` instead (see `conptyPassthroughAvailable`
 * in src/main/pty.ts).
 *
 * xterm gates two Windows-only behaviors on this option, and both matter for
 * full-screen TUIs that redraw constantly:
 *
 * - **Resize.** ConPTY reprints its whole view of the screen after a resize, so
 *   xterm must append blank rows. Told nothing, xterm assumes a Unix pty and
 *   instead pulls lines back *out of* scrollback to fill the new rows — which
 *   ConPTY then reprints on top of, duplicating some lines and losing others.
 * - **Reflow.** Below build {@link CONPTY_REFLOW_BUILD} ConPTY rewraps long lines
 *   itself. xterm must not rewrap them a second time or the text is garbled.
 */
export function windowsPtyInfo(
  platform: string,
  osRelease: string
): WindowsPtyInfo | undefined {
  if (platform !== 'win32') return undefined
  // "10.0.19045" → 19045. An unparseable release falls back to the oldest build
  // that gets ConPTY: the conservative choice, since it leaves reflow disabled.
  const parsed = Number(osRelease.split('.')[2])
  const buildNumber = Number.isInteger(parsed) && parsed > 0 ? parsed : CONPTY_MIN_BUILD
  return {
    backend: buildNumber >= CONPTY_MIN_BUILD ? 'conpty' : 'winpty',
    buildNumber
  }
}

/**
 * Command-line switch main hands the preload (via `additionalArguments`) carrying
 * the {@link WindowsPtyInfo}. xterm needs it when the Terminal is *constructed*,
 * which is far too early for an async IPC round-trip, and the sandboxed preload
 * has no `os.release()` of its own — so it travels as an argv flag instead.
 */
const WINDOWS_PTY_ARG = '--grimoire-windows-pty='

export function encodeWindowsPtyArg(info: WindowsPtyInfo): string {
  return `${WINDOWS_PTY_ARG}${info.backend}:${info.buildNumber}`
}

/** Read back what {@link encodeWindowsPtyArg} wrote; undefined when absent/malformed. */
export function decodeWindowsPtyArg(argv: readonly string[]): WindowsPtyInfo | undefined {
  const arg = argv.find((value) => value.startsWith(WINDOWS_PTY_ARG))
  if (!arg) return undefined
  const [backend, build] = arg.slice(WINDOWS_PTY_ARG.length).split(':')
  const buildNumber = Number(build)
  if (backend !== 'conpty' && backend !== 'winpty') return undefined
  if (!Number.isInteger(buildNumber) || buildNumber <= 0) return undefined
  return { backend, buildNumber }
}

/**
 * pty:create rejects with this in its message when a Connection can't start
 * because no ssh client is installed; the renderer explains how to add one.
 */
export const SSH_NOT_FOUND_ERROR = 'grimoire:ssh-not-found'

/** What pty:create returns: the pty id, and for a local shell which one it ran. */
export interface PtyCreated {
  id: string
  /** The shell-list entry actually launched (the default when none was asked for); undefined for ssh. */
  shell?: string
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
