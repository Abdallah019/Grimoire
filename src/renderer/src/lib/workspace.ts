import type { Connection } from '../contracts'
import type { WorkspaceSnapshot } from './persist'

/** Most terminal panes a single tab can hold (the split layout grids them). */
export const MAX_PANES = 99

/**
 * Hard cap on grid columns. Past ~4 columns a terminal gets too narrow to be
 * useful, so beyond 16 panes the grid grows in rows (which the split layout lets
 * you scroll) rather than ever-thinner columns.
 */
export const MAX_COLS = 4

/**
 * Columns the split grid uses for `count` panes: ceil(√count) so they stay
 * roughly square, capped at MAX_COLS. SplitLayout and App's pane-navigation must
 * agree on this, so it lives here.
 */
export function gridColumns(count: number): number {
  return Math.min(MAX_COLS, Math.max(1, Math.ceil(Math.sqrt(count))))
}

export interface SessionDesc {
  /** Stable pane key, assigned synchronously at session creation. */
  key: string
  /** Pty id; null until pty:create resolves. */
  id: string | null
  /** When set, the pty runs `ssh <sshHost>` instead of the local shell. */
  sshHost?: string
  /** Extra ssh args for this connection (port-forwards, -p, …). */
  sshOptions?: string
  /** Accent color from the connection (tints tab + pane border). */
  color?: string
  /** Starting directory for local shell sessions. */
  cwd?: string
  /** Local shell to launch (full path); undefined uses the system default. */
  shell?: string
  title: string
  /** User-supplied pane name; overrides the live title as a hint in a split. */
  customTitle?: string
}

export interface TabState {
  id: string
  title: string
  /** User-supplied rename; overrides the live session title when set. */
  customTitle?: string
  /** 1 session, or up to MAX_PANES when split. */
  sessions: SessionDesc[]
  /** Key of the focused session within this tab. */
  activeSession: string
  /** True when the tab has unread output since last focus. */
  hasActivity: boolean
}

export interface WorkspaceState {
  tabs: TabState[]
  activeTabId: string | null
}

export type WorkspaceAction =
  | { type: 'new-tab'; cwd?: string; title?: string; shell?: string }
  | { type: 'open-connection'; connection: Connection }
  | { type: 'select-tab'; tabId: string }
  | { type: 'select-tab-by-index'; index: number }
  | { type: 'select-next-tab' }
  | { type: 'select-prev-tab' }
  | { type: 'close-tab'; tabId: string }
  | { type: 'move-tab'; fromId: string; toId: string }
  | { type: 'rename-tab'; tabId: string; title: string }
  | { type: 'rename-session'; sessionKey: string; title: string }
  | { type: 'split-active-tab'; cwd?: string }
  | { type: 'focus-session'; tabId: string; sessionKey: string }
  | { type: 'pty-created'; sessionKey: string; ptyId: string; shell?: string }
  | { type: 'session-exited'; sessionKey: string }
  | { type: 'session-title'; sessionKey: string; title: string }
  | { type: 'tab-activity'; tabId: string }

const uid = (): string => crypto.randomUUID()

interface SessionInit {
  sshHost?: string
  sshOptions?: string
  color?: string
  cwd?: string
  shell?: string
  customTitle?: string
}

function makeSession(title: string, init: SessionInit = {}): SessionDesc {
  return { key: uid(), id: null, title, ...init }
}

interface ShellTabInit {
  cwd?: string
  /** User-supplied tab name from the new-tab dialog (sets customTitle). */
  title?: string
  /** Shell to launch (full path); undefined uses the system default. */
  shell?: string
}

function makeShellTab(init: ShellTabInit = {}): TabState {
  const title = init.title?.trim()
  const session = makeSession(title || 'Shell', { cwd: init.cwd, shell: init.shell })
  return {
    id: uid(),
    title: 'Shell',
    customTitle: title || undefined,
    sessions: [session],
    activeSession: session.key,
    hasActivity: false
  }
}

export function initialWorkspace(): WorkspaceState {
  const tab = makeShellTab()
  return { tabs: [tab], activeTabId: tab.id }
}

