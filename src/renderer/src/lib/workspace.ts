import type { Connection } from '../contracts'

export interface SessionDesc {
  /** Stable pane key, assigned synchronously at session creation. */
  key: string
  /** Pty id; null until pty:create resolves. */
  id: string | null
  /** When set, the pty runs `ssh <sshHost>` instead of the local shell. */
  sshHost?: string
  title: string
}

export interface TabState {
  id: string
  title: string
  /** 1 session, or 2 when split. */
  sessions: SessionDesc[]
  /** Key of the focused session within this tab. */
  activeSession: string
}

export interface WorkspaceState {
  tabs: TabState[]
  activeTabId: string | null
}

export type WorkspaceAction =
  | { type: 'new-tab' }
  | { type: 'open-connection'; connection: Connection }
  | { type: 'select-tab'; tabId: string }
  | { type: 'close-tab'; tabId: string }
  | { type: 'split-active-tab' }
  | { type: 'focus-session'; tabId: string; sessionKey: string }
  | { type: 'pty-created'; sessionKey: string; ptyId: string }
  | { type: 'session-exited'; sessionKey: string }
  | { type: 'session-title'; sessionKey: string; title: string }

const uid = (): string => crypto.randomUUID()

function makeSession(title: string, sshHost?: string): SessionDesc {
  return { key: uid(), id: null, sshHost, title }
}

function makeShellTab(): TabState {
  const session = makeSession('Shell')
  return { id: uid(), title: 'Shell', sessions: [session], activeSession: session.key }
}

export function initialWorkspace(): WorkspaceState {
  const tab = makeShellTab()
  return { tabs: [tab], activeTabId: tab.id }
}

export function focusedPtyId(state: WorkspaceState): string | null {
  const tab = state.tabs.find((t) => t.id === state.activeTabId)
  const session = tab?.sessions.find((s) => s.key === tab.activeSession)
  return session?.id ?? null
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
      const tab = makeShellTab()
      return { tabs: [...state.tabs, tab], activeTabId: tab.id }
    }
    case 'open-connection': {
      const session = makeSession(action.connection.name, action.connection.host)
      const tab: TabState = {
        id: uid(),
        title: action.connection.name,
        sessions: [session],
        activeSession: session.key
      }
      return { tabs: [...state.tabs, tab], activeTabId: tab.id }
    }
    case 'select-tab':
      return state.tabs.some((t) => t.id === action.tabId)
        ? { ...state, activeTabId: action.tabId }
        : state
    case 'close-tab':
      return removeTab(state, action.tabId)
    case 'split-active-tab': {
      const tab = state.tabs.find((t) => t.id === state.activeTabId)
      if (!tab || tab.sessions.length >= 2) return state
      const focused = tab.sessions.find((s) => s.key === tab.activeSession) ?? tab.sessions[0]
      // The new pane targets the same host as the one being split.
      const session = makeSession(focused.title, focused.sshHost)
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
          t.id === tab.id ? { ...t, activeSession: action.sessionKey } : t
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
                sessions: t.sessions.map((s) =>
                  s.key === action.sessionKey ? { ...s, id: action.ptyId } : s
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
