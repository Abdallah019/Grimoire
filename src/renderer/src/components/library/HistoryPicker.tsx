import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import { score } from '../../lib/search'
import '../../library.css'

interface HistoryPickerProps {
  /** Called with the chosen history line — opens a pre-filled snippet editor. */
  onPick(command: string): void
  onClose(): void
}

/** Browse recent shell history and promote a line into a Snippet. */
export default function HistoryPicker({ onPick, onClose }: HistoryPickerProps): ReactElement {
  const [lines, setLines] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void window.api.history.read().then((result) => {
      setLines(result)
      setTimeout(() => inputRef.current?.focus(), 0)
    })
  }, [])

  const q = query.trim()
  const filtered = q
    ? (lines ?? [])
        .map((l) => ({ l, s: score(q, l) }))
        .filter(({ s }) => s >= 0)
        .sort((a, b) => b.s - a.s)
        .map(({ l }) => l)
        .slice(0, 100)
    : (lines ?? []).slice(0, 100)

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const line = filtered[activeIndex]
      if (line) onPick(line)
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
          placeholder="Search your shell history…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck={false}
        />
        {lines === null ? (
          <div className="palette-empty">Reading shell history…</div>
        ) : filtered.length === 0 ? (
          <div className="palette-empty">
            {lines.length === 0
              ? 'No shell history found on this machine.'
              : 'No matches'}
          </div>
        ) : (
          <ul className="palette-list" role="listbox">
            {filtered.map((line, idx) => (
              <li
                key={`${idx}-${line}`}
                role="option"
                aria-selected={idx === activeIndex}
                className={`palette-item${idx === activeIndex ? ' active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onPick(line)
                }}
              >
                <span className="palette-meta history-line">{line}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="palette-footer">Pick a command to save it as a Snippet</div>
      </div>
    </div>
  )
}
