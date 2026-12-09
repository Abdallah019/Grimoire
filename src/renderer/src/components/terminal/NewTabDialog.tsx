import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import '../../library.css'

/**
 * Friendly label for a shell-list entry: /bin/zsh → zsh, powershell.exe →
 * powershell, …\Git\bin\bash.exe → Git Bash, wsl:Ubuntu → Ubuntu (WSL).
 */
function shellName(path: string): string {
  if (path.startsWith('wsl:')) return `${path.slice(4)} (WSL)`
  if (/[\\/]git[\\/]bin[\\/]bash\.exe$/i.test(path)) return 'Git Bash'
  const base = path.split(/[\\/]/).pop() || path
  return base.replace(/\.exe$/i, '')
}

interface NewTabDialogProps {
  /** Available login shells (full paths); the first is the system default. */
  shells: string[]
  onCancel(): void
  /** title is '' when left blank (tab then shows the running program's name). */
  onCreate(opts: { title: string; shell: string }): void
}

/**
 * Asks for a tab name (optional) and which shell to launch, before opening a
 * new local tab. The shell list comes from main's OS allowlist, so the picker
 * can only ever offer shells `create` will actually accept.
 */
export default function NewTabDialog({ shells, onCancel, onCreate }: NewTabDialogProps): ReactElement {
  const [name, setName] = useState('')
  const [shell, setShell] = useState(shells[0] ?? '')
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  const submit = (): void => onCreate({ title: name.trim(), shell })

  // Enter from any field opens the tab; Escape cancels.
  const onKeyDown = (e: { key: string }): void => {
    if (e.key === 'Enter') submit()
    else if (e.key === 'Escape') onCancel()
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal new-tab-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">New tab</span>
          <button className="icon-button" aria-label="Close" onClick={onCancel}>×</button>
        </div>

        <label className="field-label" htmlFor="new-tab-name">Tab name</label>
        <input
          id="new-tab-name"
          ref={nameRef}
          className="field-input"
          placeholder="Optional — defaults to the running program"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKeyDown}
        />

        <label className="field-label" htmlFor="new-tab-shell" style={{ marginTop: 12 }}>
          Shell
        </label>
        <select
          id="new-tab-shell"
          className="field-input"
          value={shell}
          onChange={(e) => setShell(e.target.value)}
          onKeyDown={onKeyDown}
        >
          {shells.map((s, i) => (
            <option key={s} value={s}>
              {shellName(s)}
              {i === 0 ? ' (default)' : ''} — {s}
            </option>
          ))}
        </select>

        <div className="form-actions">
          <button className="btn-ghost" onClick={onCancel}>Cancel</button>
          <button className="btn-primary" onClick={submit}>Open tab</button>
        </div>
      </div>
    </div>
  )
}
