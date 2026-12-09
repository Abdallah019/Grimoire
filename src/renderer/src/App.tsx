import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactElement } from 'react'
import type { Runbook, TerminalActions } from './contracts'
import CommandPalette from './components/library/CommandPalette'
import LibrarySidebar from './components/library/LibrarySidebar'
import RunbookPanel from './components/library/RunbookPanel'
import SettingsModal from './components/settings/SettingsModal'
import ShortcutsModal from './components/settings/ShortcutsModal'
import ConfirmCloseDialog from './components/terminal/ConfirmCloseDialog'
import NewTabDialog from './components/terminal/NewTabDialog'
import SplitLayout from './components/terminal/SplitLayout'
import Tabs from './components/terminal/Tabs'
import TerminalPane from './components/terminal/TerminalPane'
import { isMod, isPaneNav, modLabel } from './lib/keys'
import { matchWindowCommand } from './lib/keybindings'
import { themeById } from './lib/themes'
import {
  gridColumns,
  initialWorkspace,
  restoreWorkspace,
  serializeWorkspace,
  workspaceReducer
} from './lib/workspace'
import type { TabState } from './lib/workspace'
import {
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clearRunbookProgress,
  clearWorkspaceSnapshot,
  loadActiveRunbookId,
  loadSidebarWidth,
  loadWorkspaceSnapshot,
  restorePrefEnabled,
  saveActiveRunbookId,
  saveSidebarWidth,
  saveWorkspaceSnapshot,
  setRestorePref
} from './lib/persist'
import { useSettings } from './hooks/useSettings'
import { useLibrary } from './hooks/useLibrary'
import { useDialogArrowNav } from './hooks/useDialogArrowNav'
import { ConfirmHost } from './lib/confirm'
import { useT } from './lib/i18n'
import { shellLabel } from './lib/shells'

/** Reducer init: restore the previous layout when enabled, else one shell. */
function initWorkspace(): ReturnType<typeof initialWorkspace> {
  if (restorePrefEnabled()) {
    const snap = loadWorkspaceSnapshot()
    if (snap) {
      const restored = restoreWorkspace(snap)
      if (restored) return restored
    }
  }
  return initialWorkspace()
}

/** Tab label: user rename wins, then the focused session's live title, then the tab's own. */
function tabTitle(tab: TabState): string {
  if (tab.customTitle) return tab.customTitle
  const session = tab.sessions.find((s) => s.key === tab.activeSession)
  return session?.title || tab.title
}

/** Tab accent color: the focused session's connection color, if any. */
function tabColor(tab: TabState): string | undefined {
  const session = tab.sessions.find((s) => s.key === tab.activeSession)
  return session?.color
}

/** A pending close awaiting confirmation: a whole tab, or one pane of a split. */
type CloseRequest =
  | { kind: 'tab'; tabId: string }
  | { kind: 'pane'; tabId: string; sessionKey: string }

