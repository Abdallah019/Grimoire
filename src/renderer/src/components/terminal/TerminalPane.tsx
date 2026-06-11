import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { WebglAddon } from '@xterm/addon-webgl'
import '@xterm/xterm/css/xterm.css'
import '../../library.css'
import { APP_SHORTCUT_KEYS, isMod } from '../../lib/keys'
import { themeById } from '../../lib/themes'
import { useSettings } from '../../hooks/useSettings'

interface TerminalPaneProps {
  session: { key: string; sshHost?: string }
  focused: boolean
  /** Bumped by App when DOM focus should return to this pane (if focused). */
  focusSignal: number
  onFocus(): void
  onPtyCreated(ptyId: string): void
  onExited(): void
  /** Foreground process name or OSC title — App shows it on the tab. */
  onTitle(title: string): void
  /**
   * Hands App a function that types text into this pane (ADR 0002: no auto
   * newline; multi-line text triggers the paste guard and reports 'guarded').
   * Called with null on teardown.
   */
  registerTyper(typer: ((text: string) => 'typed' | 'guarded') | null): void
}

export default function TerminalPane(props: TerminalPaneProps): ReactElement {
  const { focused, focusSignal, onFocus } = props
  const { settings } = useSettings()
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const searchRef = useRef<SearchAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pendingPaste, setPendingPaste] = useState<string | null>(null)

  // Latest props/settings for the once-only mount effect.
  const propsRef = useRef(props)
  propsRef.current = props
  const settingsRef = useRef(settings)
  settingsRef.current = settings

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
      scrollback: 10000,
      theme: themeById(settingsRef.current.themeId).xterm
    })
    const fit = new FitAddon()
    const search = new SearchAddon()
    term.loadAddon(fit)
    term.loadAddon(search)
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

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !isMod(event)) return true
      const key = event.key.toLowerCase()
      if (key === 'f') {
        event.preventDefault()
        setFindOpen(true)
        return false
      }
      // App shortcuts bubble to the window handler instead of reaching the shell.
      return !APP_SHORTCUT_KEYS.has(key)
    })

    const disposables = [
      term.onData((data) => {
        if (ptyIdRef.current) window.api.pty.write(ptyIdRef.current, data)
      }),
      term.onResize(({ cols, rows }) => {
        if (ptyIdRef.current) window.api.pty.resize(ptyIdRef.current, cols, rows)
      }),
      // Programs that emit OSC title sequences (ssh, configured shells) win
      // over the process-name polling below — last writer wins is fine.
      term.onTitleChange((title) => {
        if (title.trim()) propsRef.current.onTitle(title.trim())
      })
    ]

    // Multi-line pastes run each line immediately — intercept and confirm.
    // Capture phase beats xterm's own textarea paste handler.
    const onPaste = (event: ClipboardEvent): void => {
      const text = event.clipboardData?.getData('text') ?? ''
      if (/[\r\n]/.test(text)) {
        event.preventDefault()
        event.stopPropagation()
        setPendingPaste(text)
      }
    }
    container.addEventListener('paste', onPaste, true)

    const unsubscribers: Array<() => void> = []

    window.api.pty
      .create({ cols: term.cols, rows: term.rows, sshHost: propsRef.current.session.sshHost })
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
          // Multi-line text would execute line-by-line — confirm it first,
          // exactly like a paste (ADR 0002 transparency).
          if (/[\r\n]/.test(text)) {
            setPendingPaste(text)
            return 'guarded'
          }
          window.api.pty.write(ptyId, text)
          return 'typed'
        })
        unsubscribers.push(
          window.api.pty.onData((id, data) => {
            if (id === ptyId) term.write(data)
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
      container.removeEventListener('paste', onPaste, true)
      propsRef.current.registerTyper(null)
      for (const unsubscribe of unsubscribers) unsubscribe()
      for (const disposable of disposables) disposable.dispose()
      if (ptyIdRef.current && !exited) window.api.pty.kill(ptyIdRef.current)
      ptyIdRef.current = null
      termRef.current = null
      fitRef.current = null
      searchRef.current = null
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
    fitRef.current?.fit()
  }, [settings])

  useEffect(() => {
    // Never steal focus back from the paste-guard dialog — keystrokes would
    // land in the live shell behind it.
    if (focused && !findOpen && pendingPaste === null) termRef.current?.focus()
  }, [focused, focusSignal, findOpen, pendingPaste])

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
    <div className={`terminal-pane${focused ? ' focused' : ''}`} onMouseDownCapture={onFocus}>
      <div ref={containerRef} className="terminal-host" />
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
      {pendingPaste !== null && (
        <PasteGuard
          text={pendingPaste}
          onCancel={() => {
            setPendingPaste(null)
            termRef.current?.focus()
          }}
          onPaste={() => {
            // term.paste respects bracketed-paste mode, so shells that
            // support it still receive the text as one safe block.
            termRef.current?.paste(pendingPaste)
            setPendingPaste(null)
            termRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}

function PasteGuard({
  text,
  onPaste,
  onCancel
}: {
  text: string
  onPaste(): void
  onCancel(): void
}): ReactElement {
  const lineCount = text.split(/\r\n|\r|\n/).filter((l) => l.length > 0).length
  const preview = text.length > 600 ? `${text.slice(0, 600)}…` : text
  return (
    <div
      className="modal-overlay"
      onClick={onCancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel()
      }}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">Paste {lineCount} lines?</span>
          <button className="icon-button" onClick={onCancel}>×</button>
        </div>
        <p className="paste-warning">
          Multi-line pastes can start running before you review them — each newline acts
          like pressing Enter.
        </p>
        <pre className="command-preview paste-preview">{preview}</pre>
        <div className="form-actions">
          <button autoFocus className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn-primary" onClick={onPaste}>
            Paste anyway
          </button>
        </div>
      </div>
    </div>
  )
}