/** Capture the restorable shape of the workspace (no live pty ids). */
export function serializeWorkspace(state: WorkspaceState): WorkspaceSnapshot {
  return {
    activeTabIndex: Math.max(0, state.tabs.findIndex((t) => t.id === state.activeTabId)),
    tabs: state.tabs.map((t) => ({
      title: t.title,
      customTitle: t.customTitle,
      activeSessionIndex: Math.max(0, t.sessions.findIndex((s) => s.key === t.activeSession)),
      sessions: t.sessions.map((s) => ({
        title: s.title,
        customTitle: s.customTitle,
        sshHost: s.sshHost,
        sshOptions: s.sshOptions,
        color: s.color,
        cwd: s.cwd,
        shell: s.shell
      }))
    }))
  }
}

/** Rebuild a workspace from a snapshot, minting fresh keys (ptys respawn). */
export function restoreWorkspace(snap: WorkspaceSnapshot): WorkspaceState | null {
  if (!snap?.tabs?.length) return null
  const tabs: TabState[] = snap.tabs
    .filter((t) => t.sessions?.length)
    .map((t) => {
      const sessions = t.sessions.map((s) =>
        makeSession(s.title || 'Shell', {
          sshHost: s.sshHost,
          sshOptions: s.sshOptions,
          color: s.color,
          cwd: s.cwd,
          shell: s.shell,
          customTitle: s.customTitle
        })
      )
      const activeIdx = Math.min(Math.max(0, t.activeSessionIndex), sessions.length - 1)
      return {
        id: uid(),
        title: t.title || 'Shell',
        customTitle: t.customTitle || undefined,
        sessions,
        activeSession: sessions[activeIdx].key,
        hasActivity: false
      }
    })
  if (!tabs.length) return null
  const activeIdx = Math.min(Math.max(0, snap.activeTabIndex), tabs.length - 1)
  return { tabs, activeTabId: tabs[activeIdx].id }
}

