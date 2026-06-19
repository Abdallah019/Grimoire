import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { SerializeAddon } from '@xterm/addon-serialize'
import { WebglAddon } from '@xterm/addon-webgl'
import '@xterm/xterm/css/xterm.css'
import '../../library.css'
import { isMod } from '../../lib/keys'
import { commandMatches, isWindowShortcutEvent } from '../../lib/keybindings'
import { themeById } from '../../lib/themes'
import { addSessionCommand } from '../../lib/persist'
import { useSettings } from '../../hooks/useSettings'
import { useT } from '../../lib/i18n'

/** Strip a shell prompt prefix so the captured text is just the command. */
function stripPrompt(line: string): string {
  const m = line.match(/^.*?[#$%>]\s+(.*)$/)
  return (m ? m[1] : line).trim()
}

interface TerminalPaneProps {
  session: { key: string; sshHost?: string; sshOptions?: string; color?: string; cwd?: string; shell?: string }
  focused: boolean
  /** True when this pane's TAB is the active tab (false for any background tab). */
  tabActive: boolean
  /** Bumped by App when DOM focus should return to this pane (if focused). */
  focusSignal: number
  onFocus(): void
  onPtyCreated(ptyId: string): void
  onExited(): void
  /** Foreground process name or OSC title — App shows it on the tab. */
  onTitle(title: string): void
  /** Output arrived while the tab is in the background — App marks the tab. */
  onActivity(): void
  /** Live keystrokes/paste leave the pane through here so App routes them to the pty. */
  onInput(data: string): void
  /**
   * Hands App a function that types text into this pane (ADR 0002: typed
   * verbatim, no auto newline — the user presses Enter). Called with null on
   * teardown.
   */
  registerTyper(typer: ((text: string) => 'typed') | null): void
  /** True when this pane's tab is split — shows a per-pane close button. */
  showClose?: boolean
  /** Close just this pane (kept distinct from closing the whole tab). */
  onClose?(): void
}

export default function TerminalPane(props: TerminalPaneProps): ReactElement {
  const { focused, focusSignal, onFocus } = props
  const { settings } = useSettings()
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const searchRef = useRef<SearchAddon | null>(null)
  const serializeRef = useRef<SerializeAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')

  // Latest props/settings for the once-only mount effect.
  const propsRef = useRef(props)
  propsRef.current = props
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  // Whether we've already flagged background activity since the last focus.
  const activityNotifiedRef = useRef(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let disposed = false
    let exited = false

    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: settingsRef.current.fontFamily,
      fontSize: settingsRef.current.fontSize,
      scrollback: settingsRef.current.scrollback,
      theme: themeById(settingsRef.current.themeId).xterm
    })
    const fit = new FitAddon()
    const search = new SearchAddon()
    const serialize = new SerializeAddon()
    term.loadAddon(fit)
    term.loadAddon(search)
    term.loadAddon(serialize)
    term.open(container)
    try {
      const webgl = new WebglAddon()
      webgl.onContextLoss(() => webgl.dispose())
      term.loadAddon(webgl)
    } catch {
      // WebGL unavailable; xterm silently falls back to its default renderer.
    }
    fit.fit()
    termRef.current = term
    fitRef.current = fit
    searchRef.current = search
    serializeRef.current = serialize

    const saveScrollback = (): void => {
      void window.api.terminal.saveScrollback(serialize.serialize())
    }

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !isMod(event)) return true
      const kb = settingsRef.current.keybindings
      // Find / save are caught here (gap 5) before they reach the shell.
      if (commandMatches(event, kb, 'find')) {
        event.preventDefault()
        setFindOpen(true)
        return false
      }
      if (commandMatches(event, kb, 'saveScrollback')) {
        event.preventDefault()
        saveScrollback()
        return false
      }
      // App shortcuts bubble to the window handler instead of reaching the shell.
      return !isWindowShortcutEvent(event, kb)
    })

    const disposables = [
      term.onData((data) => {
        // Capture the command line on Enter — works inside ssh too, since we
        // read the rendered buffer, not local shell history (gap 9).
        if (data === '\r') {
          const buf = term.buffer.active
          const line = buf.getLine(buf.baseY + buf.cursorY)?.translateToString(true) ?? ''
          const cmd = stripPrompt(line)
          if (cmd) addSessionCommand(cmd)
        }
        // Routed through App so it writes to this pane's pty.
        propsRef.current.onInput(data)
      }),
      term.onResize(({ cols, rows }) => {
        if (ptyIdRef.current) window.api.pty.resize(ptyIdRef.current, cols, rows)
      }),
      // Programs that emit OSC title sequences (ssh, configured shells) win
      // over the process-name polling below — last writer wins is fine.
      term.onTitleChange((title) => {
        if (title.trim()) propsRef.current.onTitle(title.trim())
      }),
      // Copy-on-select (gap 7): mirror the selection to the OS clipboard.
      term.onSelectionChange(() => {
        if (!settingsRef.current.copyOnSelect) return
        const sel = term.getSelection()
        if (sel) void window.api.clipboard.write(sel)
      }),
      // A bell in a background tab is a finished/attention signal (gap 3).
      term.onBell(() => {
        if (!propsRef.current.tabActive && typeof Notification !== 'undefined') {
          try {
            // Local OS notification only — no network (ADR 0003).
            new Notification('Grimoire', {
              body: `Activity in ${propsRef.current.session.sshHost ?? 'a background tab'}`
            })
          } catch {
            // notifications unavailable — ignore
          }
        }
      })
    ]

    // Pastes (⌘V) are handled natively by xterm — text is inserted as-is, and
    // in shells with bracketed paste it sits at the prompt. ADR 0002: the app
    // never auto-executes; the user presses Enter.

    // Right-click paste (gap 7): read the OS clipboard and route it like a paste.
    const onContextMenu = (event: MouseEvent): void => {
      if (!settingsRef.current.rightClickPaste) return
      event.preventDefault()
      void window.api.clipboard.read().then((text) => {
        if (text) propsRef.current.onInput(text)
      })
    }
    container.addEventListener('contextmenu', onContextMenu)

    const unsubscribers: Array<() => void> = []

    window.api.pty
      .create({
        cols: term.cols,
        rows: term.rows,
        sshHost: propsRef.current.session.sshHost,
        sshOptions: propsRef.current.session.sshOptions,
        cwd: propsRef.current.session.cwd,
        shell: propsRef.current.session.shell
      })
      .then((ptyId) => {
        if (disposed) {
          // Effect was cleaned up (e.g. StrictMode double-mount) before the
          // pty id arrived; reap it so no orphan shell survives.
          window.api.pty.kill(ptyId)
          return
        }
        ptyIdRef.current = ptyId
        propsRef.current.onPtyCreated(ptyId)
        propsRef.current.registerTyper((text) => {
          // Type the text into this pane verbatim. ADR 0002: nothing is
          // auto-executed — the user presses Enter. Multi-line text runs
          // line-by-line, exactly as if it were pasted in.
          window.api.pty.write(ptyId, text)
          return 'typed'
        })
        unsubscribers.push(
          window.api.pty.onData((id, data) => {
            if (id !== ptyId) return
            term.write(data)
            // Mark the tab if output lands while it's in the background (gap 3).
            if (!propsRef.current.tabActive && !activityNotifiedRef.current) {
              activityNotifiedRef.current = true
              propsRef.current.onActivity()
            }
          }),
          window.api.pty.onExit((id, exitCode) => {
            if (id !== ptyId) return
            exited = true
            propsRef.current.registerTyper(null)
            if (exitCode === 0) {
              // Deliberate `exit` — close the pane like a normal terminal.
              propsRef.current.onExited()
              return
            }
            // Failed session (e.g. ssh to a bad host): keep the output on
            // screen so the error is readable; close on the next keypress.
            term.write(
              `\r\n\x1b[31m[process exited with code ${exitCode}]\x1b[0m press any key to close\r\n`
            )
            const closeOnKey = term.onData(() => {
              closeOnKey.dispose()
              propsRef.current.onExited()
            })
            disposables.push(closeOnKey)
          }),
          window.api.pty.onTitle((id, title) => {
            if (id === ptyId && title.trim()) propsRef.current.onTitle(title.trim())
          })
        )
      })
      .catch((err: unknown) => {
        if (disposed) return
        // pty:create can reject (e.g. main refused an invalid ssh host) —
        // a blank dead pane with no explanation is not acceptable.
        const message = err instanceof Error ? err.message : String(err)
        term.write(
          `\x1b[31mFailed to start session:\x1b[0m ${message}\r\npress any key to close\r\n`
        )
        const closeOnKey = term.onData(() => {
          closeOnKey.dispose()
          propsRef.current.onExited()
        })
        disposables.push(closeOnKey)
      })

    let rafId = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        const { width, height } = container.getBoundingClientRect()
        if (width > 0 && height > 0) fit.fit()
      })
    })
    observer.observe(container)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      observer.disconnect()
      container.removeEventListener('contextmenu', onContextMenu)
      propsRef.current.registerTyper(null)
      for (const unsubscribe of unsubscribers) unsubscribe()
      for (const disposable of disposables) disposable.dispose()
      if (ptyIdRef.current && !exited) window.api.pty.kill(ptyIdRef.current)
      ptyIdRef.current = null
      termRef.current = null
      fitRef.current = null
      searchRef.current = null
      serializeRef.current = null
      term.dispose()
    }
  }, [])

  // Apply settings changes to the live terminal.
  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.theme = themeById(settings.themeId).xterm
    term.options.fontSize = settings.fontSize
    term.options.fontFamily = settings.fontFamily
    term.options.scrollback = settings.scrollback
    fitRef.current?.fit()
  }, [settings])

  // Clearing the background-activity latch when the tab comes forward.
  useEffect(() => {
    if (props.tabActive) activityNotifiedRef.current = false
  }, [props.tabActive])

  useEffect(() => {
    if (focused && !findOpen) termRef.current?.focus()
  }, [focused, focusSignal, findOpen])

  const closeFind = (): void => {
    setFindOpen(false)
    searchRef.current?.clearDecorations()
    termRef.current?.focus()
  }

  const onFindChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.target.value)
    if (event.target.value) searchRef.current?.findNext(event.target.value, { incremental: true })
  }

  const onFindKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (event.shiftKey) searchRef.current?.findPrevious(query)
      else searchRef.current?.findNext(query)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeFind()
    }
  }

  return (
    <div
      className={`terminal-pane${focused ? ' focused' : ''}`}
      onMouseDownCapture={onFocus}
      // Per-connection color: a left border so prod/dev tabs are unmistakable (gap 4).
      style={props.session.color ? { borderLeft: `2px solid ${props.session.color}` } : undefined}
    >
      <div ref={containerRef} className="terminal-host" />
      {props.showClose && !findOpen && (
        // Split only: pick which pane to close. The whole-tab × / Mod+W still
        // close the entire tab; this closes just this one side of the split.
        <button
          className="pane-close"
          aria-label={t('btn.close', 'Close')}
          title={t('pane.close', 'Close this pane')}
          onClick={props.onClose}
        >
          ×
        </button>
      )}
      {findOpen && (
        <div className="find-bar">
          <input
            autoFocus
            value={query}
            placeholder="Find"
            spellCheck={false}
            onChange={onFindChange}
            onKeyDown={onFindKeyDown}
          />
          <button
            className="icon-button"
            title="Previous (Shift+Enter)"
            onClick={() => searchRef.current?.findPrevious(query)}
          >
            ↑
          </button>
          <button
            className="icon-button"
            title="Next (Enter)"
            onClick={() => searchRef.current?.findNext(query)}
          >
            ↓
          </button>
          <button className="icon-button" title="Close (Esc)" onClick={closeFind}>
            ×
          </button>
        </div>
      )}
    </div>
  )
}
