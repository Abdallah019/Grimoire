import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { extractPlaceholderKeys, fillCommand } from '../../../../shared/types'
import type { Placeholder } from '../../../../shared/types'
import type { TerminalActions } from '../../contracts'
import '../../library.css'

interface PlaceholderFormProps {
  /** The command template with `{{key}}` slots. */
  command: string
  itemId: string
  actions: TerminalActions
  onClose(): void
  /** Per-key metadata: label, default, options (dropdown choices). */
  placeholders?: Placeholder[]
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
  label: string
  value: string
  history: string[]
  options?: string[]
}

export default function PlaceholderForm({
  command,
  itemId,
  actions,
  onClose,
  placeholders,
  submitLabel,
  onComplete
}: PlaceholderFormProps): ReactElement {
  const metaFor = (key: string): Placeholder | undefined => placeholders?.find((p) => p.key === key)
  const [fields, setFields] = useState<FieldState[]>(() =>
    extractPlaceholderKeys(command).map((k) => {
      const m = metaFor(k)
      return {
        key: k,
        label: m?.label || k,
        value: m?.default ?? '',
        history: [],
        options: m?.options
      }
    })
  )
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const firstInputRef = useRef<HTMLInputElement>(null)
  const typedRef = useRef(false)

  // Copy the filled command to the clipboard instead of typing it (gap 19) —
  // useful when there's no open terminal.
  const copyFilled = async (): Promise<void> => {
    const values: Record<string, string> = {}
    for (const f of fields) values[f.key] = f.value
    await window.api.clipboard.write(fillCommand(command, values))
    await window.api.values.recordUse(itemId, values)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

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
          // Last-used value wins over the configured default; never clobber typing.
          value: !typedRef.current ? (memory[f.key]?.last ?? f.value) : f.value,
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
                {f.label}
              </label>
              {f.options && f.options.length > 0 ? (
                <select
                  id={`ph-${f.key}`}
                  className="field-input"
                  value={f.value}
                  onChange={(e) => setFieldValue(f.key, e.target.value)}
                >
                  {/* Allow the default/last value even if it's not in the list. */}
                  {!f.options.includes(f.value) && <option value={f.value}>{f.value || '—'}</option>}
                  {f.options.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <>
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
                </>
              )}
            </div>
          ))}
          {error && <p className="form-error">{error}</p>}
          <div className="form-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            {!onComplete && (
              <button type="button" className="btn-ghost" onClick={() => void copyFilled()}>
                {copied ? 'Copied ✓' : 'Copy'}
              </button>
            )}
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
