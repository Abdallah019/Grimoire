import { useState, useEffect } from 'react'
import type { ReactElement } from 'react'
import type { Connection, Runbook, Snippet } from '../../../../shared/types'
import { extractPlaceholderKeys } from '../../../../shared/types'
import type { LibrarySidebarProps } from '../../contracts'
import { useLibrary } from '../../hooks/useLibrary'
import { matches } from '../../lib/search'
import { loadExtraFolders, saveExtraFolders } from '../../lib/persist'
import type { ExtraFolders } from '../../lib/persist'
import { useT } from '../../lib/i18n'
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
  | { kind: 'runbook'; item?: Partial<Runbook> }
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
  const { t } = useT()
  // Activate a clickable row from the keyboard (gap 44).
  const rowKey = (run: () => void) => (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      run()
    }
  }
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [foldersCollapsed, setFoldersCollapsed] = useState<Record<string, boolean>>(loadFolderCollapsed)
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [snippetForm, setSnippetForm] = useState<Snippet | null>(null)
  const [connForm, setConnForm] = useState<Connection | null>(null)
  const [confirming, setConfirming] = useState<DeleteTarget | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [conflictMsg, setConflictMsg] = useState<string | null>(null)
  const [skippedOpen, setSkippedOpen] = useState(false)
  const [filter, setFilter] = useState('')
  // User-created folders (may be empty) per section, plus the "new folder" prompt.
  const [extraFolders, setExtraFolders] = useState<ExtraFolders>(loadExtraFolders)
  const [newFolderFor, setNewFolderFor] = useState<keyof ExtraFolders | null>(null)
  const [newFolderName, setNewFolderName] = useState('')

  // Sidebar search (gap 14): filter every section by name/command/host/folder.
  // Arabic-aware matching (gap 41) via the shared normalizer.
  const q = filter.trim()
  const matchSnippet = (s: Snippet): boolean =>
    !q || [s.name, s.command, s.description, s.folder].some((v) => matches(q, v))
  const matchRunbook = (r: Runbook): boolean =>
    !q || [r.name, r.description, r.folder].some((v) => matches(q, v))
  const matchConnection = (c: Connection): boolean =>
    !q || [c.name, c.host, c.folder].some((v) => matches(q, v))
  const fSnippets = lib.snippets.filter(matchSnippet)
  const fRunbooks = lib.runbooks.filter(matchRunbook)
  const fConnections = lib.connections.filter(matchConnection)

  // Sync foldersCollapsed to localStorage whenever it changes
  useEffect(() => {
    saveFolderCollapsed(foldersCollapsed)
  }, [foldersCollapsed])

  // Persist user-created folders whenever they change.
  useEffect(() => {
    saveExtraFolders(extraFolders)
  }, [extraFolders])

  const addFolder = (kind: keyof ExtraFolders, name: string): void => {
    const folder = name.trim()
    if (!folder) return
    setExtraFolders((prev) =>
      prev[kind].some((f) => f.localeCompare(folder, undefined, { sensitivity: 'base' }) === 0)
        ? prev
        : { ...prev, [kind]: [...prev[kind], folder] }
    )
  }

  const removeFolder = (kind: keyof ExtraFolders, name: string): void =>
    setExtraFolders((prev) => ({ ...prev, [kind]: prev[kind].filter((f) => f !== name) }))

  const submitNewFolder = (): void => {
    if (newFolderFor) addFolder(newFolderFor, newFolderName)
    setNewFolderFor(null)
    setNewFolderName('')
  }

  const toggle = (section: string): void =>
    setCollapsed((prev) => ({ ...prev, [section]: !prev[section] }))

  const toggleFolder = (sectionKind: string, folderName: string): void => {
    const key = `${sectionKind}/${folderName}`
    setFoldersCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const isFolderCollapsed = (sectionKind: string, folderName: string): boolean => {
    // While filtering, everything is expanded so matches are visible.
    if (q) return false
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
    // A host with {{placeholders}} must be filled before connecting (gap 15).
    if (extractPlaceholderKeys(connection.host).length > 0) {
      setConnForm(connection)
      return
    }
    void window.api.usage.record(connection.id)
    actions.openConnectionTab(connection)
  }

  // Build an scp command from a picked local file and type it for review (gap 25).
  const sendFile = async (connection: Connection): Promise<void> => {
    const path = await window.api.dialog.pickFile()
    if (!path) return
    const quoted = /\s/.test(path) ? `"${path}"` : path
    actions.typeIntoActiveTerminal(`scp ${quoted} ${connection.host}:~/`)
  }

  const importSshConfig = async (): Promise<void> => {
    const n = await window.api.library.importSshConfig()
    if (n > 0) await lib.reload()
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

  // Save with conflict guard
  const saveWithConflictCheck = async (
    kind: 'snippet' | 'runbook' | 'connection',
    item: Snippet | Runbook | Connection
  ): Promise<boolean> => {
    let result: Snippet | Runbook | Connection | { conflict: true; kind: string; id: string }
    if (kind === 'snippet') result = await lib.saveSnippet(item as Snippet)
    else if (kind === 'runbook') result = await lib.saveRunbook(item as Runbook)
    else result = await lib.saveConnection(item as Connection)

    if ('conflict' in result) {
      setConflictMsg(
        `"${(item as { name: string }).name}" was changed on disk. Reload to see the latest version, or save again to overwrite.`
      )
      return false
    }
    return true
  }

  // Folder suggestions for each kind: folders in use plus user-created (empty)
  // ones, sorted, unique, non-empty.
  const folderSuggestions = (
    kind: keyof ExtraFolders,
    used: Array<string | undefined>
  ): string[] =>
    Array.from(new Set([...used, ...extraFolders[kind]].filter((f): f is string => !!f))).sort(
      (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })
    )

  const snippetFolderSuggestions = folderSuggestions('snippets', lib.snippets.map((s) => s.folder))
  const runbookFolderSuggestions = folderSuggestions('runbooks', lib.runbooks.map((r) => r.folder))
  const connectionFolderSuggestions = folderSuggestions(
    'connections',
    lib.connections.map((c) => c.folder)
  )

  const skippedCount = lib.skippedFiles.length

  return (
    <div className="library-sidebar">
      <div className="library-scroll">
        <input
          className="sidebar-search"
          placeholder={t('sidebar.filter', 'Filter library…')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          spellCheck={false}
        />
      {lib.error && (
        <div className="library-error">
          <span>Library failed to load</span>
          <button className="btn-ghost btn-sm" onClick={() => void lib.reload()}>
            Retry
          </button>
        </div>
      )}

      {/* Skipped-file warning (gap 34) */}
      {skippedCount > 0 && (
        <div className="library-warning">
          <span>{skippedCount} library file{skippedCount !== 1 ? 's' : ''} couldn't be read</span>
          <button className="btn-ghost btn-sm" onClick={() => setSkippedOpen(true)}>
            View
          </button>
        </div>
      )}

      {/* Conflict notice (gap 32) */}
      {conflictMsg && (
        <div className="library-warning">
          <span>{conflictMsg}</span>
          <button
            className="btn-ghost btn-sm"
            onClick={() => { setConflictMsg(null); void lib.reload() }}
          >
            Reload
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setConflictMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* ---- Snippets ---- */}
      <Section
        title={t('sidebar.snippets', 'Snippets')}
        count={fSnippets.length}
        collapsed={q ? false : collapsed['snippets']}
        onToggle={() => toggle('snippets')}
        onAdd={() => setEditing({ kind: 'snippet' })}
        onNewFolder={() => { setNewFolderName(''); setNewFolderFor('snippets') }}
      >
        {fSnippets.length === 0 && (q || extraFolders.snippets.length === 0) ? (
          <div className="section-empty">{q ? 'No matching snippets.' : t('sidebar.emptySnippets', 'No snippets yet — add one to save a command.')}</div>
        ) : (
          <GroupedItems
            sectionKind="snippets"
            items={fSnippets}
            extraFolderNames={q ? [] : extraFolders.snippets}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            onExportFolder={(folder) => void window.api.library.exportFolder('snippets', folder)}
            onDeleteFolder={(folder) => removeFolder('snippets', folder)}
            renderItem={(s) => (
              <div key={s.id} className="library-item" role="button" tabIndex={0} onClick={() => pickSnippet(s)} onKeyDown={rowKey(() => pickSnippet(s))}>
                <div className="item-name" dir="auto">{s.locked && '🔒 '}{s.dangerous && '⚠ '}{s.name}</div>
                <div className="item-meta code" dir="auto">{s.command}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Edit"
                    onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'snippet', item: s }) }}
                  >✏︎</button>
                  {!s.locked && (
                  <button
                    className="icon-button item-btn danger"
                    title="Delete"
                    onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'snippet', id: s.id }) }}
                  >🗑</button>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </Section>

      {/* ---- Runbooks ---- */}
      <Section
        title={t('sidebar.runbooks', 'Runbooks')}
        count={fRunbooks.length}
        collapsed={q ? false : collapsed['runbooks']}
        onToggle={() => toggle('runbooks')}
        onAdd={() => setEditing({ kind: 'runbook' })}
        onNewFolder={() => { setNewFolderName(''); setNewFolderFor('runbooks') }}
      >
        {fRunbooks.length === 0 && (q || extraFolders.runbooks.length === 0) ? (
          <div className="section-empty">{q ? 'No matching runbooks.' : t('sidebar.emptyRunbooks', 'No runbooks yet — add one to guide a procedure.')}</div>
        ) : (
          <GroupedItems
            sectionKind="runbooks"
            items={fRunbooks}
            extraFolderNames={q ? [] : extraFolders.runbooks}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            onExportFolder={(folder) => void window.api.library.exportFolder('runbooks', folder)}
            onDeleteFolder={(folder) => removeFolder('runbooks', folder)}
            renderItem={(r) => (
              <div key={r.id} className="library-item" role="button" tabIndex={0} onClick={() => pickRunbook(r)} onKeyDown={rowKey(() => pickRunbook(r))}>
                <div className="item-name" dir="auto">{r.locked && '🔒 '}{r.name}</div>
                <div className="item-meta">{r.steps.length} step{r.steps.length !== 1 ? 's' : ''}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Edit"
                    onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'runbook', item: r }) }}
                  >✏︎</button>
                  {!r.locked && (
                  <button
                    className="icon-button item-btn danger"
                    title="Delete"
                    onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'runbook', id: r.id }) }}
                  >🗑</button>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </Section>

      {/* ---- Connections ---- */}
      <Section
        title={t('sidebar.connections', 'Connections')}
        count={fConnections.length}
        collapsed={q ? false : collapsed['connections']}
        onToggle={() => toggle('connections')}
        onAdd={() => setEditing({ kind: 'connection' })}
        onNewFolder={() => { setNewFolderName(''); setNewFolderFor('connections') }}
        extraActions={
          <button
            className="icon-button"
            title="Import hosts from ~/.ssh/config"
            onClick={() => void importSshConfig()}
          >⤓</button>
        }
      >
        {fConnections.length === 0 && (q || extraFolders.connections.length === 0) ? (
          <div className="section-empty">{q ? 'No matching connections.' : t('sidebar.emptyConnections', 'No connections — add one to save a server.')}</div>
        ) : (
          <GroupedItems
            sectionKind="connections"
            items={fConnections}
            extraFolderNames={q ? [] : extraFolders.connections}
            isFolderCollapsed={isFolderCollapsed}
            onToggleFolder={toggleFolder}
            onExportFolder={(folder) => void window.api.library.exportFolder('connections', folder)}
            onDeleteFolder={(folder) => removeFolder('connections', folder)}
            renderItem={(c) => (
              <div key={c.id} className="library-item" role="button" tabIndex={0} onClick={() => pickConnection(c)} onKeyDown={rowKey(() => pickConnection(c))}>
                <div className="item-name">
                  {c.color && <span className="tab-color-dot" style={{ background: c.color, marginRight: 6 }} />}
                  {c.locked && '🔒 '}{c.name}
                </div>
                <div className="item-meta code">{c.host}</div>
                <div className="item-actions">
                  <button
                    className="icon-button item-btn"
                    title="Send a file to this host (builds an scp command)"
                    onClick={(e) => { e.stopPropagation(); void sendFile(c) }}
                  >📤</button>
                  <button
                    className="icon-button item-btn"
                    title="Edit"
                    onClick={(e) => { e.stopPropagation(); setEditing({ kind: 'connection', item: c }) }}
                  >✏︎</button>
                  {!c.locked && (
                  <button
                    className="icon-button item-btn danger"
                    title="Delete"
                    onClick={(e) => { e.stopPropagation(); setConfirming({ kind: 'connection', id: c.id }) }}
                  >🗑</button>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </Section>

      </div>

      <div className="sidebar-footer">
        <button
          className="history-button"
          title="Save a command from your shell history as a snippet"
          onClick={() => setHistoryOpen(true)}
        >
          <span className="history-button-icon">🕘</span>
          {t('sidebar.history', 'History')}
        </button>
      </div>

      {/* ---- Placeholder form (snippet with placeholders) ---- */}
      {snippetForm && (
        <PlaceholderForm
          command={snippetForm.command}
          itemId={snippetForm.id}
          actions={actions}
          placeholders={snippetForm.placeholders}
          itemName={snippetForm.name}
          dangerous={snippetForm.dangerous}
          onClose={() => setSnippetForm(null)}
        />
      )}

      {/* ---- Connection host with placeholders ---- */}
      {connForm && (
        <PlaceholderForm
          command={connForm.host}
          itemId={connForm.id}
          actions={actions}
          submitLabel="Connect"
          onComplete={(filledHost) => {
            void window.api.usage.record(connForm.id)
            actions.openConnectionTab({ ...connForm, host: filledHost })
          }}
          onClose={() => setConnForm(null)}
        />
      )}

      {/* ---- Item editors ---- */}
      {editing?.kind === 'snippet' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <SnippetEditor
            initial={editing.item}
            folderSuggestions={snippetFolderSuggestions}
            onSave={async (item) => {
              const ok = await saveWithConflictCheck('snippet', item)
              if (ok) setEditing(null)
            }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'runbook' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <RunbookEditor
            initial={editing.item}
            folderSuggestions={runbookFolderSuggestions}
            connectionOptions={lib.connections.map((c) => ({ id: c.id, name: c.name }))}
            onSave={async (item) => {
              const ok = await saveWithConflictCheck('runbook', item)
              if (ok) setEditing(null)
            }}
            onCancel={() => setEditing(null)}
          />
        </ItemEditorModal>
      )}
      {editing?.kind === 'connection' && (
        <ItemEditorModal onCancel={() => setEditing(null)}>
          <ConnectionEditor
            initial={editing.item}
            folderSuggestions={connectionFolderSuggestions}
            onSave={async (item) => {
              const ok = await saveWithConflictCheck('connection', item)
              if (ok) setEditing(null)
            }}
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
          onPickMany={(commands) => {
            setHistoryOpen(false)
            setEditing({
              kind: 'runbook',
              item: {
                steps: commands.map((c) => ({ id: crypto.randomUUID(), title: c, command: c }))
              }
            })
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

      {/* ---- New folder prompt ---- */}
      {newFolderFor && (
        <div className="modal-overlay" onClick={() => setNewFolderFor(null)}>
          <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">New {newFolderFor.slice(0, -1)} folder</span>
              <button className="icon-button" aria-label="Close" onClick={() => setNewFolderFor(null)}>×</button>
            </div>
            <input
              autoFocus
              className="field-input"
              placeholder="Folder name"
              value={newFolderName}
              spellCheck={false}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); submitNewFolder() }
                else if (e.key === 'Escape') setNewFolderFor(null)
              }}
            />
            <p className="settings-hint">
              The folder shows in this section right away; move items into it by setting
              their folder to this name.
            </p>
            <div className="form-actions">
              <button className="btn-ghost" onClick={() => setNewFolderFor(null)}>Cancel</button>
              <button className="btn-primary" disabled={!newFolderName.trim()} onClick={submitNewFolder}>
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Skipped files detail modal (gap 34) ---- */}
      {skippedOpen && (
        <div className="modal-overlay" onClick={() => setSkippedOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Unreadable library files</span>
              <button className="icon-button" onClick={() => setSkippedOpen(false)}>×</button>
            </div>
            <p className="settings-hint">
              These files exist in the library folder but couldn't be read.
              Fix the JSON or remove the file to clear this warning.
            </p>
            <ul style={{ margin: '8px 0', paddingLeft: 20, fontSize: 12 }}>
              {lib.skippedFiles.map((f) => (
                <li key={`${f.kind}/${f.filename}`} style={{ marginBottom: 4 }}>
                  <span className="code">{f.kind}/{f.filename}</span>
                  {' — '}{f.reason.replace(/-/g, ' ')}
                </li>
              ))}
            </ul>
            <div className="form-actions">
              <button className="btn-primary" onClick={() => setSkippedOpen(false)}>Close</button>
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
  /** User-created folders to show even when they hold no items yet. */
  extraFolderNames: string[]
  isFolderCollapsed(sectionKind: string, folderName: string): boolean
  onToggleFolder(sectionKind: string, folderName: string): void
  onExportFolder(folder: string): void
  /** Remove an empty user-created folder. */
  onDeleteFolder(folder: string): void
  renderItem(item: T): ReactElement
}

function GroupedItems<T extends HasFolder>({
  sectionKind,
  items,
  extraFolderNames,
  isFolderCollapsed,
  onToggleFolder,
  onExportFolder,
  onDeleteFolder,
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

  // Folders to show: those holding items, plus user-created ones still empty.
  const folderNames = new Set<string>(folderMap.keys())
  for (const name of extraFolderNames) folderNames.add(name)

  // Sort folders alphabetically, case-insensitive
  const sortedFolders = Array.from(folderNames).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  )

  // Sort items within each folder and loose items by name
  const sortByName = (a: HasFolder, b: HasFolder): number =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })

  return (
    <>
      {sortedFolders.map((folderName) => {
        const folderItems = (folderMap.get(folderName) ?? []).slice().sort(sortByName)
        const isEmpty = folderItems.length === 0
        const isCollapsed = isFolderCollapsed(sectionKind, folderName)
        return (
          <div key={folderName} className="folder-group">
            {/* Folder row + export sit on one line; export is next to the count (gap 43). */}
            <div className="folder-header">
              <button
                className="folder-row"
                onClick={() => onToggleFolder(sectionKind, folderName)}
              >
                <span className="section-arrow">{isCollapsed ? '▶' : '▼'}</span>
                <span className="folder-icon">{isCollapsed ? '📁' : '📂'}</span>
                <span className="folder-name">{folderName}</span>
                <span className="section-count">{folderItems.length}</span>
              </button>
              {isEmpty ? (
                // An empty folder has nothing to export — offer removal instead.
                <button
                  className="icon-button item-btn danger folder-export-btn"
                  title={`Delete empty folder "${folderName}"`}
                  onClick={(e) => { e.stopPropagation(); onDeleteFolder(folderName) }}
                >🗑</button>
              ) : (
                <button
                  className="icon-button item-btn folder-export-btn"
                  title={`Export folder "${folderName}"`}
                  onClick={(e) => { e.stopPropagation(); onExportFolder(folderName) }}
                >⤒</button>
              )}
            </div>
            {!isCollapsed && (
              <div className="folder-items">
                {isEmpty ? (
                  <div className="section-empty">Empty — set an item's folder to “{folderName}”.</div>
                ) : (
                  folderItems.map((item) => renderItem(item))
                )}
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
  onNewFolder,
  extraActions,
  children
}: {
  title: string
  count: number
  collapsed: boolean | undefined
  onToggle(): void
  onAdd(): void
  onNewFolder?(): void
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
        {onNewFolder && (
          <button className="icon-button" title="New folder" onClick={onNewFolder}>🗂</button>
        )}
        <button className="icon-button" title={`New ${title.slice(0, -1).toLowerCase()}`} onClick={onAdd}>+</button>
      </div>
      {!collapsed && <div className="section-body">{children}</div>}
    </div>
  )
}
