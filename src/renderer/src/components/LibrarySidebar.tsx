import { useState } from 'react'
import type { ReactElement } from 'react'
import type { Connection, Runbook, Snippet } from '../../../shared/types'
import type { LibrarySidebarProps } from '../contracts'
import { useLibrary } from '../hooks/useLibrary'
import PlaceholderForm, { runSnippet } from './PlaceholderForm'
import {
  ConnectionEditor,
  ItemEditorModal,
  RunbookEditor,
  SnippetEditor
} from './ItemEditor'
import '../library.css'

type EditTarget =
  | { kind: 'snippet'; item?: Snippet }
  | { kind: 'runbook'; item?: Runbook }
  | { kind: 'connection'; item?: Connection }

type DeleteTarget =
  | { kind: 'snippet'; id: string }
  | { kind: 'runbook'; id: string }
  | { kind: 'connection'; id: string }

export default function LibrarySidebar({ actions, onStartRunbook }: LibrarySidebarProps): ReactElement {
  const lib = useLibrary()
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [snippetForm, setSnippetForm] = useState<Snippet | null>(null)
  const [confirming, setConfirming] = useState<DeleteTarget | null>(null)

  const toggle = (section: string): void =>
    setCollapsed((prev) => ({ ...prev, [section]: !prev[section] }))

  const pickSnippet = (snippet: Snippet): void => {
    const result = runSnippet(snippet, actions)
    if (result === 'needs-form') setSnippetForm(snippet)
  }

  const deleteItem = async (target: DeleteTarget): Promise<void> => {
    if (target.kind === 'snippet') await lib.removeSnippet(target.id)
    else if (target.kind === 'runbook') await lib.removeRunbook(target.id)
    else await lib.removeConnection(target.id)
    setConfirming(null)
  }

  return (
    <div className="library-sidebar">
      {/* ---- Snippets ---- */}
      <Section
        title="Snippets"
        count={lib.snippets.length}
        collapsed={collapsed['snippets']}
        onToggle={() => toggle('snippets')}
        onAdd={() => setEditing({ kind: 'snippet' })}
      >
        {lib.snippets.length === 0 ? (
          <div className="section-empty">No snippets yet — add one to save a command.</div>
        ) : (
          lib.snippets.map((s) => (
            <div key={s.id} className="library-item" onClick={() => pickSnippet(s)}>
              <div className="item-name">{s.name}</div>
              <div className="item-meta code">{s.command}</div>
              <div className="item-actions">
                <button
                  className="icon-button item-btn"
                  title="Edit"
                  onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'snippet', item: s }) }}
                >✏︎</button>
                <button
                  className="icon-button item-btn danger"
                  title="Delete"
                  onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'snippet', id: s.id }) }}
                >🗑</button>
              </div>
            </div>
          ))
        )}
      </Section>

      {/* ---- Runbooks ---- */}
      <Section
        title="Runbooks"
        count={lib.runbooks.length}
        collapsed={collapsed['runbooks']}
        onToggle={() => toggle('runbooks')}
        onAdd={() => setEditing({ kind: 'runbook' })}
      >
        {lib.runbooks.length === 0 ? (
          <div className="section-empty">No runbooks yet — add one to guide a procedure.</div>
        ) : (
          lib.runbooks.map((r) => (
            <div key={r.id} className="library-item" onClick={() => onStartRunbook(r)}>
              <div className="item-name">{r.name}</div>
              <div className="item-meta">{r.steps.length} step{r.steps.length !== 1 ? 's' : ''}</div>
              <div className="item-actions">
                <button
                  className="icon-button item-btn"
                  title="Edit"
                  onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'runbook', item: r }) }}
                >✏︎</button>
                <button
                  className="icon-button item-btn danger"
                  title="Delete"
                  onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'runbook', id: r.id }) }}
                >🗑</button>
              </div>
            </div>
          ))
        )}
      </Section>

      {/* ---- Connections ---- */}
      <Section
        title="Connections"
        count={lib.connections.length}
        collapsed={collapsed['connections']}
        onToggle={() => toggle('connections')}
        onAdd={() => setEditing({ kind: 'connection' })}
      >
        {lib.connections.length === 0 ? (
          <div className="section-empty">No connections — add one to save a server.</div>
        ) : (
          lib.connections.map((c) => (
            <div key={c.id} className="library-item" onClick={() => actions.openConnectionTab(c)}>
              <div className="item-name">{c.name}</div>
              <div className="item-meta code">{c.host}</div>
              <div className="item-actions">
                <button
                  className="icon-button item-btn"
                  title="Edit"
                  onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'connection', item: c }) }}
                >✏︎</button>
                <button
                  className="icon-button item-btn danger"
                  title="Delete"
                  onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'connection', id: c.id }) }}
                >🗑</button>
              </div>
            </div>
          ))
        )}
      </Section>

      {/* ---- Placeholder form (snippet with placeholders) ---- */}
      {snippetForm && (
        <PlaceholderForm
          command={snippetForm.command}
          itemId={snippetForm.id}
          actions={actions}
          onClose={() => setSnippetForm(null)}
        />
      )}

      {/* ---- Item editors ---- */}
      {editing?.kind === 'snippet' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <SnippetEditor
            initial={editing.item}
            onSave={async (item) => { await lib.saveSnippet(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'runbook' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <RunbookEditor
            initial={editing.item}
            onSave={async (item) => { await lib.saveRunbook(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'connection' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <ConnectionEditor
            initial={editing.item}
            onSave={async (item) => { await lib.saveConnection(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}

      {/* ---- Delete confirm ---- */}
      {confirming && (
        <div className="modal-overlay" onClick={() => setConfirming(null)}>
          <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
            <p>Delete this {confirming.kind}?</p>
            <div className="form-actions">
              <button className="btn-ghost" onClick={() => setConfirming(null)}>Cancel</button>
              <button className="btn-danger" onClick={() => deleteItem(confirming)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Section({
  title,
  count,
  collapsed,
  onToggle,
  onAdd,
  children
}: {
  title: string
  count: number
  collapsed: boolean | undefined
  onToggle(): void
  onAdd(): void
  children: React.ReactNode
}): ReactElement {
  return (
    <div className="library-section">
      <div className="section-header">
        <button className="section-toggle" onClick={onToggle}>
          <span className="section-arrow">{collapsed ? '▶' : '▼'}</span>
          <span className="section-title">{title}</span>
          <span className="section-count">{count}</span>
        </button>
        <button className="icon-button" title={`New ${title.slice(0, -1).toLowerCase()}`} onClick={onAdd}>+</button>
      </div>
      {!collapsed && <div className="section-body">{children}</div>}
    </div>
  )
}
