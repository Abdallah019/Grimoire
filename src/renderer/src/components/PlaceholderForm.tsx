import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { extractPlaceholderKeys, fillCommand } from '../../../shared/types'
import type { TerminalActions } from '../contracts'
import '../library.css'

interface PlaceholderFormProps {
  /** The command template with `{{key}}` slots. */
  command: string
  itemId: string
  actions: TerminalActions
  onClose(): void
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
  onClose
}: PlaceholderFormProps): ReactElement {
  const keys = extractPlaceholderKeys(command)
  const [fields, setFields] = useState<FieldState[]>(() => keys.map((k) => ({ key: k, value: '', history: [] })))
  const firstInputRef = useRef<HTMLInputElement>(null)
  const loadedRef = useRef(false)

  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true
    window.api.values.get(itemId).then((mem) => {
      setFields(keys.map((k) => ({
        key: k,
        value: mem[k]?.last ?? '',
        history: mem[k] ? [mem[k].last, ...mem[k].history].filter(Boolean) : []
      })))
    })
  }, [itemId])

  useEffect(() => {
    if (fields.every((f) => f.value !== '' || f.history.length === 0)) {
      firstInputRef.current?.select()
      firstInputRef.current?.focus()
    }
  }, [fields.length > 0 && fields[0].value !== '' || fields.length > 0 && fields[0].history.length > 0])

  useEffect(() => {
    firstInputRef.current?.select()
    firstInputRef.current?.focus()
  }, [])

  const setFieldValue = (key: string, value: string): void => {
    setFields((prev) => prev.map((f) => (f.key === key ? { ...f, value } : f)))
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const values: Record<string, string> = {}
    for (const f of fields) values[f.key] = f.value
    const filled = fillCommand(command, values)
    // ADR 0002: type verbatim, NO trailing newline — user presses Enter.
    await window.api.values.recordUse(itemId, values)
    actions.typeIntoActiveTerminal(filled)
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
                list={`ph-list-${f.key}`}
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
          <div className="form-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Type command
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
    actions.typeIntoActiveTerminal(snippet.command)
    return 'typed'
  }
  return 'needs-form'
}
