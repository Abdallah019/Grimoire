/**
 * Per-machine UI persistence in localStorage (synchronous, offline — ADR 0003).
 * Used for workspace-layout restore and in-progress runbook progress so a quit,
 * reboot, or crash doesn't lose the session.
 */

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // quota or serialization failure — non-fatal
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

// ---- Workspace layout ----

const WORKSPACE_KEY = 'grimoire.workspace'
/** Mirrors AppSettings.restoreTabsOnLaunch so the synchronous reducer init can read it. */
const RESTORE_PREF_KEY = 'grimoire.restoreTabsOnLaunch'

export interface WorkspaceSnapshot {
  tabs: Array<{
    title: string
    broadcastInput: boolean
    activeSessionIndex: number
    sessions: Array<{ title: string; sshHost?: string; sshOptions?: string; color?: string; cwd?: string }>
  }>
  activeTabIndex: number
}

export const loadWorkspaceSnapshot = (): WorkspaceSnapshot | null => read(WORKSPACE_KEY)
export const saveWorkspaceSnapshot = (snap: WorkspaceSnapshot): void => write(WORKSPACE_KEY, snap)
export const clearWorkspaceSnapshot = (): void => remove(WORKSPACE_KEY)

export const restorePrefEnabled = (): boolean => read<boolean>(RESTORE_PREF_KEY) !== false
export const setRestorePref = (enabled: boolean): void => write(RESTORE_PREF_KEY, enabled)

// ---- Runbook progress ----

export interface RunbookProgress {
  filled: Record<string, string> | null
  statuses: Array<'pending' | 'current' | 'done' | 'skipped'>
  currentIdx: number
}

const runbookKey = (id: string): string => `grimoire.runbook.${id}`
export const loadRunbookProgress = (id: string): RunbookProgress | null => read(runbookKey(id))
export const saveRunbookProgress = (id: string, p: RunbookProgress): void => write(runbookKey(id), p)
export const clearRunbookProgress = (id: string): void => remove(runbookKey(id))

// ---- Active runbook pointer (which runbook to reopen on launch) ----

const ACTIVE_RUNBOOK_KEY = 'grimoire.activeRunbook'
export const loadActiveRunbookId = (): string | null => read(ACTIVE_RUNBOOK_KEY)
export const saveActiveRunbookId = (id: string | null): void =>
  id ? write(ACTIVE_RUNBOOK_KEY, id) : remove(ACTIVE_RUNBOOK_KEY)

// ---- Commands typed this session (incl. inside ssh) — for the history picker ----

const SESSION_CMDS_KEY = 'grimoire.sessionCommands'
const SESSION_CMDS_CAP = 200

export const loadSessionCommands = (): string[] => read<string[]>(SESSION_CMDS_KEY) ?? []

export function addSessionCommand(cmd: string): void {
  const c = cmd.trim()
  if (c.length < 3 || c.length > 500) return
  const list = loadSessionCommands().filter((x) => x !== c)
  list.unshift(c)
  write(SESSION_CMDS_KEY, list.slice(0, SESSION_CMDS_CAP))
}
