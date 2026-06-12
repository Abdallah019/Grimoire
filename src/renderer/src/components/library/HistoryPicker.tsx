import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import { score } from '../../lib/search'
import { loadSessionCommands } from '../../lib/persist'
import '../../library.css'

interface HistoryPickerProps {
  /** One command → pre-filled snippet editor. */
  onPick(command: string): void
  /** Several commands → pre-filled runbook editor (one step each). */
  onPickMany(commands: string[]): void
  onClose(): void
}

/** Browse shell history + this-session commands; promote into a Snippet or Runbook. */
export default function HistoryPicker({ onPick, onPickMany, onClose }: HistoryPickerProps): ReactElement {
  const [fileLines, setFileLines] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  // Multi-select set (insertion order preserved for runbook step order).
  const [selected, setSelected] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  // Commands typed this session (incl. inside ssh) come first, then file history.
  const sessionLines = useMemo(() => loadSessionCommands(), [])

  useEffect(() => {
    void window.api.history.read().then((result) => {
      setFileLines(result)
      setTimeout(() => inputRef.current?.focus(), 0)
    })
  }, [])

  const allLines = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const l of [...sessionLines, ...(fileLines ?? [])]) {
      if (!seen.has(l)) {
        seen.add(l)
        out.push(l)
      }
    }
    return out
  }, [sessionLines, fileLines])

  const q = query.trim()
  const filtered = q
    ? allLines
        .map((l) => ({ l, s: score(q, l) }))
        .filter(({ s }) => s >= 0)
        .sort((a, b) => b.s - a.s)
        .map(({ l }) => l)
        .slice(0, 150)
    : allLines.slice(0, 150)

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const toggle = (line: string): void =>
    setSelected((prev) => (prev.includes(line) ? prev.filter((l) => l !== line) : [...prev, line]))

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (selected.length > 0) onPickMany(selected)
      else if (filtered[activeIndex]) onPick(filtered[activeIndex])
    } else if (event.key === 'Escape') {
      onClose()
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Search history — check several to build a runbook…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck={false}
        />
        {fileLines === null ? (
          <div className="palette-empty">Reading history…</div>
        ) : filtered.length === 0 ? (
          <div className="palette-empty">
            {allLines.length === 0 ? 'No history found yet.' : 'No matches'}
          </div>
        ) : (
          <ul className="palette-list" role="listbox">
            {filtered.map((line, idx) => {
              const isSession = sessionLines.includes(line)
              return (
                <li
                  key={`${idx}-${line}`}
                  role="option"
                  aria-selected={idx === activeIndex}
                  className={`palette-item${idx === activeIndex ? ' active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                >
                  <input
                    type="checkbox"
                    className="history-check"
                    checked={selected.includes(line)}
                    onChange={() => toggle(line)}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <span
                    className="palette-meta history-line"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      onPick(line)
                    }}
                  >
                    {line}
                  </span>
                  {isSession && <span className="palette-kind">session</span>}
                </li>
              )
            })}
          </ul>
        )}
        <div className="palette-footer">
          {selected.length > 0 ? (
            <div className="history-actions">
              <span>{selected.length} selected</span>
              <button className="btn-primary btn-sm" onMouseDown={(e) => { e.preventDefault(); onPickMany(selected) }}>
                Create runbook
              </button>
              <button className="btn-ghost btn-sm" onClick={() => setSelected([])}>Clear</button>
            </div>
          ) : (
            'Click a command → snippet, or check several → runbook'
          )}
        </div>
      </div>
    </div>
  )
}
