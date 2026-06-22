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
    /** User-supplied tab name, so a renamed/named tab survives restart. */
    customTitle?: string
    activeSessionIndex: number
    sessions: Array<{
      title: string
      /** User-supplied pane name, so a named split pane survives restart. */
      customTitle?: string
      sshHost?: string
      sshOptions?: string
      color?: string
      cwd?: string
      shell?: string
    }>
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

// ---- User-created library folders, per section ----
// Folders are normally derived from each item's `folder` field, so an empty one
// can't exist. This lets a user create a folder up front (and keep it after its
// items leave) by remembering the names per section. Per-machine, like the rest.

export interface ExtraFolders {
  snippets: string[]
  runbooks: string[]
  connections: string[]
}

const EXTRA_FOLDERS_KEY = 'grimoire.extraFolders'

export const loadExtraFolders = (): ExtraFolders => {
  const v = read<Partial<ExtraFolders>>(EXTRA_FOLDERS_KEY)
  return {
    snippets: v?.snippets ?? [],
    runbooks: v?.runbooks ?? [],
    connections: v?.connections ?? []
  }
}

export const saveExtraFolders = (m: ExtraFolders): void => write(EXTRA_FOLDERS_KEY, m)

// ---- Resizable panels (sidebar width, settings modal size) ----
// Sizes are remembered per-machine and clamped to sane bounds so a stored value
// can never leave a panel unusably small or push the terminal off-screen.

export const SIDEBAR_MIN = 180
export const SIDEBAR_MAX = 640
const SIDEBAR_WIDTH_KEY = 'grimoire.sidebarWidth'

export const loadSidebarWidth = (): number => {
  const w = read<number>(SIDEBAR_WIDTH_KEY)
  if (typeof w !== 'number' || !Number.isFinite(w)) return 260
  return Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, w))
}
export const saveSidebarWidth = (w: number): void => write(SIDEBAR_WIDTH_KEY, w)

export interface PanelSize { w: number; h: number }
const SETTINGS_SIZE_KEY = 'grimoire.settingsSize'

export const loadSettingsSize = (): PanelSize | null => {
  const s = read<PanelSize>(SETTINGS_SIZE_KEY)
  if (!s || typeof s.w !== 'number' || typeof s.h !== 'number') return null
  return s
}
export const saveSettingsSize = (size: PanelSize): void => write(SETTINGS_SIZE_KEY, size)
