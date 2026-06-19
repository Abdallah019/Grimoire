import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { RunbookPanelProps } from '../../contracts'
import { extractPlaceholderKeys, fillCommand } from '../../../../shared/types'
import type { ItemValues } from '../../../../shared/types'
import { loadRunbookProgress, saveRunbookProgress } from '../../lib/persist'
import { appConfirm } from '../../lib/confirm'
import '../../library.css'

type StepStatus = 'pending' | 'current' | 'done' | 'skipped'

export default function RunbookPanel({
  runbook,
  actions,
  target,
  connectionName,
  onOpenConnection,
  onClose
}: RunbookPanelProps): ReactElement {
  const allCommands = runbook.steps.map((s) => s.command ?? '').join(' ')
  const keys = extractPlaceholderKeys(allCommands)
  const metaFor = (key: string): { label?: string; default?: string; options?: string[]; secret?: boolean } =>
    runbook.placeholders?.find((p) => p.key === key) ?? {}
  const isSecret = (key: string): boolean => !!metaFor(key).secret
  /** Drop secret keys before anything that gets written to a plain file. */
  const withoutSecrets = (vals: Record<string, string>): Record<string, string> => {
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(vals)) if (!isSecret(k)) out[k] = v
    return out
  }

  // Restore in-progress state from a previous session, if any (gap 16).
  const saved = loadRunbookProgress(runbook.id)
  const savedValid = saved && saved.statuses.length === runbook.steps.length

  // Phase 1: fill placeholders before starting.
  const [filled, setFilled] = useState<Record<string, string> | null>(
    savedValid ? saved.filled : keys.length === 0 ? {} : null
  )
  const [fillValues, setFillValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      keys.map((k) => [k, savedValid && saved.filled ? saved.filled[k] ?? '' : metaFor(k).default ?? ''])
    )
  )
  // Last-used values pre-fill the form, same as snippet forms (history dropdowns too).
  const [memory, setMemory] = useState<ItemValues>({})
  const firstInputRef = useRef<HTMLInputElement>(null)
  const loadedRef = useRef(false)
  // A runbook run is logged once; re-opening the fill form to edit values
  // mid-run must not append another run-log entry or usage bump.
  const loggedRef = useRef(savedValid)

  useEffect(() => {
    if (loadedRef.current || keys.length === 0) return
    loadedRef.current = true
    void window.api.values.get(runbook.id).then((mem) => {
      setMemory(mem)
      setFillValues((prev) => {
        const next = { ...prev }
        for (const k of keys) {
          // Last-used value wins over the configured default (matches snippet
          // behaviour); secrets come from the keychain below, not here.
          if (!isSecret(k) && mem[k]?.last) next[k] = mem[k].last
        }
        return next
      })
      setTimeout(() => {
        firstInputRef.current?.select()
        firstInputRef.current?.focus()
      }, 0)
    })
    // Prefill secret placeholders from the OS keychain (gap 36); also lets a
    // restored in-progress runbook recover its secrets (which aren't persisted).
    if (keys.some((k) => isSecret(k))) {
      void window.api.secrets.get(runbook.id).then((sec) => {
        setFillValues((prev) => {
          const next = { ...prev }
          for (const k of keys) if (isSecret(k) && !next[k] && sec[k]) next[k] = sec[k]
          return next
        })
        // If we restored mid-run, merge secrets back into the active fill set.
        setFilled((prev) => {
          if (prev === null) return prev
          const next = { ...prev }
          for (const k of keys) if (isSecret(k) && sec[k]) next[k] = sec[k]
          return next
        })
      })
    }
  }, [runbook.id])

  const [currentIdx, setCurrentIdx] = useState(savedValid ? saved.currentIdx : 0)
  const [statuses, setStatuses] = useState<StepStatus[]>(() =>
    savedValid ? saved.statuses : runbook.steps.map((_, i) => (i === 0 ? 'current' : 'pending'))
  )

  const total = runbook.steps.length
  const settledCount = statuses.filter((s) => s === 'done' || s === 'skipped').length
  const finished = settledCount === total

  // Persist progress so a quit/crash mid-runbook can resume (gap 16).
  // Secret values are stripped — they live only in the keychain, never localStorage.
  useEffect(() => {
    if (filled !== null) {
      saveRunbookProgress(runbook.id, { filled: withoutSecrets(filled), statuses, currentIdx })
    }
  }, [runbook.id, filled, statuses, currentIdx])

  // A runbook with no placeholders "starts" on mount; count that as a use.
  useEffect(() => {
    if (keys.length === 0) void window.api.usage.record(runbook.id)
  }, [runbook.id])

  const startChecklist = async (): Promise<void> => {
    const normal = withoutSecrets(fillValues)
    const secret: Record<string, string> = {}
    for (const k of keys) if (isSecret(k)) secret[k] = fillValues[k] ?? ''
    const firstRun = !loggedRef.current
    loggedRef.current = true
    await Promise.all([
      // Plain stores get non-secret values only; secrets go to the OS keychain.
      window.api.values.recordUse(runbook.id, normal),
      Object.keys(secret).length > 0
        ? window.api.secrets.set(runbook.id, secret)
        : Promise.resolve(),
      // Count usage + log the run only on the first start, not on edit-values.
      firstRun ? window.api.usage.record(runbook.id) : Promise.resolve(),
      firstRun
        ? window.api.runlog.append({
            runbookId: runbook.id,
            name: runbook.name,
            startedAt: Date.now(),
            values: normal
          })
        : Promise.resolve()
    ])
    setFilled(fillValues)
  }

  const typeStep = (idx: number): void => {
    const step = runbook.steps[idx]
    if (!step?.command || !filled) return
    // Capture the (now-narrowed) template so the async closure keeps its type.
    const command = step.command
    const cmd = fillCommand(command, filled)
    // ADR 0002: type verbatim, NO newline — user presses Enter.
    const deliver = (): void => {
      if (actions.typeIntoActiveTerminal(cmd) === 'typed') {
        // Activity log records the TEMPLATE, never filled secrets (gap 37).
        void window.api.activity.record({
          at: Date.now(),
          kind: 'runbook-step',
          name: `${runbook.name} › ${step.title}`,
          command
        })
      }
    }
    // Dangerous steps confirm first (gap 38) — the dialog is async.
    if (step.dangerous) {
      void appConfirm({
        title: { key: 'confirm.typeTitle', fallback: 'Type this command?' },
        detail: cmd,
        confirm: { key: 'confirm.type', fallback: 'Type' }
      }).then((ok) => {
        if (ok) deliver()
      })
    } else {
      deliver()
    }
  }

  // Mark a step done/skipped and advance to the next pending one (gap 12).
  const settleStep = (idx: number, result: 'done' | 'skipped'): void => {
    setStatuses((prev) => {
      const next = [...prev]
      next[idx] = result
      const following = next.findIndex((s, i) => i > idx && s !== 'done' && s !== 'skipped')
      if (following !== -1) {
        next[following] = 'current'
        setCurrentIdx(following)
      } else {
        setCurrentIdx(total)
      }
      return next
    })
  }

  const advanceStep = (idx: number): void => settleStep(idx, 'done')
  const skipStep = (idx: number): void => settleStep(idx, 'skipped')

  // Jump to any step (click) or step back — re-opens it as current (gap 12).
  const jumpTo = (idx: number): void => {
    setStatuses((prev) => prev.map((s, i) => (i === idx ? 'current' : s === 'current' ? 'pending' : s)))
    setCurrentIdx(idx)
  }
  const goBack = (): void => {
    if (currentIdx > 0) jumpTo(currentIdx - 1)
  }

  // Re-open the fill form to correct a placeholder value mid-run (gap 13).
  const editValues = (): void => setFilled(null)

  const handleClose = (): void => {
    if (finished || settledCount === 0) {
      onClose()
      return
    }
    void appConfirm({
      title: { key: 'confirm.closeRunbookTitle', fallback: 'Close this runbook?' },
      detail: `${runbook.name} (${settledCount + 1}/${total})`,
      confirm: { key: 'btn.close', fallback: 'Close' }
    }).then((ok) => {
      if (ok) onClose()
    })
  }

  // ---- Fill-once form ----
  if (filled === null) {
    return (
      <div className="runbook-panel">
        <div className="runbook-header">
          <span className="runbook-title" dir="auto">{runbook.name}</span>
          <button className="icon-button" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <p className="runbook-desc">Fill placeholders once — they apply to every step.</p>
        <form
          className="placeholder-form"
          onSubmit={(e) => { e.preventDefault(); void startChecklist() }}
        >
          {keys.map((k, i) => {
            const meta = metaFor(k)
            const history = memory[k] ? [memory[k].last, ...memory[k].history].filter(Boolean) : []
            const val = fillValues[k] ?? ''
            return (
              <div key={k} className="field-row">
                <label className="field-label" htmlFor={`rb-ph-${k}`}>{meta.label || k}{meta.secret ? ' 🔒' : ''}</label>
                {meta.options && meta.options.length > 0 ? (
                  <select
                    id={`rb-ph-${k}`}
                    className="field-input"
                    value={val}
                    onChange={(e) => setFillValues((prev) => ({ ...prev, [k]: e.target.value }))}
                  >
                    {!meta.options.includes(val) && <option value={val}>{val || '—'}</option>}
                    {meta.options.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ) : meta.secret ? (
                  <input
                    id={`rb-ph-${k}`}
                    ref={i === 0 ? firstInputRef : undefined}
                    type="password"
                    className="field-input"
                    value={val}
                    onChange={(e) => setFillValues((prev) => ({ ...prev, [k]: e.target.value }))}
                    autoComplete="off"
                  />
                ) : (
                  <>
                    <input
                      id={`rb-ph-${k}`}
                      ref={i === 0 ? firstInputRef : undefined}
                      className="field-input"
                      list={history.length > 0 ? `rb-list-${k}` : undefined}
                      value={val}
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
                  </>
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
        <span className="runbook-title" dir="auto">{runbook.name}</span>
        <button className="icon-button" aria-label="Close" onClick={handleClose}>×</button>
      </div>
      {/* Commands type into whichever terminal is focused — make that visible,
          so a closed tab can't silently retarget the runbook (ADR 0002). */}
      <div className={`runbook-target${target ? '' : ' missing'}`}>
        {target ? `types into: ${target}` : 'no open terminal'}
        {connectionName && onOpenConnection && (
          <button className="btn-ghost btn-sm" onClick={onOpenConnection}>
            Open {connectionName}
          </button>
        )}
      </div>

      <div className="steps-list">
        {runbook.steps.map((step, idx) => {
          const status = statuses[idx]
          const isCurrent = status === 'current'
          const filledCmd = step.command && filled ? fillCommand(step.command, filled) : undefined
          const mark = status === 'done' ? '✓' : status === 'skipped' ? '⤼' : isCurrent ? '▶' : String(idx + 1)

          return (
            <div key={step.id} className={`step-item step-${status}`}>
              <button
                className="step-indicator"
                title="Jump to this step"
                onClick={() => jumpTo(idx)}
              >
                {mark}
              </button>
              <div className="step-body">
                <div className="step-title" dir="auto">{step.title}</div>
                {isCurrent && step.note && (
                  <div className="step-note">{step.note}</div>
                )}
                {isCurrent && filledCmd && (
                  <pre className="step-command" dir="auto">{filledCmd}</pre>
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
                    <button className="btn-ghost btn-sm" onClick={goBack} disabled={currentIdx === 0}>
                      ‹ Back
                    </button>
                    <button className="btn-ghost btn-sm" onClick={() => skipStep(idx)}>
                      Skip
                    </button>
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
          <span className="footer-done">All steps settled ✓</span>
        ) : (
          <span className="footer-progress">Step {Math.min(currentIdx + 1, total)} of {total}</span>
        )}
        {keys.length > 0 && (
          <button className="btn-ghost btn-sm" onClick={editValues} title="Edit placeholder values">
            Edit values
          </button>
        )}
        <button className="btn-ghost btn-sm" onClick={handleClose}>Close</button>
      </div>
    </div>
  )
}
