import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react'
import type { Connection, Runbook, Snippet, UsageMap } from '../../../../shared/types'
import type { CommandPaletteProps } from '../../contracts'
import { useLibrary } from '../../hooks/useLibrary'
import { extractPlaceholderKeys } from '../../../../shared/types'
import PlaceholderForm, { runSnippet } from './PlaceholderForm'
import { score } from '../../lib/search'
import '../../library.css'

type PickTarget =
  | { kind: 'snippet'; item: Snippet }
  | { kind: 'runbook'; item: Runbook }
  | { kind: 'connection'; item: Connection }
  | { kind: 'adhoc'; host: string }

/** Detect an ssh destination typed directly into the palette (gap 15). */
function looksLikeSshTarget(query: string): string | null {
  let host = query.trim()
  if (!host) return null
  if (/^ssh\s+/i.test(host)) host = host.replace(/^ssh\s+/i, '').trim()
  if (!host || /\s/.test(host)) return null
  // user@host, or a dotted hostname — avoids matching ordinary search words.
  if (/^[\w.-]+@[\w.-]+$/.test(host)) return host
  if (/^[\w.-]+$/.test(host) && host.includes('.')) return host
  return null
}

interface ResultItem {
  key: string
  id: string
  label: string
  meta: string
  target: PickTarget
}

function search(query: string, lib: ReturnType<typeof useLibrary>, usage: UsageMap): ResultItem[] {
  const q = query.trim()
  const results: Array<{ item: ResultItem; score: number }> = []

  for (const s of lib.snippets) {
    const sc = Math.max(
      score(q, s.name),
      q ? score(q, s.command) : -1,
      q ? score(q, s.description ?? '') : -1,
      q ? score(q, s.folder ?? '') : -1,
      q ? 0 : 40
    )
    if (sc >= 0) {
      // Prefer the description (gap 20), falling back to the command text.
      const detail = s.description || s.command
      const meta = s.folder ? `${s.folder} · ${detail}` : detail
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
  const [connForm, setConnForm] = useState<Connection | null>(null)
  const [usage, setUsage] = useState<UsageMap>({})
  const inputRef = useRef<HTMLInputElement>(null)

  const baseResults = search(query, lib, usage)
  const adhocHost = looksLikeSshTarget(query)
  // Offer ad-hoc connect unless an existing connection already uses that host.
  const results: ResultItem[] =
    adhocHost && !lib.connections.some((c) => c.host === adhocHost)
      ? [
          {
            key: 'adhoc',
            id: 'adhoc',
            label: `Connect to ${adhocHost}`,
            meta: 'ad-hoc ssh',
            target: { kind: 'adhoc', host: adhocHost }
          },
          ...baseResults
        ]
      : baseResults

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      setSnippetForm(null)
      setConnForm(null)
      void window.api.usage.get().then(setUsage)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  if (!open) return null

  const pick = (target: PickTarget): void => {
    if (target.kind === 'adhoc') {
      // One-off ssh to a host that isn't in the library yet.
      actions.openConnectionTab({ id: '', name: target.host, host: target.host })
      onClose()
      return
    }
    // Snippets and runbooks record usage when they actually execute (form
    // submit / runbook start); opening a connection is itself the use.
    if (target.kind === 'connection') {
      // A host with {{placeholders}} must be filled before connecting (gap 15).
      if (extractPlaceholderKeys(target.item.host).length > 0) {
        setConnForm(target.item)
        return
      }
      void window.api.usage.record(target.item.id)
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
        placeholders={snippetForm.placeholders}
        itemName={snippetForm.name}
        dangerous={snippetForm.dangerous}
        onClose={() => { setSnippetForm(null); onClose() }}
      />
    )
  }

  if (connForm) {
    return (
      <PlaceholderForm
        command={connForm.host}
        itemId={connForm.id}
        actions={actions}
        submitLabel="Connect"
        onComplete={(filledHost) => {
          void window.api.usage.record(connForm.id)
          actions.openConnectionTab({ ...connForm, host: filledHost })
        }}
        onClose={() => { setConnForm(null); onClose() }}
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
                onMouseDown={(e) => {
                  e.preventDefault()
                  if (e.button === 0) pick(item.target)
                }}
              >
                <span className="palette-label" dir="auto">{item.label}</span>
                <span className="palette-meta" dir="auto">{item.meta}</span>
                <span className="palette-kind">{item.target.kind}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