function removeTab(state: WorkspaceState, tabId: string): WorkspaceState {
  const index = state.tabs.findIndex((t) => t.id === tabId)
  if (index === -1) return state
  const tabs = state.tabs.filter((t) => t.id !== tabId)
  const activeTabId =
    state.activeTabId === tabId
      ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? null)
      : state.activeTabId
  return { tabs, activeTabId }
}

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'new-tab': {
      const tab = makeShellTab({ cwd: action.cwd, title: action.title, shell: action.shell })
      return { tabs: [...state.tabs, tab], activeTabId: tab.id }
    }
    case 'open-connection': {
      const session = makeSession(action.connection.name, {
        sshHost: action.connection.host,
        sshOptions: action.connection.sshOptions,
        color: action.connection.color
      })
      const tab: TabState = {
        id: uid(),
        title: action.connection.name,
        sessions: [session],
        activeSession: session.key,
        hasActivity: false
      }
      return { tabs: [...state.tabs, tab], activeTabId: tab.id }
    }
    case 'select-tab':
      if (!state.tabs.some((t) => t.id === action.tabId)) return state
      return {
        ...state,
        activeTabId: action.tabId,
        tabs: state.tabs.map((t) =>
          t.id === action.tabId ? { ...t, hasActivity: false } : t
        )
      }
    case 'select-tab-by-index': {
      const idx = action.index >= state.tabs.length ? state.tabs.length - 1 : action.index
      const tab = state.tabs[idx]
      if (!tab) return state
      return {
        ...state,
        activeTabId: tab.id,
        tabs: state.tabs.map((t) => t.id === tab.id ? { ...t, hasActivity: false } : t)
      }
    }
    case 'select-next-tab': {
      if (state.tabs.length === 0) return state
      const idx = state.tabs.findIndex((t) => t.id === state.activeTabId)
      const next = state.tabs[(idx + 1) % state.tabs.length]
      return {
        ...state,
        activeTabId: next.id,
        tabs: state.tabs.map((t) => t.id === next.id ? { ...t, hasActivity: false } : t)
      }
    }
    case 'select-prev-tab': {
      if (state.tabs.length === 0) return state
      const idx = state.tabs.findIndex((t) => t.id === state.activeTabId)
      const prev = state.tabs[(idx - 1 + state.tabs.length) % state.tabs.length]
      return {
        ...state,
        activeTabId: prev.id,
        tabs: state.tabs.map((t) => t.id === prev.id ? { ...t, hasActivity: false } : t)
      }
    }
    case 'close-tab':
      return removeTab(state, action.tabId)
    case 'move-tab': {
      // Drag-reorder: lift `fromId` out and drop it where `toId` sits. The
      // active tab is unchanged — reordering must not steal focus.
      if (action.fromId === action.toId) return state
      const from = state.tabs.findIndex((t) => t.id === action.fromId)
      const to = state.tabs.findIndex((t) => t.id === action.toId)
      if (from === -1 || to === -1) return state
      const tabs = state.tabs.slice()
      const [moved] = tabs.splice(from, 1)
      tabs.splice(to, 0, moved)
      return { ...state, tabs }
    }
    case 'rename-tab': {
      const title = action.title.trim().slice(0, 60)
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.id === action.tabId ? { ...t, customTitle: title || undefined } : t
        )
      }
    }
    case 'rename-session': {
      const title = action.title.trim().slice(0, 60)
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.sessions.some((s) => s.key === action.sessionKey)
            ? {
                ...t,
                sessions: t.sessions.map((s) =>
                  s.key === action.sessionKey ? { ...s, customTitle: title || undefined } : s
                )
              }
            : t
        )
      }
    }
    case 'split-active-tab': {
      const tab = state.tabs.find((t) => t.id === state.activeTabId)
      if (!tab || tab.sessions.length >= MAX_PANES) return state
      const focused = tab.sessions.find((s) => s.key === tab.activeSession) ?? tab.sessions[0]
      // The new pane targets the same host / shell as the one being split.
      const session = makeSession(focused.title, {
        sshHost: focused.sshHost,
        sshOptions: focused.sshOptions,
        color: focused.color,
        cwd: action.cwd,
        shell: focused.shell
      })
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.id === tab.id
            ? { ...t, sessions: [...t.sessions, session], activeSession: session.key }
            : t
        )
      }
    }
    case 'focus-session': {
      const tab = state.tabs.find((t) => t.id === action.tabId)
      if (!tab || !tab.sessions.some((s) => s.key === action.sessionKey)) return state
      if (state.activeTabId === tab.id && tab.activeSession === action.sessionKey) return state
      return {
        activeTabId: action.tabId,
        tabs: state.tabs.map((t) =>
          t.id === tab.id ? { ...t, activeSession: action.sessionKey, hasActivity: false } : t
        )
      }
    }
    case 'tab-activity': {
      // Only mark activity for tabs that are NOT currently active
      if (action.tabId === state.activeTabId) return state
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.id === action.tabId ? { ...t, hasActivity: true } : t
        )
      }
    }
    case 'session-title': {
      const title = action.title.slice(0, 60)
      if (!title) return state
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.sessions.some((s) => s.key === action.sessionKey)
            ? {
                ...t,
                sessions: t.sessions.map((s) =>
                  s.key === action.sessionKey && s.title !== title ? { ...s, title } : s
                )
              }
            : t
        )
      }
    }
    case 'pty-created':
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.sessions.some((s) => s.key === action.sessionKey)
            ? {
                ...t,
                // A session opened with "the default shell" records which one
                // that was, so its label and a later restore stay true to it.
                sessions: t.sessions.map((s) =>
                  s.key === action.sessionKey
                    ? { ...s, id: action.ptyId, shell: s.shell ?? action.shell }
                    : s
                )
              }
            : t
        )
      }
    case 'session-exited': {
      const tab = state.tabs.find((t) => t.sessions.some((s) => s.key === action.sessionKey))
      if (!tab) return state
      if (tab.sessions.length <= 1) return removeTab(state, tab.id)
      const sessions = tab.sessions.filter((s) => s.key !== action.sessionKey)
      return {
        ...state,
        tabs: state.tabs.map((t) =>
          t.id === tab.id
            ? {
                ...t,
                sessions,
                activeSession: sessions.some((s) => s.key === t.activeSession)
                  ? t.activeSession
                  : sessions[0].key
              }
            : t
        )
      }
    }
  }
}
