import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react'
import type { Connection, Runbook, Snippet, UsageMap } from '../../../shared/types'
import type { CommandPaletteProps } from '../contracts'
import { useLibrary } from '../hooks/useLibrary'
import PlaceholderForm, { runSnippet } from './PlaceholderForm'
import '../library.css'

type PickTarget =
  | { kind: 'snippet'; item: Snippet }
  | { kind: 'runbook'; item: Runbook }
  | { kind: 'connection'; item: Connection }

interface ResultItem {
  key: string
  id: string
  label: string
  meta: string
  target: PickTarget
}

function score(query: string, text: string): number {
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.includes(q)) return 60
  // subsequence
  let qi = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++
  }
  return qi === q.length ? 40 : -1
}

function search(query: string, lib: ReturnType<typeof useLibrary>, usage: UsageMap): ResultItem[] {
  const q = query.trim()
  const results: Array<{ item: ResultItem; score: number }> = []

  for (const s of lib.snippets) {
    const sc = Math.max(score(q, s.name), q ? score(q, s.command) : -1, q ? score(q, s.folder ?? '') : -1, q ? 0 : 40)
    if (sc >= 0) {
      const meta = s.folder ? `${s.folder} · ${s.command}` : s.command
      results.push({ item: { key: `s-${s.id}`, id: s.id, label: s.name, meta, target: { kind: 'snippet', item: s } }, score: sc })
    }
  }
  for (const r of lib.runbooks) {
    const sc = Math.max(score(q, r.name), q ? score(q, r.description ?? '') : -1, q ? score(q, r.folder ?? '') : -1, q ? 0 : 40)
    if (sc >= 0) {
      const baseMeta = `${r.steps.length} step${r.steps.length !== 1 ? 's' : ''}`
      const meta = r.folder ? `${r.folder} · ${baseMeta}` : baseMeta
      results.push({ item: { key: `r-${r.id}`, id: r.id, label: r.name, meta, target: { kind: 'runbook', item: r } }, score: sc })
    }
  }
  for (const c of lib.connections) {
    const sc = Math.max(score(q, c.name), q ? score(q, c.host) : -1, q ? score(q, c.folder ?? '') : -1, q ? 0 : 40)
    if (sc >= 0) {
      const meta = c.folder ? `${c.folder} · ${c.host}` : c.host
      results.push({ item: { key: `c-${c.id}`, id: c.id, label: c.name, meta, target: { kind: 'connection', item: c } }, score: sc })
    }
  }

  // Equal scores break by recency, so most-recently-used floats to the top —
  // with an empty query that makes the palette a "recents" list.
  return results
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const ub = usage[b.item.id]?.lastUsedAt ?? 0
      const ua = usage[a.item.id]?.lastUsedAt ?? 0
      if (ub !== ua) return ub - ua
      return a.item.label.localeCompare(b.item.label, undefined, { sensitivity: 'base' })
    })
    .map((r) => r.item)
}

export default function CommandPalette({
  open,
  onClose,
  actions,
  onStartRunbook
}: CommandPaletteProps): ReactElement | null {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [snippetForm, setSnippetForm] = useState<Snippet | null>(null)
  const [usage, setUsage] = useState<UsageMap>({})
  const inputRef = useRef<HTMLInputElement>(null)

  const results = search(query, lib, usage)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      setSnippetForm(null)
      void window.api.usage.get().then(setUsage)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  if (!open) return null

  const pick = (target: PickTarget): void => {
    void window.api.usage.record(target.item.id)
    if (target.kind === 'connection') {
      actions.openConnectionTab(target.item)
      onClose()
      return
    }
    if (target.kind === 'runbook') {
      onClose()
      onStartRunbook(target.item)
      return
    }
    // snippet
    const result = runSnippet(target.item, actions)
    if (result === 'typed') {
      onClose()
    } else {
      setSnippetForm(target.item)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = results[activeIndex]
      if (item) pick(item.target)
    } else if (event.key === 'Escape') {
      onClose()
    }
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setQuery(event.target.value)
  }

  if (snippetForm) {
    return (
      <PlaceholderForm
        command={snippetForm.command}
        itemId={snippetForm.id}
        actions={actions}
        onClose={() => { setSnippetForm(null); onClose() }}
      />
    )
  }

  const total = lib.snippets.length + lib.runbooks.length + lib.connections.length

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Search snippets, runbooks, connections…"
          value={query}
          onChange={onChange}
          onKeyDown={onKeyDown}
          spellCheck={false}
        />
        {total === 0 ? (
          <div className="palette-empty">
            Library is empty — open the sidebar to add snippets, runbooks, and connections.
          </div>
        ) : results.length === 0 ? (
          <div className="palette-empty">No matches</div>
        ) : (
          <ul className="palette-list" role="listbox">
            {results.map((item, idx) => (
              <li
                key={item.key}
                role="option"
                aria-selected={idx === activeIndex}
                className={`palette-item${idx === activeIndex ? ' active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => { e.preventDefault(); pick(item.target) }}
              >
                <span className="palette-label">{item.label}</span>
                <span className="palette-meta">{item.meta}</span>
                <span className="palette-kind">{item.target.kind}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
