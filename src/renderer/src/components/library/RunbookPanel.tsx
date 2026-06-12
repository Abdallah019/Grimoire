import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { RunbookPanelProps } from '../../contracts'
import { extractPlaceholderKeys, fillCommand } from '../../../../shared/types'
import type { ItemValues } from '../../../../shared/types'
import { loadRunbookProgress, saveRunbookProgress } from '../../lib/persist'
import '../../library.css'

type StepStatus = 'pending' | 'current' | 'done'

export default function RunbookPanel({
  runbook,
  actions,
  target,
  onClose
}: RunbookPanelProps): ReactElement {
  const allCommands = runbook.steps.map((s) => s.command ?? '').join(' ')
  const keys = extractPlaceholderKeys(allCommands)

  // Restore in-progress state from a previous session, if any (gap 16).
  const saved = loadRunbookProgress(runbook.id)
  const savedValid = saved && saved.statuses.length === runbook.steps.length

  // Phase 1: fill placeholders before starting.
  const [filled, setFilled] = useState<Record<string, string> | null>(
    savedValid ? saved.filled : keys.length === 0 ? {} : null
  )
  const [fillValues, setFillValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(keys.map((k) => [k, savedValid && saved.filled ? saved.filled[k] ?? '' : '']))
  )
  // Last-used values pre-fill the form, same as snippet forms (history dropdowns too).
  const [memory, setMemory] = useState<ItemValues>({})
  const firstInputRef = useRef<HTMLInputElement>(null)
  const loadedRef = useRef(false)

  useEffect(() => {
    if (loadedRef.current || keys.length === 0) return
    loadedRef.current = true
    void window.api.values.get(runbook.id).then((mem) => {
      setMemory(mem)
      setFillValues((prev) => {
        const next = { ...prev }
        for (const k of keys) {
          if (!next[k]) next[k] = mem[k]?.last ?? ''
        }
        return next
      })
      setTimeout(() => {
        firstInputRef.current?.select()
        firstInputRef.current?.focus()
      }, 0)
    })
  }, [runbook.id])

  const [currentIdx, setCurrentIdx] = useState(savedValid ? saved.currentIdx : 0)
  const [statuses, setStatuses] = useState<StepStatus[]>(() =>
    savedValid ? saved.statuses : runbook.steps.map((_, i) => (i === 0 ? 'current' : 'pending'))
  )

  const total = runbook.steps.length
  const doneCount = statuses.filter((s) => s === 'done').length
  const finished = doneCount === total

  // Persist progress so a quit/crash mid-runbook can resume (gap 16).
  useEffect(() => {
    if (filled !== null) saveRunbookProgress(runbook.id, { filled, statuses, currentIdx })
  }, [runbook.id, filled, statuses, currentIdx])

  // A runbook with no placeholders "starts" on mount; count that as a use.
  useEffect(() => {
    if (keys.length === 0) void window.api.usage.record(runbook.id)
  }, [runbook.id])

  const startChecklist = async (): Promise<void> => {
    await Promise.all([
      window.api.values.recordUse(runbook.id, fillValues),
      window.api.usage.record(runbook.id)
    ])
    setFilled(fillValues)
  }

  const typeStep = (idx: number): void => {
    const step = runbook.steps[idx]
    if (!step?.command || !filled) return
    const cmd = fillCommand(step.command, filled)
    // ADR 0002: type verbatim, NO newline — user presses Enter.
    actions.typeIntoActiveTerminal(cmd)
  }

  const advanceStep = (idx: number): void => {
    setStatuses((prev) => {
      const next = [...prev]
      next[idx] = 'done'
      if (idx + 1 < total) next[idx + 1] = 'current'
      return next
    })
    setCurrentIdx(idx + 1)
  }

  const handleClose = (): void => {
    if (finished || doneCount === 0) {
      onClose()
      return
    }
    if (window.confirm(`Close runbook "${runbook.name}"? You're on step ${doneCount + 1} of ${total}.`)) {
      onClose()
    }
  }

  // ---- Fill-once form ----
  if (filled === null) {
    return (
      <div className="runbook-panel">
        <div className="runbook-header">
          <span className="runbook-title">{runbook.name}</span>
          <button className="icon-button" onClick={onClose}>×</button>
        </div>
        <p className="runbook-desc">Fill placeholders once — they apply to every step.</p>
        <form
          className="placeholder-form"
          onSubmit={(e) => { e.preventDefault(); void startChecklist() }}
        >
          {keys.map((k, i) => {
            const history = memory[k] ? [memory[k].last, ...memory[k].history].filter(Boolean) : []
            return (
              <div key={k} className="field-row">
                <label className="field-label" htmlFor={`rb-ph-${k}`}>{k}</label>
                <input
                  id={`rb-ph-${k}`}
                  ref={i === 0 ? firstInputRef : undefined}
                  className="field-input"
                  list={history.length > 0 ? `rb-list-${k}` : undefined}
                  value={fillValues[k] ?? ''}
                  onChange={(e) => setFillValues((prev) => ({ ...prev, [k]: e.target.value }))}
                  autoFocus={i === 0}
                  autoComplete="off"
                />
                {history.length > 0 && (
                  <datalist id={`rb-list-${k}`}>
                    {history.map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                )}
              </div>
            )
          })}
          <div className="form-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary">Start</button>
          </div>
        </form>
      </div>
    )
  }

  // ---- Checklist ----
  return (
    <div className="runbook-panel">
      <div className="runbook-header">
        <span className="runbook-title">{runbook.name}</span>
        <button className="icon-button" onClick={handleClose}>×</button>
      </div>
      {/* Commands type into whichever terminal is focused — make that visible,
          so a closed tab can't silently retarget the runbook (ADR 0002). */}
      <div className={`runbook-target${target ? '' : ' missing'}`}>
        {target ? `types into: ${target}` : 'no open terminal'}
      </div>

      <div className="steps-list">
        {runbook.steps.map((step, idx) => {
          const status = statuses[idx]
          const isCurrent = status === 'current'
          const isDone = status === 'done'
          const filledCmd = step.command && filled ? fillCommand(step.command, filled) : undefined

          return (
            <div key={step.id} className={`step-item step-${status}`}>
              <div className="step-indicator">
                {isDone ? '✓' : isCurrent ? '▶' : String(idx + 1)}
              </div>
              <div className="step-body">
                <div className="step-title">{step.title}</div>
                {isCurrent && step.note && (
                  <div className="step-note">{step.note}</div>
                )}
                {isCurrent && filledCmd && (
                  <pre className="step-command">{filledCmd}</pre>
                )}
                {isCurrent && (
                  <div className="step-buttons">
                    {filledCmd && (
                      <button
                        className="btn-ghost btn-sm"
                        disabled={!target}
                        title={target ? undefined : 'No open terminal'}
                        onClick={() => typeStep(idx)}
                      >
                        Type command
                      </button>
                    )}
                    <button className="btn-primary btn-sm" onClick={() => advanceStep(idx)}>
                      {idx < total - 1 ? 'Done, next ›' : 'Done ✓'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="runbook-footer">
        {finished ? (
          <span className="footer-done">All steps done ✓</span>
        ) : (
          <span className="footer-progress">Step {Math.min(currentIdx + 1, total)} of {total}</span>
        )}
        <button className="btn-ghost btn-sm" onClick={handleClose}>Close</button>
      </div>
    </div>
  )
}
