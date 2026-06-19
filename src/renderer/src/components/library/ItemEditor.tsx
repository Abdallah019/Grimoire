import { useState } from 'react'
import type { ChangeEvent, FormEvent, ReactElement } from 'react'
import type { Connection, Placeholder, Runbook, RunbookStep, Snippet } from '../../../../shared/types'
import { CONNECTION_COLORS, extractPlaceholderKeys } from '../../../../shared/types'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import '../../library.css'

/** Per-key annotation state while editing (options held as a raw CSV string). */
type PhMeta = Record<string, { label?: string; default?: string; optionsRaw?: string; secret?: boolean }>

function seedMeta(placeholders: Placeholder[] | undefined): PhMeta {
  const out: PhMeta = {}
  for (const p of placeholders ?? []) {
    out[p.key] = { label: p.label, default: p.default, optionsRaw: p.options?.join(', '), secret: p.secret }
  }
  return out
}

function buildPlaceholders(keys: string[], meta: PhMeta): Placeholder[] {
  return keys.map((key) => {
    const m = meta[key] ?? {}
    const options = (m.optionsRaw ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    return {
      key,
      label: m.label?.trim() || undefined,
      default: m.default?.trim() || undefined,
      options: options.length ? options : undefined,
      secret: m.secret || undefined
    }
  })
}

/** Optional label / default / choices for each detected {{placeholder}} (gap 18). */
function PlaceholderMetaEditor({
  keys,
  meta,
  setMeta
}: {
  keys: string[]
  meta: PhMeta
  setMeta: (m: PhMeta) => void
}): ReactElement | null {
  if (keys.length === 0) return null
  const patch = (key: string, p: Partial<PhMeta[string]>): void =>
    setMeta({ ...meta, [key]: { ...meta[key], ...p } })
  return (
    <div className="ph-meta-editor">
      <span className="field-label">Placeholder options</span>
      {keys.map((k) => {
        const m = meta[k] ?? {}
        return (
          <div key={k} className="ph-meta-row">
            <span className="chip">&#123;&#123;{k}&#125;&#125;</span>
            <input
              className="field-input"
              placeholder="label"
              value={m.label ?? ''}
              onChange={(e) => patch(k, { label: e.target.value })}
            />
            <input
              className="field-input"
              placeholder="default"
              value={m.default ?? ''}
              onChange={(e) => patch(k, { default: e.target.value })}
            />
            <input
              className="field-input"
              placeholder="choices (comma-sep)"
              value={m.optionsRaw ?? ''}
              onChange={(e) => patch(k, { optionsRaw: e.target.value })}
            />
            <label className="ph-secret" title="Mask input and store in the OS keychain">
              <input
                type="checkbox"
                checked={!!m.secret}
                onChange={(e) => patch(k, { secret: e.target.checked })}
              />
              secret
            </label>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Shared submit wrapper: main now rejects invalid items, and a failed save
 * must show in the form instead of leaving the modal silently stuck open.
 */
async function trySave(
  save: () => Promise<void>,
  setSaving: (v: boolean) => void,
  setError: (msg: string | null) => void
): Promise<void> {
  setSaving(true)
  setError(null)
  try {
    await save()
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err))
  } finally {
    setSaving(false)
  }
}

// ---- Snippet editor ----

interface SnippetEditorProps {
  /** Partial supports "new from history": a draft command without an id. */
  initial?: Partial<Snippet>
  folderSuggestions: string[]
  onSave(item: Snippet): Promise<void>
  onCancel(): void
}

export function SnippetEditor({ initial, folderSuggestions, onSave, onCancel }: SnippetEditorProps): ReactElement {
  const [name, setName] = useState(initial?.name ?? '')
  const [folder, setFolder] = useState(initial?.folder ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [command, setCommand] = useState(initial?.command ?? '')
  const [meta, setMeta] = useState<PhMeta>(() => seedMeta(initial?.placeholders))
  const [dangerous, setDangerous] = useState(!!initial?.dangerous)
  const [locked, setLocked] = useState(!!initial?.locked)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const detectedKeys = extractPlaceholderKeys(command)

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!name.trim()) {
      setError('Name is required')
      return
    }
    await trySave(
      () =>
        onSave({
          id: initial?.id ?? '',
          name: name.trim(),
          folder: folder.trim() || undefined,
          description: description.trim() || undefined,
          command,
          placeholders: buildPlaceholders(detectedKeys, meta),
          dangerous: dangerous || undefined,
          locked: locked || undefined
        }),
      setSaving,
      setError
    )
  }

  return (
    <form onSubmit={submit} className="editor-form">
      <h3 className="editor-title">{initial?.id ? 'Edit snippet' : 'New snippet'}</h3>
      <label className="field-label">Name <span className="required">*</span></label>
      <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <label className="field-label">Folder</label>
      <input
        className="field-input"
        list="snippet-folders"
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        placeholder="Optional — type or pick an existing folder"
      />
      <datalist id="snippet-folders">
        {folderSuggestions.map((f) => <option key={f} value={f} />)}
      </datalist>
      <label className="field-label">Description</label>
      <input className="field-input" value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="field-label">Command <span className="required">*</span></label>
      <textarea
        className="field-input code-input"
        value={command}
        onChange={(e) => setCommand(e.target.value)}
        rows={3}
        required
        placeholder="npx some-tool --name {{name}} --id {{id}}"
      />
      <PlaceholderMetaEditor keys={detectedKeys} meta={meta} setMeta={setMeta} />
      <label className="checkbox-row">
        <input type="checkbox" checked={dangerous} onChange={(e) => setDangerous(e.target.checked)} />
        <span>Dangerous — confirm before typing</span>
      </label>
      <label className="checkbox-row">
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
        <span>Locked — protect from accidental deletion</span>
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

// ---- Runbook editor ----

interface RunbookEditorProps {
  /** Partial supports "new from history": a draft with steps but no id. */
  initial?: Partial<Runbook>
  folderSuggestions: string[]
  /** Connections offered as the runbook's target host (gap 11). */
  connectionOptions: Array<{ id: string; name: string }>
  onSave(item: Runbook): Promise<void>
  onCancel(): void
}

function uid(): string { return crypto.randomUUID() }

function emptyStep(): RunbookStep {
  return { id: uid(), title: '' }
}

export function RunbookEditor({ initial, folderSuggestions, connectionOptions, onSave, onCancel }: RunbookEditorProps): ReactElement {
  const [name, setName] = useState(initial?.name ?? '')
  const [folder, setFolder] = useState(initial?.folder ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [connectionId, setConnectionId] = useState(initial?.connectionId ?? '')
  const [steps, setSteps] = useState<RunbookStep[]>(() =>
    initial?.steps?.length
      ? initial.steps.map((s) => ({ ...s, id: s.id || uid() }))
      : [emptyStep()]
  )
  const [meta, setMeta] = useState<PhMeta>(() => seedMeta(initial?.placeholders))
  const [locked, setLocked] = useState(!!initial?.locked)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const allCommands = steps.map((s) => s.command ?? '').join(' ')
  const detectedKeys = extractPlaceholderKeys(allCommands)

  const updateStep = (id: string, patch: Partial<RunbookStep>): void =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))

  const addStep = (): void => setSteps((prev) => [...prev, emptyStep()])

  const removeStep = (id: string): void =>
    setSteps((prev) => prev.length > 1 ? prev.filter((s) => s.id !== id) : prev)

  const moveStep = (id: string, dir: -1 | 1): void => {
    setSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === id)
      const next = idx + dir
      if (next < 0 || next >= prev.length) return prev
      const arr = [...prev]
      ;[arr[idx], arr[next]] = [arr[next], arr[idx]]
      return arr
    })
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!name.trim()) {
      setError('Name is required')
      return
    }
    await trySave(
      () =>
        onSave({
          id: initial?.id ?? '',
          name: name.trim(),
          folder: folder.trim() || undefined,
          description: description.trim() || undefined,
          connectionId: connectionId || undefined,
          placeholders: buildPlaceholders(detectedKeys, meta),
          steps,
          locked: locked || undefined
        }),
      setSaving,
      setError
    )
  }

  return (
    <form onSubmit={submit} className="editor-form">
      <h3 className="editor-title">{initial?.id ? 'Edit runbook' : 'New runbook'}</h3>
      <label className="field-label">Name <span className="required">*</span></label>
      <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      {connectionOptions.length > 0 && (
        <>
          <label className="field-label">Target connection <span className="field-hint"> — opens this server when the runbook starts</span></label>
          <select
            className="field-input"
            value={connectionId}
            onChange={(e) => setConnectionId(e.target.value)}
          >
            <option value="">None</option>
            {connectionOptions.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </>
      )}
      <label className="field-label">Folder</label>
      <input
        className="field-input"
        list="runbook-folders"
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        placeholder="Optional — type or pick an existing folder"
      />
      <datalist id="runbook-folders">
        {folderSuggestions.map((f) => <option key={f} value={f} />)}
      </datalist>
      <label className="field-label">Description</label>
      <input className="field-input" value={description} onChange={(e) => setDescription(e.target.value)} />

      <div className="steps-header">
        <span className="field-label" style={{ margin: 0 }}>Steps</span>
        <button type="button" className="btn-ghost btn-sm" onClick={addStep}>+ Add step</button>
      </div>
      {steps.map((step, idx) => (
        <div key={step.id} className="step-card">
          <div className="step-row">
            <span className="step-num">{idx + 1}</span>
            <input
              className="field-input flex-1"
              placeholder="Step title"
              value={step.title}
              onChange={(e) => updateStep(step.id, { title: e.target.value })}
              required
            />
            <button type="button" className="icon-button" title="Move up" onClick={() => moveStep(step.id, -1)} disabled={idx === 0}>↑</button>
            <button type="button" className="icon-button" title="Move down" onClick={() => moveStep(step.id, 1)} disabled={idx === steps.length - 1}>↓</button>
            <button type="button" className="icon-button" title="Remove" onClick={() => removeStep(step.id)} disabled={steps.length === 1}>×</button>
          </div>
          <input
            className="field-input code-input"
            placeholder="Command (optional — leave blank for note-only step)"
            value={step.command ?? ''}
            onChange={(e: ChangeEvent<HTMLInputElement>) =>
              updateStep(step.id, { command: e.target.value || undefined })}
          />
          <textarea
            className="field-input"
            placeholder="Notes (optional)"
            value={step.note ?? ''}
            rows={2}
            onChange={(e) => updateStep(step.id, { note: e.target.value || undefined })}
          />
          {step.command && (
            <label className="checkbox-row" style={{ margin: '2px 0' }}>
              <input
                type="checkbox"
                checked={!!step.dangerous}
                onChange={(e) => updateStep(step.id, { dangerous: e.target.checked || undefined })}
              />
              <span>Dangerous — confirm before typing this step</span>
            </label>
          )}
        </div>
      ))}
      <PlaceholderMetaEditor keys={detectedKeys} meta={meta} setMeta={setMeta} />
      <label className="checkbox-row">
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
        <span>Locked — protect from accidental deletion</span>
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

// ---- Connection editor ----

interface ConnectionEditorProps {
  initial?: Connection
  folderSuggestions: string[]
  onSave(item: Connection): Promise<void>
  onCancel(): void
}

export function ConnectionEditor({ initial, folderSuggestions, onSave, onCancel }: ConnectionEditorProps): ReactElement {
  const [name, setName] = useState(initial?.name ?? '')
  const [folder, setFolder] = useState(initial?.folder ?? '')
  const [host, setHost] = useState(initial?.host ?? '')
  const [color, setColor] = useState(initial?.color ?? '')
  const [sshOptions, setSshOptions] = useState(initial?.sshOptions ?? '')
  const [locked, setLocked] = useState(!!initial?.locked)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!name.trim() || !host.trim()) {
      setError(!name.trim() ? 'Name is required' : 'Host is required')
      return
    }
    // ssh would parse a leading-dash host as an option; main rejects it too.
    if (host.trim().startsWith('-')) {
      setError('Host cannot start with "-"')
      return
    }
    await trySave(
      () =>
        onSave({
          id: initial?.id ?? '',
          name: name.trim(),
          folder: folder.trim() || undefined,
          host: host.trim(),
          color: color || undefined,
          sshOptions: sshOptions.trim() || undefined,
          locked: locked || undefined
        }),
      setSaving,
      setError
    )
  }

  return (
    <form onSubmit={submit} className="editor-form">
      <h3 className="editor-title">{initial ? 'Edit connection' : 'New connection'}</h3>
      <label className="field-label">Name <span className="required">*</span></label>
      <input className="field-input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <label className="field-label">Folder</label>
      <input
        className="field-input"
        list="connection-folders"
        value={folder}
        onChange={(e) => setFolder(e.target.value)}
        placeholder="Optional — type or pick an existing folder"
      />
      <datalist id="connection-folders">
        {folderSuggestions.map((f) => <option key={f} value={f} />)}
      </datalist>
      <label className="field-label">
        Host <span className="required">*</span>
        <span className="field-hint"> — anything valid after <code>ssh </code>, e.g. user@10.0.0.5, a ~/.ssh/config alias, or with <code>&#123;&#123;placeholders&#125;&#125;</code></span>
      </label>
      <input className="field-input code-input" value={host} onChange={(e) => setHost(e.target.value)} required placeholder="user@10.0.0.5" />
      <label className="field-label">
        SSH options
        <span className="field-hint"> — extra ssh args, e.g. <code>-p 2222 -L 8080:localhost:80 -J bastion</code></span>
      </label>
      <input
        className="field-input code-input"
        value={sshOptions}
        onChange={(e) => setSshOptions(e.target.value)}
        placeholder="-p 2222 -L 8080:localhost:80"
      />
      <label className="field-label">Color <span className="field-hint"> — tints this server's tab (e.g. red for production)</span></label>
      <div className="color-swatches">
        {CONNECTION_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`color-swatch${color === c.value ? ' selected' : ''}${c.value ? '' : ' none'}`}
            style={c.value ? { background: c.value } : undefined}
            title={c.id}
            onClick={() => setColor(c.value)}
          >
            {c.value ? '' : '∅'}
          </button>
        ))}
      </div>
      <label className="checkbox-row" style={{ marginTop: 8 }}>
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
        <span>Locked — protect from accidental deletion</span>
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

// ---- Generic modal wrapper for any editor ----

interface ItemEditorModalProps {
  children: React.ReactNode
  onCancel(): void
}

export function ItemEditorModal({ children, onCancel }: ItemEditorModalProps): ReactElement {
  // Escape cancels the editor — matches the other dialogs.
  useEscapeKey(onCancel)
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}
