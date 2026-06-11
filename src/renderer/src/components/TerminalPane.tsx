import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import { Terminal } from '@xterm/xterm'
import type { ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { WebglAddon } from '@xterm/addon-webgl'
import '@xterm/xterm/css/xterm.css'
import { APP_SHORTCUT_KEYS, isMod } from '../lib/keys'

const DARK_THEME: ITheme = {
  background: '#1e1e22',
  foreground: '#d6d6dd',
  cursor: '#7aa2f7',
  cursorAccent: '#1e1e22',
  selectionBackground: '#3a3f58',
  black: '#1b1b1f',
  red: '#f7768e',
  green: '#9ece6a',
  yellow: '#e0af68',
  blue: '#7aa2f7',
  magenta: '#bb9af7',
  cyan: '#7dcfff',
  white: '#c0caf5',
  brightBlack: '#55555f',
  brightRed: '#ff899d',
  brightGreen: '#b9f27c',
  brightYellow: '#ffcf86',
  brightBlue: '#8cb3ff',
  brightMagenta: '#d0aaff',
  brightCyan: '#a4daff',
  brightWhite: '#e6e6ee'
}

interface TerminalPaneProps {
  session: { key: string; sshHost?: string }
  focused: boolean
  /** Bumped by App when DOM focus should return to this pane (if focused). */
  focusSignal: number
  onFocus(): void
  onPtyCreated(ptyId: string): void
  onExited(): void
}

export default function TerminalPane(props: TerminalPaneProps): ReactElement {
  const { focused, focusSignal, onFocus } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const searchRef = useRef<SearchAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')

  // Latest props for the once-only mount effect.
  const propsRef = useRef(props)
  propsRef.current = props

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let disposed = false
    let exited = false

    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 13,
      scrollback: 10000,
      theme: DARK_THEME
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
      })
    ]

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
        unsubscribers.push(
          window.api.pty.onData((id, data) => {
            if (id === ptyId) term.write(data)
          }),
          window.api.pty.onExit((id) => {
            if (id !== ptyId) return
            exited = true
            propsRef.current.onExited()
          })
        )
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
      for (const unsubscribe of unsubscribers) unsubscribe()
      for (const disposable of disposables) disposable.dispose()
      if (ptyIdRef.current && !exited) window.api.pty.kill(ptyIdRef.current)
      ptyIdRef.current = null
      termRef.current = null
      searchRef.current = null
      term.dispose()
    }
  }, [])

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
    </div>
  )
}
