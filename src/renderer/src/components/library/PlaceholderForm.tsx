import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { extractPlaceholderKeys, fillCommand } from '../../../../shared/types'
import type { TerminalActions } from '../../contracts'
import '../../library.css'

interface PlaceholderFormProps {
  /** The command template with `{{key}}` slots. */
  command: string
  itemId: string
  actions: TerminalActions
  onClose(): void
  /** Submit label override (default "Type command"). */
  submitLabel?: string
  /**
   * When provided, the filled string is handed back instead of being typed
   * into the terminal — used for connection hosts with placeholders.
   */
  onComplete?(filled: string, values: Record<string, string>): void
}

interface FieldState {
  key: string
  value: string
  history: string[]
}

export default function PlaceholderForm({
  command,
  itemId,
  actions,
  onClose,
  submitLabel,
  onComplete
}: PlaceholderFormProps): ReactElement {
  const [fields, setFields] = useState<FieldState[]>(() =>
    extractPlaceholderKeys(command).map((k) => ({ key: k, value: '', history: [] }))
  )
  const [error, setError] = useState<string | null>(null)
  const firstInputRef = useRef<HTMLInputElement>(null)
  const typedRef = useRef(false)

  // Focus immediately so typing works even before the values load resolves.
  useEffect(() => {
    firstInputRef.current?.focus()
  }, [])

  // Pre-fill last-used values, but never clobber anything the user already typed.
  useEffect(() => {
    let cancelled = false
    void window.api.values.get(itemId).then((memory) => {
      if (cancelled) return
      setFields((prev) =>
        prev.map((f) => ({
          ...f,
          value: f.value === '' && !typedRef.current ? (memory[f.key]?.last ?? '') : f.value,
          history: memory[f.key] ? [memory[f.key].last, ...memory[f.key].history].filter(Boolean) : []
        }))
      )
      // Select the pre-filled value so an unchanged rerun is Enter-through and
      // a changed one starts typing over the old value.
      setTimeout(() => {
        if (!typedRef.current) {
          firstInputRef.current?.select()
          firstInputRef.current?.focus()
        }
      }, 0)
    })
    return () => {
      cancelled = true
    }
  }, [itemId])

  const setFieldValue = (key: string, value: string): void => {
    typedRef.current = true
    setFields((prev) => prev.map((f) => (f.key === key ? { ...f, value } : f)))
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const values: Record<string, string> = {}
    for (const f of fields) values[f.key] = f.value
    const filled = fillCommand(command, values)
    // Connection-host mode: hand the filled value back, don't type it.
    if (onComplete) {
      await window.api.values.recordUse(itemId, values)
      onComplete(filled, values)
      onClose()
      return
    }
    // ADR 0002: typed verbatim, NO trailing newline — the user presses Enter.
    const result = actions.typeIntoActiveTerminal(filled)
    if (result === 'none') {
      setError('No open terminal — open a tab first')
      return
    }
    // Record only on actual delivery, so a canceled form (or a paste guard the
    // user may still cancel) never counts as a use.
    if (result === 'typed') {
      await Promise.all([
        window.api.values.recordUse(itemId, values),
        window.api.usage.record(itemId)
      ])
    }
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">Fill command</span>
          <button className="icon-button" onClick={onClose}>×</button>
        </div>
        <pre className="command-preview">{command}</pre>
        <form onSubmit={submit} className="placeholder-form">
          {fields.map((f, i) => (
            <div key={f.key} className="field-row">
              <label htmlFor={`ph-${f.key}`} className="field-label">
                {f.key}
              </label>
              <input
                id={`ph-${f.key}`}
                ref={i === 0 ? firstInputRef : undefined}
                list={f.history.length > 0 ? `ph-list-${f.key}` : undefined}
                value={f.value}
                onChange={(e) => setFieldValue(f.key, e.target.value)}
                className="field-input"
                autoComplete="off"
              />
              {f.history.length > 0 && (
                <datalist id={`ph-list-${f.key}`}>
                  {f.history.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              )}
            </div>
          ))}
          {error && <p className="form-error">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {submitLabel ?? 'Type command'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/** Run a snippet directly: skips the form when there are no placeholders. */
export function runSnippet(
  snippet: { id: string; command: string },
  actions: TerminalActions
): 'typed' | 'needs-form' {
  const keys = extractPlaceholderKeys(snippet.command)
  if (keys.length === 0) {
    // Usage counts only when text was actually delivered — not when the paste
    // guard opened (cancellable) and not when no terminal existed.
    if (actions.typeIntoActiveTerminal(snippet.command) === 'typed') {
      void window.api.usage.record(snippet.id)
    }
    return 'typed'
  }
  return 'needs-form'
}