export default function App(): ReactElement {
  const [workspace, dispatch] = useReducer(workspaceReducer, undefined, initWorkspace)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState<number>(loadSidebarWidth)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [newTabOpen, setNewTabOpen] = useState(false)
  // A keyboard-shortcut request to open a blank library editor; the nonce makes
  // repeat presses re-fire even for the same kind.
  const [newItemReq, setNewItemReq] = useState<{
    kind: 'snippet' | 'runbook' | 'connection'
    nonce: number
  } | null>(null)
  // A tab or split pane pending a close confirmation (× / middle-click / Mod+W);
  // null when none.
  const [closeReq, setCloseReq] = useState<CloseRequest | null>(null)
  // Login shells offered by the new-tab dialog; loaded once from main (default first).
  const [shells, setShells] = useState<string[]>([])
  const [activeRunbook, setActiveRunbook] = useState<Runbook | null>(null)
  // Remount key for the runbook panel: picking a runbook always starts fresh.
  const [runbookNonce, setRunbookNonce] = useState(0)
  // Bumped whenever DOM focus should return to the focused terminal pane.
  const [focusSignal, setFocusSignal] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  // Per-session text injectors registered by TerminalPane once its pty exists.
  const typersRef = useRef(new Map<string, (text: string) => 'typed' | 'guarded'>())
  // Typer registry changes must re-render (the runbook target derives from it).
  const [, bumpTypers] = useState(0)
  const { settings } = useSettings()
  const lib = useLibrary()
  const { t, rtl } = useT()
  // For callbacks created once (useMemo/useCallback) that show notices: always
  // the current language.
  const tRef = useRef(t)
  tRef.current = t

  // Arrow keys move between a dialog's option buttons; Enter activates the
  // focused one. One global listener covers every dialog (see the hook).
  useDialogArrowNav(rtl)

  // Language drives document direction (gap 42): Arabic switches to RTL.
  useEffect(() => {
    document.documentElement.lang = settings.language
    document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr'
  }, [settings.language])

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  // The installed shells (default first) for the new-tab dialog and the top-bar
  // pill. Reloaded when Settings changes the default shell, which reorders it.
  useEffect(() => {
    void window.api.shells.list().then(setShells)
  }, [settings.defaultShell])

  // Theme drives the chrome CSS variables app-wide.
  useEffect(() => {
    const theme = themeById(settings.themeId)
    for (const [key, value] of Object.entries(theme.chrome)) {
      document.documentElement.style.setProperty(key, value)
    }
  }, [settings.themeId])

  // Mirror the restore preference to localStorage so the synchronous reducer
  // init (next launch) can read it, and stop/clear snapshots when disabled.
  useEffect(() => {
    setRestorePref(settings.restoreTabsOnLaunch)
    if (!settings.restoreTabsOnLaunch) clearWorkspaceSnapshot()
  }, [settings.restoreTabsOnLaunch])

  // Persist the workspace layout (tabs/connections/cwd, not live shells).
  useEffect(() => {
    if (settings.restoreTabsOnLaunch) saveWorkspaceSnapshot(serializeWorkspace(workspace))
  }, [workspace, settings.restoreTabsOnLaunch])

  // Reopen the runbook that was in progress at last quit (gap 16).
  useEffect(() => {
    const id = loadActiveRunbookId()
    if (!id) return
    void window.api.library.list('runbooks').then((runbooks) => {
      const found = runbooks.find((r) => r.id === id)
      if (found) {
        setActiveRunbook(found)
        setRunbookNonce((n) => n + 1)
      } else {
        saveActiveRunbookId(null)
      }
    })
  }, [])

  const { tabs, activeTabId } = workspace

  // File Explorer's "Open in Grimoire" (Windows): open a tab in that folder —
  // the one Grimoire was launched for, and any asked for while it's running.
  // Main keeps the folder until taken, so the startup take and the ping can't
  // both get it.
  useEffect(() => {
    const openPending = (atStartup: boolean): void => {
      void window.api.app.takeOpenFolder().then((dir) => {
        if (!dir) return
        // Launched for a folder: that tab replaces the usual plain home-folder
        // tab rather than opening beside it (only a lone, untouched shell tab).
        const tabsNow = workspaceRef.current.tabs
        const lone = atStartup && tabsNow.length === 1 ? tabsNow[0] : undefined
        const s = lone?.sessions.length === 1 ? lone.sessions[0] : undefined
        const plain = lone && s && !lone.customTitle && !s.customTitle && !s.sshHost && !s.cwd
        dispatch({ type: 'new-tab', cwd: dir })
        if (plain) dispatch({ type: 'close-tab', tabId: lone.id })
      })
    }
    openPending(true)
    return window.api.app.onOpenFolder(() => openPending(false))
  }, [])

  // What the focused pane is running, for the topbar indicator: the host for a
  // connection, else its shell. A shell missing from main's list (none chosen,
  // or since uninstalled) runs the default, which main lists first.
  const activeTab = tabs.find((tab) => tab.id === activeTabId)
  const activeSession = activeTab?.sessions.find((s) => s.key === activeTab.activeSession)
  let activeShell = '' // full path or ssh destination — the indicator's tooltip
  let activeShellLabel = '' // what the indicator shows
  if (activeSession?.sshHost) {
    activeShell = `ssh ${activeSession.sshHost}`
    activeShellLabel = activeShell
  } else if (activeSession) {
    activeShell =
      activeSession.shell && shells.includes(activeSession.shell)
        ? activeSession.shell
        : (shells[0] ?? '')
    activeShellLabel = activeShell ? shellLabel(activeShell, t) : ''
  }

  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace
  const paletteOpenRef = useRef(paletteOpen)
  paletteOpenRef.current = paletteOpen
  // Read live keybindings inside the once-bound window handler.
  const keybindingsRef = useRef(settings.keybindings)
  keybindingsRef.current = settings.keybindings
  const sidebarWidthRef = useRef(sidebarWidth)
  sidebarWidthRef.current = sidebarWidth

  const refocusTerminal = useCallback(() => setFocusSignal((n) => n + 1), [])

  // A library "new <kind>" shortcut: surface the sidebar (the editors live in
  // it) and ask it to open a blank editor.
  const requestNewItem = useCallback((kind: 'snippet' | 'runbook' | 'connection') => {
    setSidebarOpen(true)
    setNewItemReq((prev) => ({ kind, nonce: (prev?.nonce ?? 0) + 1 }))
  }, [])

  // Drag the sidebar's trailing edge to resize it, clamped so the terminal
  // always keeps room. In RTL the sidebar is on the right, so dragging flips.
  const startSidebarResize = useCallback((e: ReactMouseEvent): void => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = sidebarWidthRef.current
    const rtl = document.documentElement.dir === 'rtl'
    const maxW = Math.min(SIDEBAR_MAX, Math.round(window.innerWidth * 0.6))
    const onMove = (ev: MouseEvent): void => {
      const delta = ev.clientX - startX
      setSidebarWidth(Math.max(SIDEBAR_MIN, Math.min(maxW, startWidth + (rtl ? -delta : delta))))
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      saveSidebarWidth(sidebarWidthRef.current)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [])

  const actions = useMemo<TerminalActions>(
    () => ({
      typeIntoActiveTerminal(text) {
        const ws = workspaceRef.current
        const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
        const typer = tab ? typersRef.current.get(tab.activeSession) : undefined
        if (!typer) {
          setNotice(
            tRef.current('notice.noTerminal', 'No open terminal — press {key}T to open one').replace(
              '{key}',
              modLabel
            )
          )
          return 'none'
        }
        // ADR 0002: typed verbatim, never append a newline — the user presses
        // Enter. The pane's typer routes multi-line text through the paste guard.
        const result = typer(text)
        // Only refocus the terminal when text actually landed there — when the
        // paste guard opened, focus must stay on the dialog, not the shell.
        if (result === 'typed') setFocusSignal((n) => n + 1)
        return result
      },
      openConnectionTab(connection) {
        dispatch({ type: 'open-connection', connection })
      }
    }),
    []
  )

  // Actually tear down what a confirmed close targets. A whole tab kills all its
  // ptys and drops the tab; a single split pane kills just that pty and drops
  // its session, keeping the sibling pane (session-exited removes the tab only
  // when it was the last pane). The pane's unmount also reaps the pty, so the
  // explicit kill is belt-and-suspenders.
  const performClose = useCallback((req: CloseRequest) => {
    const tab = workspaceRef.current.tabs.find((t) => t.id === req.tabId)
    if (req.kind === 'tab') {
      for (const session of tab?.sessions ?? []) {
        if (session.id) window.api.pty.kill(session.id)
      }
      dispatch({ type: 'close-tab', tabId: req.tabId })
    } else {
      const session = tab?.sessions.find((s) => s.key === req.sessionKey)
      if (session?.id) window.api.pty.kill(session.id)
      dispatch({ type: 'session-exited', sessionKey: req.sessionKey })
    }
  }, [])

  // Closing is gated by a confirmation (Close is the default action) so a stray
  // click or Mod+W can't silently end a shell. The actual teardown is in
  // performClose, run when the dialog is confirmed.
  const closeTab = useCallback((tabId: string) => setCloseReq({ kind: 'tab', tabId }), [])
  const closePane = useCallback(
    (tabId: string, sessionKey: string) => setCloseReq({ kind: 'pane', tabId, sessionKey }),
    []
  )

  /** Route a pane's live input to that pane's own pty. */
  const routeInput = useCallback((sessionKey: string, data: string) => {
    const ws = workspaceRef.current
    const tab = ws.tabs.find((t) => t.sessions.some((s) => s.key === sessionKey))
    if (!tab) return
    const s = tab.sessions.find((x) => x.key === sessionKey)
    if (s?.id) window.api.pty.write(s.id, data)
  }, [])

  // Cmd/Ctrl+Option+Arrow walks focus between panes of the active tab, treating
  // them as the grid SplitLayout renders (same gridColumns()): left/right move
  // within a row, up/down jump a row. Left/right flip in RTL, like tab nav.
  const focusPaneInDirection = useCallback((arrow: string): void => {
    const ws = workspaceRef.current
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (!tab || tab.sessions.length < 2) return
    const n = tab.sessions.length
    const cols = gridColumns(n)
    const idx = tab.sessions.findIndex((s) => s.key === tab.activeSession)
    if (idx < 0) return
    const col = idx % cols
    let dir = arrow
    if (document.documentElement.dir === 'rtl') {
      if (dir === 'arrowleft') dir = 'arrowright'
      else if (dir === 'arrowright') dir = 'arrowleft'
    }
    let target = -1
    if (dir === 'arrowleft' && col > 0) target = idx - 1
    else if (dir === 'arrowright' && col < cols - 1 && idx + 1 < n) target = idx + 1
    else if (dir === 'arrowup' && idx - cols >= 0) target = idx - cols
    else if (dir === 'arrowdown' && idx + cols < n) target = idx + cols
    if (target >= 0) {
      dispatch({ type: 'focus-session', tabId: tab.id, sessionKey: tab.sessions[target].key })
      setFocusSignal((s) => s + 1)
    }
  }, [])

  /** Resolve the cwd of the currently focused pane (for new-tab / split). */
  const getActiveCwd = useCallback(async (): Promise<string | undefined> => {
    const ws = workspaceRef.current
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (!tab) return undefined
    const session = tab.sessions.find((s) => s.key === tab.activeSession) ?? tab.sessions[0]
    if (!session?.id || session.sshHost) return undefined
    try {
      const cwd = await window.api.pty.getCwd(session.id)
      return cwd || undefined
    } catch {
      return undefined
    }
  }, [])

  /** Open the focused local pane's folder in VS Code (gap: open-in-editor). */
  const openInEditor = useCallback(async (): Promise<void> => {
    const cwd = await getActiveCwd()
    if (!cwd) {
      setNotice(
        tRef.current(
          'notice.editorNoFolder',
          "Open in VS Code works in local shell tabs — this tab's folder isn't known."
        )
      )
      return
    }
    const result = await window.api.editor.open(cwd)
    if (result === 'failed') {
      setNotice(tRef.current('notice.editorFailed', "Couldn't open VS Code — is it installed?"))
    }
  }, [getActiveCwd])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) return
      const navBlocked = paletteOpenRef.current || !!document.querySelector('.modal-overlay')

      // Move focus between split panes (mod+Option+Arrow). A fixed gesture, not
      // a rebindable command — the keybinding system excludes Alt by design.
      if (isPaneNav(event)) {
        event.preventDefault()
        if (!navBlocked) focusPaneInDirection(event.key.toLowerCase())
        return
      }

      if (!isMod(event)) return
      const key = event.key.toLowerCase()

      // Fixed tab navigation (not rebindable): Mod+1..9 jumps by index, and the
      // arrow keys walk prev/next — flipped in RTL since the visual order mirrors.
      if (/^[1-9]$/.test(key) && !event.shiftKey) {
        event.preventDefault()
        if (!navBlocked) dispatch({ type: 'select-tab-by-index', index: Number(key) - 1 })
        return
      }
      if (key === 'arrowleft' || key === 'arrowright') {
        event.preventDefault()
        if (!navBlocked) {
          const rtl = document.documentElement.dir === 'rtl'
          const goPrev = (key === 'arrowleft') !== rtl
          dispatch({ type: goPrev ? 'select-prev-tab' : 'select-next-tab' })
        }
        return
      }

      // Everything else is a rebindable command (lib/keybindings.ts).
      const command = matchWindowCommand(event, keybindingsRef.current)
      if (!command) return
      event.preventDefault()
      // With a dialog open, shell shortcuts must not fire underneath it (Cmd+W
      // in a form would silently kill the active tab). The palette is exempt for
      // its own toggle so it still closes — unless a form (.modal) is layered on
      // top of it, which must not be unmounted out from under the user.
      if (!paletteOpenRef.current && document.querySelector('.modal-overlay')) return
      if (paletteOpenRef.current && (command !== 'palette' || document.querySelector('.modal'))) return
      switch (command) {
        case 'palette':
          if (paletteOpenRef.current) {
            setPaletteOpen(false)
            setFocusSignal((n) => n + 1)
          } else {
            setPaletteOpen(true)
          }
          break
        case 'newTab':
          setNewTabOpen(true)
          break
        case 'closeTab': {
          const ws = workspaceRef.current
          const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
          if (!tab) break
          // In a split, close just the focused pane; with a single pane there's
          // no difference, so it closes the whole tab.
          if (tab.sessions.length > 1) closePane(tab.id, tab.activeSession)
          else closeTab(tab.id)
          break
        }
        case 'split':
          void getActiveCwd().then((cwd) => dispatch({ type: 'split-active-tab', cwd }))
          break
        case 'toggleSidebar':
          setSidebarOpen((open) => !open)
          break
        case 'prevTab':
          dispatch({ type: 'select-prev-tab' })
          break
        case 'nextTab':
          dispatch({ type: 'select-next-tab' })
          break
        case 'shortcuts':
          setShortcutsOpen((open) => !open)
          break
        case 'newSnippet':
          requestNewItem('snippet')
          break
        case 'newRunbook':
          requestNewItem('runbook')
          break
        case 'newConnection':
          requestNewItem('connection')
          break
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeTab, closePane, getActiveCwd, requestNewItem, focusPaneInDirection])

  const closePalette = useCallback(() => {
    setPaletteOpen(false)
    refocusTerminal()
  }, [refocusTerminal])

  const startRunbook = useCallback((runbook: Runbook) => {
    setPaletteOpen(false)
    setActiveRunbook(runbook)
    setRunbookNonce((n) => n + 1)
    saveActiveRunbookId(runbook.id)
  }, [])

  const closeRunbook = useCallback(() => {
    setActiveRunbook((rb) => {
      if (rb) clearRunbookProgress(rb.id)
      return null
    })
    saveActiveRunbookId(null)
    refocusTerminal()
  }, [refocusTerminal])

  return (
    <div className="app">
      <header className="topbar">
        <button
          className="icon-button"
          aria-label={t('topbar.library', 'Toggle library')}
          title={`${t('topbar.library', 'Toggle library')} (${modLabel}B)`}
          onClick={() => setSidebarOpen((open) => !open)}
        >
          ☰
        </button>
        <Tabs
          tabs={tabs.map((t) => ({
            id: t.id,
            title: tabTitle(t),
            hasActivity: t.hasActivity,
            color: tabColor(t)
          }))}
          activeTabId={activeTabId}
          onSelect={(tabId) => dispatch({ type: 'select-tab', tabId })}
          onClose={closeTab}
          onReorder={(fromId, toId) => dispatch({ type: 'move-tab', fromId, toId })}
          onRename={(tabId, title) => dispatch({ type: 'rename-tab', tabId, title })}
        />
        <button
          className="icon-button"
          aria-label={t('topbar.newTab', 'New tab')}
          title={`${t('topbar.newTab', 'New tab')} (${modLabel}T)`}
          onClick={() => setNewTabOpen(true)}
        >
          +
        </button>
        {activeShellLabel && (
          // Shows what the focused pane is running (e.g. Windows PowerShell);
          // hover for the full path or ssh destination.
          <span
            className="shell-indicator"
            dir="auto"
            title={`${t('topbar.shell', 'Running in the focused pane')}: ${activeShell}`}
          >
            {activeShellLabel}
          </span>
        )}
        <button
          className="icon-button"
          aria-label={t('topbar.openInEditor', 'Open in VS Code')}
          title={t('topbar.openInEditor', 'Open current folder in VS Code')}
          onClick={() => void openInEditor()}
        >
          {'</>'}
        </button>
        <button
          className="icon-button"
          aria-label={t('topbar.shortcuts', 'Keyboard shortcuts')}
          title={`${t('topbar.shortcuts', 'Keyboard shortcuts')} (${modLabel}/)`}
          onClick={() => setShortcutsOpen(true)}
        >
          ⌨
        </button>
        <button
          className="icon-button settings-button"
          aria-label={t('topbar.settings', 'Settings')}
          title={t('topbar.settings', 'Settings')}
          onClick={() => setSettingsOpen(true)}
        >
          ⚙
        </button>
      </header>
      <div className="app-body">
        {sidebarOpen && (
          <>
            <aside className="sidebar" style={{ width: sidebarWidth }}>
              <LibrarySidebar
                actions={actions}
                onStartRunbook={startRunbook}
                newItemRequest={newItemReq ?? undefined}
                onNewItemConsumed={() => setNewItemReq(null)}
              />
            </aside>
            <div
              className="sidebar-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label={t('sidebar.resize', 'Resize sidebar')}
              onMouseDown={startSidebarResize}
            />
          </>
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
              <SplitLayout count={tab.sessions.length}>
                {tab.sessions.map((session) => (
                  <TerminalPane
                    key={session.key}
                    session={session}
                    focused={tab.id === activeTabId && session.key === tab.activeSession}
                    tabActive={tab.id === activeTabId}
                    focusSignal={focusSignal}
                    onFocus={() =>
                      dispatch({ type: 'focus-session', tabId: tab.id, sessionKey: session.key })
                    }
                    onPtyCreated={(ptyId, shell) =>
                      dispatch({ type: 'pty-created', sessionKey: session.key, ptyId, shell })
                    }
                    onExited={() => {
                      typersRef.current.delete(session.key)
                      dispatch({ type: 'session-exited', sessionKey: session.key })
                    }}
                    onTitle={(title) =>
                      dispatch({ type: 'session-title', sessionKey: session.key, title })
                    }
                    onActivity={() => dispatch({ type: 'tab-activity', tabId: tab.id })}
                    onInput={(data) => routeInput(session.key, data)}
                    registerTyper={(typer) => {
                      if (typer) typersRef.current.set(session.key, typer)
                      else typersRef.current.delete(session.key)
                      bumpTypers((n) => n + 1)
                    }}
                    showClose={tab.sessions.length > 1}
                    onClose={() => closePane(tab.id, session.key)}
                    onRename={(title) =>
                      dispatch({ type: 'rename-session', sessionKey: session.key, title })
                    }
                  />
                ))}
              </SplitLayout>
            </div>
          ))}
        </main>
        {activeRunbook && (
          <aside className="runbook-dock">
            <RunbookPanel
              key={`${activeRunbook.id}:${runbookNonce}`}
              runbook={activeRunbook}
              actions={actions}
              target={(() => {
                const tab = tabs.find((t) => t.id === activeTabId)
                return tab && typersRef.current.has(tab.activeSession) ? tabTitle(tab) : null
              })()}
              connectionName={
                lib.connections.find((c) => c.id === activeRunbook.connectionId)?.name
              }
              onOpenConnection={(() => {
                const conn = lib.connections.find((c) => c.id === activeRunbook.connectionId)
                return conn ? () => actions.openConnectionTab(conn) : undefined
              })()}
              onClose={closeRunbook}
            />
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
      {shortcutsOpen && (
        <ShortcutsModal
          onClose={() => {
            setShortcutsOpen(false)
            refocusTerminal()
          }}
        />
      )}
      {newTabOpen && (
        <NewTabDialog
          shells={shells}
          onCancel={() => {
            setNewTabOpen(false)
            refocusTerminal()
          }}
          onCreate={({ title, shell }) => {
            setNewTabOpen(false)
            void getActiveCwd().then((cwd) =>
              dispatch({ type: 'new-tab', cwd, title: title || undefined, shell })
            )
          }}
        />
      )}
      {closeReq &&
        (() => {
          const tab = tabs.find((t) => t.id === closeReq.tabId)
          if (!tab) return null
          const name =
            closeReq.kind === 'pane'
              ? (tab.sessions.find((s) => s.key === closeReq.sessionKey)?.title ?? tabTitle(tab))
              : tabTitle(tab)
          return (
            <ConfirmCloseDialog
              name={name}
              kind={closeReq.kind}
              onCancel={() => {
                setCloseReq(null)
                refocusTerminal()
              }}
              onConfirm={() => {
                performClose(closeReq)
                setCloseReq(null)
                refocusTerminal()
              }}
            />
          )
        })()}
      {notice && <div className="toast">{notice}</div>}
      <ConfirmHost />
    </div>
  )
}
