import { useState, useEffect } from 'react'
import type { ReactElement } from 'react'
import type { Connection, Runbook, Snippet } from '../../../../shared/types'
import type { LibrarySidebarProps } from '../../contracts'
import { useLibrary } from '../../hooks/useLibrary'
import HistoryPicker from './HistoryPicker'
import PlaceholderForm, { runSnippet } from './PlaceholderForm'
import {
  ConnectionEditor,
  ItemEditorModal,
  RunbookEditor,
  SnippetEditor
} from './ItemEditor'
import '../../library.css'

type EditTarget =
  | { kind: 'snippet'; item?: Partial<Snippet> }
  | { kind: 'runbook'; item?: Runbook }
  | { kind: 'connection'; item?: Connection }

type DeleteTarget =
  | { kind: 'snippet'; id: string }
  | { kind: 'runbook'; id: string }
  | { kind: 'connection'; id: string }

const FOLDERS_STORAGE_KEY = 'sidebar-folders-collapsed'

function loadFolderCollapsed(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as Record<string, boolean>
  } catch {
    // ignore
  }
  return {}
}

function saveFolderCollapsed(state: Record<string, boolean>): void {
  try {
    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore
  }
}

export default function LibrarySidebar({ actions, onStartRunbook }: LibrarySidebarProps): ReactElement {
  const lib = useLibrary()
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [foldersCollapsed, setFoldersCollapsed] = useState<Record<string, boolean>>(loadFolderCollapsed)
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [snippetForm, setSnippetForm] = useState<Snippet | null>(null)
  const [confirming, setConfirming] = useState<DeleteTarget | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

  // Sync foldersCollapsed to localStorage whenever it changes
  useEffect(() => {
    saveFolderCollapsed(foldersCollapsed)
  }, [foldersCollapsed])

  const toggle = (section: string): void =>
    setCollapsed((prev) => ({ ...prev, [section]: !prev[section] }))

  const toggleFolder = (sectionKind: string, folderName: string): void => {
    const key = `${sectionKind}/${folderName}`
    setFoldersCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const isFolderCollapsed = (sectionKind: string, folderName: string): boolean => {
    const key = `${sectionKind}/${folderName}`
    // Default: expanded (false)
    return foldersCollapsed[key] ?? false
  }

  // Snippets/runbooks record usage at execution time (form submit / runbook
  // start) so canceled forms never count; opening a connection is the use.
  const pickSnippet = (snippet: Snippet): void => {
    const result = runSnippet(snippet, actions)
    if (result === 'needs-form') setSnippetForm(snippet)
  }

  const pickRunbook = (runbook: Runbook): void => {
    onStartRunbook(runbook)
  }

  const pickConnection = (connection: Connection): void => {
    void window.api.usage.record(connection.id)
    actions.openConnectionTab(connection)
  }

  const exportItem = (kind: 'snippets' | 'runbooks' | 'connections', id: string): void => {
    void window.api.library.exportItem(kind, id)
  }

  const importItems = async (kind: 'snippets' | 'runbooks' | 'connections'): Promise<void> => {
    const imported = await window.api.library.importItems(kind)
    if (imported > 0) await lib.reload()
  }

  const deleteItem = async (target: DeleteTarget): Promise<void> => {
    try {
      if (target.kind === 'snippet') await lib.removeSnippet(target.id)
      else if (target.kind === 'runbook') await lib.removeRunbook(target.id)
      else await lib.removeConnection(target.id)
    } catch (err) {
      // A failed delete must not strand the confirm dialog open.
      console.error('delete failed', err)
    } finally {
      setConfirming(null)
    }
  }

  // Derive folder suggestions for each kind (sorted, unique, non-empty)
  const snippetFolderSuggestions = Array.from(
    new Set(lib.snippets.map((s) => s.folder).filter((f): f is string => !!f))
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

  const runbookFolderSuggestions = Array.from(
    new Set(lib.runbooks.map((r) => r.folder).filter((f): f is string => !!f))
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

  const connectionFolderSuggestions = Array.from(
    new Set(lib.connections.map((c) => c.folder).filter((f): f is string => !!f))
  ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

  return (
    <div className="library-sidebar">
      {lib.error && (
        <div className="library-error">
          <span>Library failed to load</span>
          <button className="btn-ghost btn-sm" onClick={() => void lib.reload()}>
            Retry
          </button>
        </div>
      )}
      {/* ---- Snippets ---- */}
      <Section
        title="Snippets"
        count={lib.snippets.length}
        collapsed={collapsed['snippets']}
        onToggle={() => toggle('snippets')}
        onAdd={() => setEditing({ kind: 'snippet' })}
        extraActions={
          <>
            <button
              className="icon-button"
              title="New snippet from shell history"
              onClick={() => setHistoryOpen(true)}
            >🕘</button>
            <button
              className="icon-button"
              title="Import snippets from JSON files"
              onClick={() => void importItems('snippets')}
            >⤓</button>
          </>
        }
      >
        {lib.snippets.length === 0 ? (
          <div className="section-empty">No snippets yet — add one to save a command.</div>
        ) : (
          <GroupedItems
            sectionKind="snippets"
            items={lib.snippets}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            renderItem={(s) => (
              <div key={s.id} className="library-item" onClick={() => pickSnippet(s)}>
                <div className="item-name">{s.name}</div>
                <div className="item-meta code">{s.command}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Export to file"
                    onClick={(e) => { e.stopPropagation(); exportItem('snippets', s.id) }}
                  >⤒</button>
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
            )}
          />
        )}
      </Section>

      {/* ---- Runbooks ---- */}
      <Section
        title="Runbooks"
        count={lib.runbooks.length}
        collapsed={collapsed['runbooks']}
        onToggle={() => toggle('runbooks')}
        onAdd={() => setEditing({ kind: 'runbook' })}
        extraActions={
          <button
            className="icon-button"
            title="Import runbooks from JSON files"
            onClick={() => void importItems('runbooks')}
          >⤓</button>
        }
      >
        {lib.runbooks.length === 0 ? (
          <div className="section-empty">No runbooks yet — add one to guide a procedure.</div>
        ) : (
          <GroupedItems
            sectionKind="runbooks"
            items={lib.runbooks}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            renderItem={(r) => (
              <div key={r.id} className="library-item" onClick={() => pickRunbook(r)}>
                <div className="item-name">{r.name}</div>
                <div className="item-meta">{r.steps.length} step{r.steps.length !== 1 ? 's' : ''}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Export to file"
                    onClick={(e) => { e.stopPropagation(); exportItem('runbooks', r.id) }}
                  >⤒</button>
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
            )}
          />
        )}
      </Section>

      {/* ---- Connections ---- */}
      <Section
        title="Connections"
        count={lib.connections.length}
        collapsed={collapsed['connections']}
        onToggle={() => toggle('connections')}
        onAdd={() => setEditing({ kind: 'connection' })}
        extraActions={
          <button
            className="icon-button"
            title="Import connections from JSON files"
            onClick={() => void importItems('connections')}
          >⤓</button>
        }
      >
        {lib.connections.length === 0 ? (
          <div className="section-empty">No connections — add one to save a server.</div>
        ) : (
          <GroupedItems
            sectionKind="connections"
            items={lib.connections}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            renderItem={(c) => (
              <div key={c.id} className="library-item" onClick={() => pickConnection(c)}>
                <div className="item-name">{c.name}</div>
                <div className="item-meta code">{c.host}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Export to file"
                    onClick={(e) => { e.stopPropagation(); exportItem('connections', c.id) }}
                  >⤒</button>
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
            )}
          />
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
            folderSuggestions={snippetFolderSuggestions}
            onSave={async (item) => { await lib.saveSnippet(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'runbook' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <RunbookEditor
            initial={editing.item}
            folderSuggestions={runbookFolderSuggestions}
            onSave={async (item) => { await lib.saveRunbook(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'connection' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <ConnectionEditor
            initial={editing.item}
            folderSuggestions={connectionFolderSuggestions}
            onSave={async (item) => { await lib.saveConnection(item); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}

      {/* ---- New snippet from shell history ---- */}
      {historyOpen && (
        <HistoryPicker
          onPick={(command) => {
            setHistoryOpen(false)
            setEditing({ kind: 'snippet', item: { command } })
          }}
          onClose={() => setHistoryOpen(false)}
        />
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

// ---- Grouped items renderer ----

interface HasFolder {
  folder?: string
  id: string
  name: string
}

interface GroupedItemsProps<T extends HasFolder> {
  sectionKind: string
  items: T[]
  isFolderCollapsed(sectionKind: string, folderName: string): boolean
  onToggleFolder(sectionKind: string, folderName: string): void
  renderItem(item: T): ReactElement
}

function GroupedItems<T extends HasFolder>({
  sectionKind,
  items,
  isFolderCollapsed,
  onToggleFolder,
  renderItem
}: GroupedItemsProps<T>): ReactElement {
  // Split into foldered and loose
  const folderMap = new Map<string, T[]>()
  const loose: T[] = []

  for (const item of items) {
    if (item.folder) {
      const existing = folderMap.get(item.folder) ?? []
      existing.push(item)
      folderMap.set(item.folder, existing)
    } else {
      loose.push(item)
    }
  }

  // Sort folders alphabetically, case-insensitive
  const sortedFolders = Array.from(folderMap.keys()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  )

  // Sort items within each folder and loose items by name
  const sortByName = (a: HasFolder, b: HasFolder): number =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

  return (
    <>
      {sortedFolders.map((folderName) => {
        const folderItems = (folderMap.get(folderName) ?? []).slice().sort(sortByName)
        const isCollapsed = isFolderCollapsed(sectionKind, folderName)
        return (
          <div key={folderName} className="folder-group">
            <button
              className="folder-row"
              onClick={() => onToggleFolder(sectionKind, folderName)}
            >
              <span className="section-arrow">{isCollapsed ? '▶' : '▼'}</span>
              <span className="folder-icon">{isCollapsed ? '📁' : '📂'}</span>
              <span className="folder-name">{folderName}</span>
              <span className="section-count">{folderItems.length}</span>
            </button>
            {!isCollapsed && (
              <div className="folder-items">
                {folderItems.map((item) => renderItem(item))}
              </div>
            )}
          </div>
        )
      })}
      {loose.slice().sort(sortByName).map((item) => renderItem(item))}
    </>
  )
}

function Section({
  title,
  count,
  collapsed,
  onToggle,
  onAdd,
  extraActions,
  children
}: {
  title: string
  count: number
  collapsed: boolean | undefined
  onToggle(): void
  onAdd(): void
  extraActions?: React.ReactNode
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
        {extraActions}
        <button className="icon-button" title={`New ${title.slice(0, -1).toLowerCase()}`} onClick={onAdd}>+</button>
      </div>
      {!collapsed && <div className="section-body">{children}</div>}
    </div>
  )
}
