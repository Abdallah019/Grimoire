import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { Runbook, TerminalActions } from './contracts'
import CommandPalette from './components/CommandPalette'
import LibrarySidebar from './components/LibrarySidebar'
import RunbookPanel from './components/RunbookPanel'
import SettingsModal from './components/SettingsModal'
import SplitLayout from './components/SplitLayout'
import Tabs from './components/Tabs'
import TerminalPane from './components/TerminalPane'
import { APP_SHORTCUT_KEYS, isMod, modLabel } from './lib/keys'
import { themeById } from './lib/themes'
import { focusedPtyId, initialWorkspace, workspaceReducer } from './lib/workspace'
import type { TabState } from './lib/workspace'
import { useSettings } from './hooks/useSettings'

/** Tab label: the focused session's live title, falling back to the tab's own. */
function tabTitle(tab: TabState): string {
  const session = tab.sessions.find((s) => s.key === tab.activeSession)
  return session?.title || tab.title
}

export default function App(): ReactElement {
  const [workspace, dispatch] = useReducer(workspaceReducer, undefined, initialWorkspace)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeRunbook, setActiveRunbook] = useState<Runbook | null>(null)
  // Bumped whenever DOM focus should return to the focused terminal pane.
  const [focusSignal, setFocusSignal] = useState(0)
  const { settings } = useSettings()

  // Theme drives the chrome CSS variables app-wide.
  useEffect(() => {
    const theme = themeById(settings.themeId)
    for (const [key, value] of Object.entries(theme.chrome)) {
      document.documentElement.style.setProperty(key, value)
    }
  }, [settings.themeId])

  const { tabs, activeTabId } = workspace
  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace
  const paletteOpenRef = useRef(paletteOpen)
  paletteOpenRef.current = paletteOpen

  const refocusTerminal = useCallback(() => setFocusSignal((n) => n + 1), [])

  const actions = useMemo<TerminalActions>(
    () => ({
      typeIntoActiveTerminal(text) {
        const ptyId = focusedPtyId(workspaceRef.current)
        // ADR 0002: typed verbatim, never append a newline — the user presses Enter.
        if (ptyId) window.api.pty.write(ptyId, text)
        setFocusSignal((n) => n + 1)
      },
      openConnectionTab(connection) {
        dispatch({ type: 'open-connection', connection })
      }
    }),
    []
  )

  const closeTab = useCallback((tabId: string) => {
    const tab = workspaceRef.current.tabs.find((t) => t.id === tabId)
    for (const session of tab?.sessions ?? []) {
      if (session.id) window.api.pty.kill(session.id)
    }
    dispatch({ type: 'close-tab', tabId })
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || !isMod(event)) return
      const key = event.key.toLowerCase()
      if (!APP_SHORTCUT_KEYS.has(key)) return
      event.preventDefault()
      switch (key) {
        case 'k':
          if (paletteOpenRef.current) {
            setPaletteOpen(false)
            setFocusSignal((n) => n + 1)
          } else {
            setPaletteOpen(true)
          }
          break
        case 't':
          dispatch({ type: 'new-tab' })
          break
        case 'w': {
          const tabId = workspaceRef.current.activeTabId
          if (tabId) closeTab(tabId)
          break
        }
        case 'd':
          dispatch({ type: 'split-active-tab' })
          break
        case 'b':
          setSidebarOpen((open) => !open)
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeTab])

  const closePalette = useCallback(() => {
    setPaletteOpen(false)
    refocusTerminal()
  }, [refocusTerminal])

  const startRunbook = useCallback((runbook: Runbook) => {
    setPaletteOpen(false)
    setActiveRunbook(runbook)
  }, [])

  const closeRunbook = useCallback(() => {
    setActiveRunbook(null)
    refocusTerminal()
  }, [refocusTerminal])

  return (
    <div className="app">
      <header className="topbar">
        <button
          className="icon-button"
          title={`Toggle library (${modLabel}B)`}
          onClick={() => setSidebarOpen((open) => !open)}
        >
          ☰
        </button>
        <Tabs
          tabs={tabs.map((t) => ({ id: t.id, title: tabTitle(t) }))}
          activeTabId={activeTabId}
          onSelect={(tabId) => dispatch({ type: 'select-tab', tabId })}
          onClose={closeTab}
        />
        <button
          className="icon-button"
          title={`New tab (${modLabel}T)`}
          onClick={() => dispatch({ type: 'new-tab' })}
        >
          +
        </button>
        <button
          className="icon-button"
          title="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          ⚙
        </button>
      </header>
      <div className="app-body">
        {sidebarOpen && (
          <aside className="sidebar">
            <LibrarySidebar actions={actions} onStartRunbook={startRunbook} />
          </aside>
        )}
        <main className="terminal-area">
          {tabs.length === 0 && (
            <div className="empty-state">
              <p>No open tabs</p>
              <p className="hint">{modLabel}T opens a shell</p>
            </div>
          )}
          {tabs.map((tab) => (
            <div key={tab.id} className={`tab-content${tab.id === activeTabId ? ' active' : ''}`}>
              <SplitLayout>
                {tab.sessions.map((session) => (
                  <TerminalPane
                    key={session.key}
                    session={session}
                    focused={tab.id === activeTabId && session.key === tab.activeSession}
                    focusSignal={focusSignal}
                    onFocus={() =>
                      dispatch({ type: 'focus-session', tabId: tab.id, sessionKey: session.key })
                    }
                    onPtyCreated={(ptyId) =>
                      dispatch({ type: 'pty-created', sessionKey: session.key, ptyId })
                    }
                    onExited={() => dispatch({ type: 'session-exited', sessionKey: session.key })}
                    onTitle={(title) =>
                      dispatch({ type: 'session-title', sessionKey: session.key, title })
                    }
                  />
                ))}
              </SplitLayout>
            </div>
          ))}
        </main>
        {activeRunbook && (
          <aside className="runbook-dock">
            <RunbookPanel runbook={activeRunbook} actions={actions} onClose={closeRunbook} />
          </aside>
        )}
      </div>
      <CommandPalette
        open={paletteOpen}
        onClose={closePalette}
        actions={actions}
        onStartRunbook={startRunbook}
      />
      {settingsOpen && (
        <SettingsModal
          onClose={() => {
            setSettingsOpen(false)
            refocusTerminal()
          }}
        />
      )}
    </div>
  )
}
