import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import '../../library.css'
import { useT } from '../../lib/i18n'
import { shellLabel } from '../../lib/shells'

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
  const { t } = useT()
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
          <span className="modal-title">{t('topbar.newTab', 'New tab')}</span>
          <button className="icon-button" aria-label={t('btn.close', 'Close')} onClick={onCancel}>×</button>
        </div>

        <label className="field-label" htmlFor="new-tab-name">{t('newTab.name', 'Tab name')}</label>
        <input
          id="new-tab-name"
          ref={nameRef}
          className="field-input"
          placeholder={t('newTab.namePlaceholder', 'Optional — defaults to the running program')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKeyDown}
        />

        <label className="field-label" htmlFor="new-tab-shell" style={{ marginTop: 12 }}>
          {t('newTab.shell', 'Shell')}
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
              {shellLabel(s, t)}
              {i === 0 ? ` (${t('newTab.default', 'default')})` : ''} — {s}
            </option>
          ))}
        </select>

        <div className="form-actions">
          <button className="btn-ghost" onClick={onCancel}>{t('btn.cancel', 'Cancel')}</button>
          <button className="btn-primary" onClick={submit}>{t('newTab.open', 'Open tab')}</button>
        </div>
      </div>
    </div>
  )
}
