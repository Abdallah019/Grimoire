import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { SerializeAddon } from '@xterm/addon-serialize'
import { WebglAddon } from '@xterm/addon-webgl'
import '@xterm/xterm/css/xterm.css'
import '../../library.css'
import { isMod, isPaneNav } from '../../lib/keys'
import { commandMatches, isWindowShortcutEvent } from '../../lib/keybindings'
import { themeById } from '../../lib/themes'
import { addSessionCommand } from '../../lib/persist'
import { useSettings } from '../../hooks/useSettings'
import { useT } from '../../lib/i18n'
import { SSH_NOT_FOUND_ERROR } from '../../../../shared/types'
import { shellPath } from '../../lib/shells'

/** Strip a shell prompt prefix so the captured text is just the command. */
function stripPrompt(line: string): string {
  // cmd.exe's prompt ("C:\Users\me>") has no space before the command, so the
  // generic rule below would keep the prompt as part of it.
  const cmd = line.match(/^[A-Za-z]:\\[^>]*>(.*)$/)
  if (cmd) return cmd[1].trim()
  const m = line.match(/^.*?[#$%>]\s+(.*)$/)
  return (m ? m[1] : line).trim()
}

interface TerminalPaneProps {
  session: { key: string; sshHost?: string; sshOptions?: string; color?: string; cwd?: string; shell?: string; title?: string; customTitle?: string }
  focused: boolean
  /** True when this pane's TAB is the active tab (false for any background tab). */
  tabActive: boolean
  /** Bumped by App when DOM focus should return to this pane (if focused). */
  focusSignal: number
  onFocus(): void
  /** shell: the shell main actually launched (undefined for ssh). */
  onPtyCreated(ptyId: string, shell: string | undefined): void
  onExited(): void
  /** Foreground process name or OSC title — App shows it on the tab. */
  onTitle(title: string): void
  /** Output arrived while the tab is in the background — App marks the tab. */
  onActivity(): void
  /** Live keystrokes/paste leave the pane through here so App routes them to the pty. */
  onInput(data: string): void
  /**
   * Hands App a function that types text into this pane (ADR 0002: no auto
   * newline; multi-line text triggers the paste guard and reports 'guarded').
   * Called with null on teardown.
   */
  registerTyper(typer: ((text: string) => 'typed' | 'guarded') | null): void
  /** True when this pane's tab is split — shows per-pane chrome (name + close). */
  showClose?: boolean
  /** Close just this pane (kept distinct from closing the whole tab). */
  onClose?(): void
  /** Rename this pane (empty string clears the custom name). Split only. */
  onRename?(title: string): void
}

export default function TerminalPane(props: TerminalPaneProps): ReactElement {
  const { focused, focusSignal, onFocus } = props
  const { settings } = useSettings()
  const { t } = useT()
  const containerRef = useRef<HTMLDivElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const searchRef = useRef<SearchAddon | null>(null)
  const serializeRef = useRef<SerializeAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pendingPaste, setPendingPaste] = useState<string | null>(null)
  // Inline pane rename (split only): editingName toggles the name input.
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')

  // Latest props/settings for the once-only mount effect.
  const propsRef = useRef(props)
  propsRef.current = props
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const tRef = useRef(t)
  tRef.current = t
  // Whether we've already flagged background activity since the last focus.
  const activityNotifiedRef = useRef(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let disposed = false
    let exited = false
    // When this pane last raised a bell notification (throttle, see onBell).
    let lastBellNotice = 0

    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: settingsRef.current.fontFamily,
      fontSize: settingsRef.current.fontSize,
      scrollback: settingsRef.current.scrollback,
      // Windows only: ConPTY reprints the screen and rewraps long lines itself.
      // Left unset, xterm treats it like a Unix pty and redoes both — garbling
      // wrapped output and eating the scrollback of anything that redraws a lot.
      windowsPty: window.api.windowsPty,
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

    // Clear (Mod+K) wipes the screen and scrollback, leaving the prompt as the
    // top line. On macOS/Linux it is local only: xterm redraws, nothing reaches
    // the shell. On Windows the console layer and PowerShell's line editor
    // remember which row the prompt is on, so a local-only clear made typed
    // text land rows below the prompt. There, cmd (which has no clear key) gets
    // the local clear plus ConPTY told to drop its copy; every other shell gets
    // Ctrl+L — its own clear-screen key, which keeps the line being typed and
    // runs nothing (ADR 0002) — and the scrollback is dropped locally, also
    // after the shell's redraw in case its clear scrolled anything up.
    const clearTerminal = (): void => {
      const ptyId = ptyIdRef.current
      if (window.api.platform !== 'win32' || !ptyId) {
        term.clear()
        return
      }
      const session = propsRef.current.session
      if (!session.sshHost && /(^|[\\/])cmd\.exe$/i.test(session.shell ?? '')) {
        term.clear()
        window.api.pty.clear(ptyId)
        return
      }
      term.write('\x1b[3J')
      window.api.pty.write(ptyId, '\x0c')
      setTimeout(() => {
        if (!disposed) term.write('\x1b[3J')
      }, 300)
    }

    const saveScrollback = (): void => {
      void window.api.terminal.saveScrollback(serialize.serialize())
    }

    term.attachCustomKeyEventHandler((event) => {
      // Pane navigation (mod+Option+Arrow) must bubble to the window handler,
      // not reach the shell — let it through without xterm consuming it.
      if (event.type === 'keydown' && isPaneNav(event)) return false
      if (event.type !== 'keydown' || !isMod(event)) return true
      const kb = settingsRef.current.keybindings
      // Find / clear / save are caught here (gap 5) before they reach the shell.
      if (commandMatches(event, kb, 'find')) {
        event.preventDefault()
        setFindOpen(true)
        return false
      }
      if (commandMatches(event, kb, 'clear')) {
        event.preventDefault()
        clearTerminal()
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
      // A bell is a "finished / needs you" signal (gap 3) — Claude Code rings
      // it when it's done or waiting for input. Notify when it would otherwise
      // be missed: the tab is in the background, or Grimoire itself isn't the
      // focused window (then the taskbar icon flashes too). At most one per
      // pane every 10 s, so a chatty program can't flood. Clicking the
      // notification brings Grimoire forward on this pane.
      term.onBell(() => {
        const away = !propsRef.current.tabActive || !document.hasFocus()
        if (!away) return
        if (!document.hasFocus()) window.api.window.requestAttention()
        const now = Date.now()
        if (typeof Notification === 'undefined' || now - lastBellNotice < 10_000) return
        lastBellNotice = now
        try {
          const session = propsRef.current.session
          const name = session.customTitle || session.title || session.sshHost || 'Grimoire'
          // Local OS notification only — no network (ADR 0003).
          const notice = new Notification('Grimoire', {
            body: tRef.current('notify.bell', '{name} needs your attention').replace('{name}', name)
          })
          notice.onclick = () => {
            window.api.window.focus()
            propsRef.current.onFocus()
          }
        } catch {
          // notifications unavailable — ignore
        }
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
        return
      }
      // Single-line paste: let xterm insert it as-is. Nothing runs until the
      // user presses Enter (ADR 0002 — text is typed, never auto-executed).
    }
    container.addEventListener('paste', onPaste, true)

    // Right-click paste (gap 7): read the OS clipboard and paste it exactly as a
    // keyboard paste would — through xterm's paste, so a program that enabled
    // bracketed paste (Claude Code, vim, modern shells) receives it marked as a
    // paste. Typed in raw instead, it looked like fast keystrokes, and Claude
    // Code inserted it twice.
    const onContextMenu = (event: MouseEvent): void => {
      if (!settingsRef.current.rightClickPaste) return
      event.preventDefault()
      void window.api.clipboard.read().then((text) => {
        if (!text || disposed) return
        if (/[\r\n]/.test(text)) setPendingPaste(text)
        else term.paste(text)
      })
    }
    container.addEventListener('contextmenu', onContextMenu)

    // While right-click pastes, keep the click itself from the running program:
    // xterm reports it to anything that tracks the mouse, and Claude Code pastes
    // on right-click too, so the text landed twice. Capture phase beats xterm's
    // own mousedown handler, which also takes focus — so do that here instead.
    const onRightMouseDown = (event: MouseEvent): void => {
      if (event.button !== 2 || !settingsRef.current.rightClickPaste) return
      event.preventDefault()
      event.stopPropagation()
      term.focus()
    }
    container.addEventListener('mousedown', onRightMouseDown, true)

    // Dropping files or folders onto the pane types their paths, quoted for
    // this pane's shell (as Windows Terminal and Terminal.app do). It goes in
    // as a paste, so a program that asked for bracketed paste (Claude Code
    // takes dropped image paths) sees one. Nothing runs until Enter (ADR 0002).
    const onDragOver = (event: DragEvent): void => {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (event: DragEvent): void => {
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length === 0) return
      event.preventDefault()
      const session = propsRef.current.session
      const shell = session.sshHost ? undefined : session.shell
      const paths = files.map((file) => window.api.files.pathFor(file)).filter(Boolean)
      if (paths.length === 0) return
      term.paste(paths.map((p) => shellPath(p, shell, window.api.platform)).join(' '))
      term.focus()
    }
    container.addEventListener('dragover', onDragOver)
    container.addEventListener('drop', onDrop)

    const unsubscribers: Array<() => void> = []

    // The size the pty starts at. Resizes while it is starting are dropped by
    // onResize (no pty id yet), so it is caught up once the id arrives below.
    const startSize = { cols: term.cols, rows: term.rows }
    window.api.pty
      .create({
        cols: startSize.cols,
        rows: startSize.rows,
        sshHost: propsRef.current.session.sshHost,
        sshOptions: propsRef.current.session.sshOptions,
        cwd: propsRef.current.session.cwd,
        shell: propsRef.current.session.shell
      })
      .then(({ id: ptyId, shell: launchedShell }) => {
        if (disposed) {
          // Effect was cleaned up (e.g. StrictMode double-mount) before the
          // pty id arrived; reap it so no orphan shell survives.
          window.api.pty.kill(ptyId)
          return
        }
        ptyIdRef.current = ptyId
        // If the pane changed size while the shell was starting (layout
        // settling, a scrollbar appearing), the pty still has the old size and
        // full-screen programs like Claude Code draw for the wrong width — their
        // full-width lines wrap and redraws land on top of each other. Sync it.
        if (term.cols !== startSize.cols || term.rows !== startSize.rows) {
          window.api.pty.resize(ptyId, term.cols, term.rows)
        }
        propsRef.current.onPtyCreated(ptyId, launchedShell)
        propsRef.current.registerTyper((text) => {
          // Multi-line text would execute line-by-line — confirm it first,
          // exactly like a paste (ADR 0002 transparency).
          if (/[\r\n]/.test(text)) {
            setPendingPaste(text)
            return 'guarded'
          }
          // Single-line: type it into the terminal and stop. The user presses
          // Enter to run it (ADR 0002 — never auto-execute).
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
        const raw = err instanceof Error ? err.message : String(err)
        const message = raw.includes(SSH_NOT_FOUND_ERROR)
          ? tRef.current(
              'session.sshMissing',
              'no ssh client is installed. On Windows, add one in Settings → Optional features → “OpenSSH Client”, then reopen this connection.'
            )
          : raw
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
      container.removeEventListener('contextmenu', onContextMenu)
      container.removeEventListener('mousedown', onRightMouseDown, true)
      container.removeEventListener('dragover', onDragOver)
      container.removeEventListener('drop', onDrop)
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
    // Never steal focus back from the paste-guard dialog or the rename input —
    // keystrokes would land in the live shell behind them.
    if (focused && !findOpen && pendingPaste === null && !editingName) {
      termRef.current?.focus()
      // In a tall, scrollable split, bring the newly focused pane into view
      // (no-op when it's already visible).
      paneRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [focused, focusSignal, findOpen, pendingPaste, editingName])

  const closeFind = (): void => {
    setFindOpen(false)
    searchRef.current?.clearDecorations()
    termRef.current?.focus()
  }

  // The label shown in the pane's name chip: the user's name, else the live title.
  const paneLabel = props.session.customTitle || props.session.title || ''

  const startRename = (): void => {
    setNameDraft(props.session.customTitle ?? '')
    setEditingName(true)
  }

  const commitRename = (): void => {
    props.onRename?.(nameDraft)
    setEditingName(false)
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
      ref={paneRef}
      className={`terminal-pane${focused ? ' focused' : ''}`}
      onMouseDownCapture={onFocus}
      // Per-connection color: a left border so prod/dev tabs are unmistakable (gap 4).
      style={props.session.color ? { borderLeft: `2px solid ${props.session.color}` } : undefined}
    >
      <div ref={containerRef} className="terminal-host" />
      {props.showClose && !findOpen && (
        // Split only: a name chip in the top-left so you can tell panes apart.
        // A named pane shows its label persistently as a hint; an unnamed one
        // shows the live title and reveals on hover/focus. Double-click to edit.
        editingName ? (
          <input
            autoFocus
            className="pane-name-input"
            value={nameDraft}
            placeholder={t('pane.namePlaceholder', 'Name…')}
            spellCheck={false}
            onChange={(e) => setNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename()
              else if (e.key === 'Escape') {
                setEditingName(false)
                termRef.current?.focus()
              }
            }}
            onBlur={commitRename}
            onFocus={(e) => e.target.select()}
          />
        ) : (
          paneLabel && (
            <button
              className={`pane-name${props.session.customTitle ? ' named' : ''}`}
              title={t('pane.rename', 'Double-click to rename')}
              onDoubleClick={startRename}
            >
              <span dir="auto">{paneLabel}</span>
            </button>
          )
        )
      )}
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
      {pendingPaste !== null && (
        <PasteGuard
          text={pendingPaste}
          onCancel={() => {
            setPendingPaste(null)
            termRef.current?.focus()
          }}
          onPaste={() => {
            // term.paste respects bracketed-paste mode, so shells that
            // support it still receive the text as one safe block. It flows
            // through term.onData → App routing.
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
  const { t } = useT()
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
          <span className="modal-title">
            {t('paste.title', 'This will run automatically')}
          </span>
          <button className="icon-button" aria-label={t('btn.close', 'Close')} onClick={onCancel}>×</button>
        </div>
        <p className="paste-warning">
          {t('paste.warning', 'It has {n} lines, so it runs as soon as it’s typed. Check it first.').replace(
            '{n}',
            String(lineCount)
          )}
        </p>
        <pre className="command-preview paste-preview">{preview}</pre>
        <div className="form-actions">
          <button className="btn-ghost" onClick={onCancel}>
            {t('btn.cancel', 'Cancel')}
          </button>
          {/* Primary + autofocused: pressing Enter confirms and the multi-line
              text is delivered to the terminal. */}
          <button autoFocus className="btn-primary" onClick={onPaste}>
            {t('paste.confirm', 'Run anyway')}
          </button>
        </div>
      </div>
    </div>
  )
}
