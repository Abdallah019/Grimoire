import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { THEMES } from '../../lib/themes'
import { loadSettingsSize, saveSettingsSize } from '../../lib/persist'
import { useLibrary } from '../../hooks/useLibrary'
import { useSettings } from '../../hooks/useSettings'
import { useT } from '../../lib/i18n'
import { shellLabel } from '../../lib/shells'
import {
  COMMANDS,
  bindingFromEvent,
  bindingToString,
  effectiveBinding,
  findConflict,
  formatBinding
} from '../../lib/keybindings'
import type { CommandId } from '../../lib/keybindings'
import type { BackupEntry, TrashEntry } from '../../../../preload/api'
import type { ActivityEntry, LibraryKind, RunLogEntry } from '../../../../shared/types'
import '../../library.css'

export default function SettingsModal({ onClose }: { onClose(): void }): ReactElement {
  const { settings, update } = useSettings()
  const { t } = useT()
  const lib = useLibrary()
  const [fontFamilyDraft, setFontFamilyDraft] = useState(settings.fontFamily)
  const [summonDraft, setSummonDraft] = useState(settings.summonHotkey)
  const [libraryPath, setLibraryPath] = useState('')
  // Installed shells, for the default-shell picker.
  const [shellOptions, setShellOptions] = useState<string[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const [appVersion, setAppVersion] = useState('')
  // File Explorer's "Open in Grimoire" entry (Windows; installed app only).
  const [explorerMenuState, setExplorerMenuState] = useState<'on' | 'off' | 'unsupported'>(
    'unsupported'
  )

  // Trash panel state (gap 31)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashEntries, setTrashEntries] = useState<TrashEntry[]>([])
  const [trashLoading, setTrashLoading] = useState(false)

  // Backup panel state (gap 27)
  const [backupsOpen, setBackupsOpen] = useState(false)
  const [backupEntries, setBackupEntries] = useState<BackupEntry[]>([])
  const [backupsLoading, setBackupsLoading] = useState(false)

  // Export picker state — which folders to bundle (feature: selective export)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportSel, setExportSel] = useState<Set<string>>(new Set())

  // Shortcut capture state: which command is currently listening for a new combo
  const [capturingId, setCapturingId] = useState<CommandId | null>(null)
  const [captureHint, setCaptureHint] = useState<string | null>(null)

  // Run-log panel state (gap 23)
  const [runlogOpen, setRunlogOpen] = useState(false)
  const [runlog, setRunlog] = useState<RunLogEntry[]>([])

  const openRunlog = async (): Promise<void> => {
    setRunlogOpen(true)
    setRunlog(await window.api.runlog.list())
  }

  // Activity-log panel state (gap 37)
  const [activityOpen, setActivityOpen] = useState(false)
  const [activity, setActivity] = useState<ActivityEntry[]>([])

  const openActivity = async (): Promise<void> => {
    setActivityOpen(true)
    setActivity(await window.api.activity.list())
  }

  // The settings window remembers the size the user drags it to (clamped by the
  // CSS min/max so it can't break the layout).
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void window.api.library.getLocation().then(setLibraryPath)
    void window.api.app.getVersion().then(setAppVersion)
    void window.api.shells.list().then(setShellOptions)
    if (window.api.platform === 'win32') void window.api.explorerMenu.get().then(setExplorerMenuState)
  }, [])

  useEffect(() => {
    const el = modalRef.current
    if (!el) return undefined
    const saved = loadSettingsSize()
    if (saved) {
      el.style.width = `${saved.w}px`
      el.style.height = `${saved.h}px`
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    const ro = new ResizeObserver(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => saveSettingsSize({ w: el.offsetWidth, h: el.offsetHeight }), 300)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (timer) clearTimeout(timer)
    }
  }, [])

  // Escape closes the topmost layer: an open sub-panel first (so it doesn't
  // tear down the whole modal underneath it), otherwise Settings itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      // While capturing a shortcut, Escape cancels the capture (handled there).
      if (capturingId) return
      if (exportOpen) setExportOpen(false)
      else if (trashOpen) setTrashOpen(false)
      else if (backupsOpen) setBackupsOpen(false)
      else if (runlogOpen) setRunlogOpen(false)
      else if (activityOpen) setActivityOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exportOpen, trashOpen, backupsOpen, runlogOpen, activityOpen, capturingId, onClose])

  // Shortcut capture: the next usable keydown becomes the binding for capturingId.
  useEffect(() => {
    if (!capturingId) return undefined
    const onKey = (e: KeyboardEvent): void => {
      // Wait for a real key — ignore lone modifier presses.
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') {
        setCapturingId(null)
        setCaptureHint(null)
        return
      }
      const binding = bindingFromEvent(e)
      if (!binding) {
        setCaptureHint(t('shortcuts.needMod', 'Use ⌘/Ctrl with a key (Alt isn’t allowed).'))
        return
      }
      const conflict = findConflict(settings.keybindings, binding, capturingId)
      if (conflict) {
        const name =
          conflict === 'navigation'
            ? t('shortcuts.navName', 'tab navigation')
            : t(COMMANDS.find((c) => c.id === conflict)!.labelKey, COMMANDS.find((c) => c.id === conflict)!.label)
        setCaptureHint(`${t('shortcuts.conflict', 'Already used by')} ${name}`)
        return
      }
      update({ keybindings: { ...settings.keybindings, [capturingId]: bindingToString(binding) } })
      setCapturingId(null)
      setCaptureHint(null)
    }
    // Capture phase so it pre-empts every other window shortcut handler.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturingId, settings.keybindings, t, update])

  const flash = (message: string): void => {
    setStatus(message)
    setTimeout(() => setStatus(null), 2500)
  }

  const exportAll = async (): Promise<void> => {
    const result = await window.api.library.exportAll()
    if (result === 'saved') flash('Saved ✓')
  }

  const importAll = async (): Promise<void> => {
    const imported = await window.api.library.importItems()
    if (imported > 0) {
      await lib.reload()
      flash(`Imported ${imported} ✓`)
    }
  }

  // Import SSH hosts from ~/.ssh/config as connections (moved here from the sidebar).
  const importSshConfig = async (): Promise<void> => {
    const n = await window.api.library.importSshConfig()
    if (n > 0) {
      await lib.reload()
      flash(`Imported ${n} ✓`)
    } else {
      flash('No new hosts found')
    }
  }

  // ---- Selective export (feature: pick folders / select all) ----
  // Each "bucket" is one folder within a section, plus a loose "(No folder)"
  // bucket per section, resolved to the item ids it would export.
  interface Bucket { id: string; kind: LibraryKind; folder: string | null; label: string; ids: string[] }
  const exportBuckets = useMemo<Bucket[]>(() => {
    const out: Bucket[] = []
    const sections: Array<{ kind: LibraryKind; items: Array<{ id: string; folder?: string }> }> = [
      { kind: 'snippets', items: lib.snippets },
      { kind: 'runbooks', items: lib.runbooks },
      { kind: 'connections', items: lib.connections }
    ]
    for (const { kind, items } of sections) {
      const byFolder = new Map<string, string[]>()
      const loose: string[] = []
      for (const it of items) {
        if (it.folder) byFolder.set(it.folder, [...(byFolder.get(it.folder) ?? []), it.id])
        else loose.push(it.id)
      }
      for (const folder of Array.from(byFolder.keys()).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
      )) {
        out.push({ id: `${kind}::${folder}`, kind, folder, label: folder, ids: byFolder.get(folder)! })
      }
      if (loose.length) {
        out.push({ id: `${kind}::`, kind, folder: null, label: t('export.noFolder', '(No folder)'), ids: loose })
      }
    }
    return out
  }, [lib.snippets, lib.runbooks, lib.connections, t])

  const allSelected = exportBuckets.length > 0 && exportBuckets.every((b) => exportSel.has(b.id))
  const toggleBucket = (id: string): void =>
    setExportSel((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAll = (): void =>
    setExportSel(allSelected ? new Set() : new Set(exportBuckets.map((b) => b.id)))
  const openExport = (): void => {
    setExportSel(new Set())
    setExportOpen(true)
  }
  const runExport = async (): Promise<void> => {
    const ids = { snippets: [] as string[], runbooks: [] as string[], connections: [] as string[] }
    for (const b of exportBuckets) if (exportSel.has(b.id)) ids[b.kind].push(...b.ids)
    const result = await window.api.library.exportSelection(ids)
    if (result === 'saved') {
      flash('Saved ✓')
      setExportOpen(false)
    }
  }

  // ---- Shortcut editing ----
  const resetBinding = (id: CommandId): void => {
    const next = { ...settings.keybindings }
    delete next[id]
    update({ keybindings: next })
  }

  // Change location (gap 30)
  const changeLocation = async (): Promise<void> => {
    try {
      const newPath = await window.api.library.pickAndChangeLocation()
      if (newPath) {
        setLibraryPath(newPath)
        await lib.reload()
        flash('Library moved ✓')
      }
    } catch {
      // A copy failed mid-move; main kept the old location.
      flash('Move failed — library unchanged')
    }
  }

  // Trash (gap 31)
  const openTrash = async (): Promise<void> => {
    setTrashLoading(true)
    setTrashOpen(true)
    try {
      const entries = await window.api.library.listTrash()
      setTrashEntries(entries)
    } finally {
      setTrashLoading(false)
    }
  }

  const restoreTrashEntry = async (trashId: string): Promise<void> => {
    await window.api.library.restoreFromTrash(trashId)
    setTrashEntries((prev) => prev.filter((e) => e.trashId !== trashId))
    await lib.reload()
    flash('Restored ✓')
  }

  // Backups (gap 27)
  const openBackups = async (): Promise<void> => {
    setBackupsLoading(true)
    setBackupsOpen(true)
    try {
      const entries = await window.api.library.listBackups()
      setBackupEntries(entries)
    } finally {
      setBackupsLoading(false)
    }
  }

  const restoreBackupEntry = async (backupId: string): Promise<void> => {
    await window.api.library.restoreBackup(backupId)
    await lib.reload()
    flash('Restored ✓')
    setBackupsOpen(false)
  }

  const formatDate = (ts: number): string => {
    const d = new Date(ts)
    return d.toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal settings-modal" ref={modalRef} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">{t('settings.title', 'Settings')}</span>
          <button className="icon-button" aria-label={t('btn.close', 'Close')} onClick={onClose}>×</button>
        </div>

        <label className="field-label" htmlFor="set-language">{t('settings.language', 'Language')}</label>
        <select
          id="set-language"
          className="field-input"
          value={settings.language}
          onChange={(e) => update({ language: e.target.value === 'ar' ? 'ar' : 'en' })}
        >
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>

        <label className="field-label" htmlFor="set-default-shell">
          {t('settings.defaultShell', 'Default shell for new tabs')}
        </label>
        <select
          id="set-default-shell"
          className="field-input"
          value={shellOptions.includes(settings.defaultShell) ? settings.defaultShell : ''}
          onChange={(e) => update({ defaultShell: e.target.value })}
        >
          <option value="">{t('settings.defaultShellSystem', 'System default')}</option>
          {shellOptions.map((s) => (
            <option key={s} value={s}>
              {shellLabel(s, t)}
            </option>
          ))}
        </select>

        <label className="field-label">{t('settings.theme', 'Theme')}</label>
        <div className="theme-grid">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              className={`theme-card${theme.id === settings.themeId ? ' selected' : ''}`}
              style={{ background: theme.chrome['--bg'], borderColor: theme.id === settings.themeId ? theme.chrome['--accent'] : theme.chrome['--border'] }}
              onClick={() => update({ themeId: theme.id })}
            >
              <span className="theme-dots">
                <i style={{ background: theme.xterm.red as string }} />
                <i style={{ background: theme.xterm.green as string }} />
                <i style={{ background: theme.xterm.blue as string }} />
                <i style={{ background: theme.xterm.magenta as string }} />
              </span>
              <span className="theme-name" style={{ color: theme.chrome['--fg'] }}>
                {theme.name}
              </span>
            </button>
          ))}
        </div>

        <label className="field-label" htmlFor="set-fontsize">Font size</label>
        <div className="settings-row">
          <input
            id="set-fontsize"
            type="range"
            min={8}
            max={24}
            value={settings.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })}
          />
          <span className="settings-value">{settings.fontSize}px</span>
        </div>

        <label className="field-label" htmlFor="set-fontfamily">Font family</label>
        <input
          id="set-fontfamily"
          className="field-input code-input"
          value={fontFamilyDraft}
          spellCheck={false}
          onChange={(e) => setFontFamilyDraft(e.target.value)}
          onBlur={() => {
            if (fontFamilyDraft.trim() && fontFamilyDraft !== settings.fontFamily) {
              update({ fontFamily: fontFamilyDraft.trim() })
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
        <p className="settings-hint">
          Changes apply immediately and are saved on this machine.
        </p>

        <label className="field-label" htmlFor="set-scrollback">Scrollback lines</label>
        <div className="settings-row">
          <input
            id="set-scrollback"
            type="range"
            min={1000}
            max={100000}
            step={1000}
            value={settings.scrollback}
            onChange={(e) => update({ scrollback: Number(e.target.value) })}
          />
          <span className="settings-value">{settings.scrollback.toLocaleString()}</span>
        </div>

        <label className="field-label" htmlFor="set-summon">Global summon hotkey</label>
        <input
          id="set-summon"
          className="field-input code-input"
          value={summonDraft}
          spellCheck={false}
          onChange={(e) => setSummonDraft(e.target.value)}
          onBlur={() => {
            if (summonDraft.trim() && summonDraft !== settings.summonHotkey) {
              update({ summonHotkey: summonDraft.trim() })
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
        <p className="settings-hint">
          Electron accelerator, e.g. <code>CommandOrControl+Shift+`</code>. Shows/hides Grimoire
          from anywhere. Takes effect immediately.
        </p>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.copyOnSelect}
            onChange={(e) => update({ copyOnSelect: e.target.checked })}
          />
          <span>Copy text to clipboard on selection</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.rightClickPaste}
            onChange={(e) => update({ rightClickPaste: e.target.checked })}
          />
          <span>Right-click pastes from clipboard</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.restoreTabsOnLaunch}
            onChange={(e) => update({ restoreTabsOnLaunch: e.target.checked })}
          />
          <span>Reopen tabs &amp; connections on launch</span>
        </label>
        {window.api.platform === 'win32' && (
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={explorerMenuState === 'on'}
              disabled={explorerMenuState === 'unsupported'}
              onChange={(e) =>
                void window.api.explorerMenu.set(e.target.checked).then(setExplorerMenuState)
              }
            />
            <span>
              {t('settings.explorerMenu', 'Add “Open in Grimoire” to File Explorer’s right-click menu')}
              {explorerMenuState === 'unsupported' &&
                ` (${t('settings.explorerMenuInstalledOnly', 'installed app only')})`}
            </span>
          </label>
        )}
        <p className="settings-hint">
          Snippets and pastes are typed into the terminal — you press Enter yourself to
          run them. Multi-line pastes always ask first.
        </p>

        <div className="settings-divider" />

        <label className="field-label">{t('settings.shortcuts', 'Keyboard shortcuts')}</label>
        <table className="shortcuts-table shortcuts-editor">
          <tbody>
            {COMMANDS.map((c) => {
              const capturing = capturingId === c.id
              const custom = !!settings.keybindings[c.id]
              return (
                <tr key={c.id}>
                  <td className="shortcut-action">{t(c.labelKey, c.label)}</td>
                  <td className="shortcut-edit-cell">
                    <button
                      type="button"
                      className={`kbd-button${capturing ? ' capturing' : ''}`}
                      title={t('btn.edit', 'Edit')}
                      onClick={() => {
                        setCaptureHint(null)
                        setCapturingId(capturing ? null : c.id)
                      }}
                    >
                      {capturing
                        ? t('shortcuts.press', 'Press keys…')
                        : formatBinding(effectiveBinding(settings.keybindings, c.id))}
                    </button>
                    {custom && !capturing && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => resetBinding(c.id)}
                      >
                        {t('btn.reset', 'Reset')}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {captureHint && <p className="form-error">{captureHint}</p>}
        <p className="settings-hint">
          {t('shortcuts.navNote', 'Tab navigation by number and arrow keys is fixed. Edit the rest here.')}
        </p>

        <div className="settings-divider" />

        <label className="field-label">Library</label>
        <div className="location-row">
          <span className="location-path" title={libraryPath}>{libraryPath}</span>
          <button
            className="btn-ghost btn-sm"
            onClick={() => void window.api.library.revealLocation()}
          >
            {window.api.platform === 'darwin'
              ? t('settings.showInFinder', 'Show in Finder')
              : window.api.platform === 'win32'
                ? t('settings.showInExplorer', 'Show in Explorer')
                : t('settings.showFolder', 'Show folder')}
          </button>
        </div>
        <p className="settings-hint">
          Every snippet, runbook, and connection is one JSON file in this folder —
          share an item by copying its file.
        </p>
        <div className="settings-row" style={{ marginTop: 8 }}>
          <button className="btn-ghost" onClick={() => void exportAll()}>
            ⤒ Export all…
          </button>
          <button className="btn-ghost" onClick={openExport}>
            🗂 {t('settings.exportFolders', 'Export folders…')}
          </button>
          <button className="btn-ghost" onClick={() => void importAll()}>
            ⤓ Import…
          </button>
          <button className="btn-ghost" onClick={() => void importSshConfig()}>
            ⤓ {t('settings.importSsh', 'Import from ~/.ssh/config')}
          </button>
          <button className="btn-ghost" onClick={() => void changeLocation()}>
            📂 Change location…
          </button>
          {status && <span className="export-saved">{status}</span>}
        </div>

        <div className="settings-divider" />

        <label className="field-label">Trash &amp; Backups</label>
        <div className="settings-row" style={{ marginTop: 4 }}>
          <button className="btn-ghost" onClick={() => void openTrash()}>
            🗑 Trash…
          </button>
          <button className="btn-ghost" onClick={() => void openBackups()}>
            🕘 Restore from backup…
          </button>
          <button className="btn-ghost" onClick={() => void openRunlog()}>
            Runbook log…
          </button>
          <button className="btn-ghost" onClick={() => void openActivity()}>
            Activity log…
          </button>
        </div>
        <p className="settings-hint">
          Deleted items are kept in trash for 30 days. Backups snapshot each item before every save, kept for 14 days.
        </p>

        <div className="settings-divider" />

        <label className="field-label">Uninstall</label>
        <div className="settings-row">
          <button className="btn-danger-ghost" onClick={() => void window.api.app.uninstall()}>
            Uninstall Grimoire…
          </button>
        </div>
        <p className="settings-hint">
          Removes the app and everything it stored — library, settings, caches.
          You'll be asked to confirm first.
        </p>

        {appVersion && (
          <p className="settings-hint" style={{ marginTop: 8, opacity: 0.5 }}>
            Grimoire {appVersion}
            {/* Windows only: which console layer the terminals run on. Main only
                sends windowsPty when it had to fall back from the bundled
                conpty.dll to Windows' built-in ConPTY. */}
            {window.api.platform === 'win32' &&
              ` · ${
                window.api.windowsPty
                  ? t('settings.consoleCompat', 'Windows console: compatibility mode')
                  : t('settings.consoleModern', 'Windows console: modern')
              }`}
          </p>
        )}
        {appVersion && window.api.platform === 'win32' && window.api.windowsPty && (
          <p className="form-error">
            {t(
              'settings.consoleCompatHint',
              'Full-screen programs such as Claude Code may draw incorrectly in this mode (text overlapping or cut off). Reinstalling Grimoire from a current installer fixes it.'
            )}
          </p>
        )}

        <div className="form-actions">
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>

      {/* ---- Trash panel (gap 31) ---- */}
      {trashOpen && (
        <div className="modal-overlay" onClick={() => setTrashOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Trash</span>
              <button className="icon-button" onClick={() => setTrashOpen(false)}>×</button>
            </div>
            {trashLoading ? (
              <p className="settings-hint">Loading…</p>
            ) : trashEntries.length === 0 ? (
              <p className="settings-hint">Trash is empty.</p>
            ) : (
              <ul style={{ margin: '8px 0', paddingLeft: 0, listStyle: 'none' }}>
                {trashEntries.map((e) => (
                  <li key={e.trashId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 13 }}>
                    <span style={{ flex: 1 }}>
                      <strong>{e.itemName}</strong>
                      <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 6 }}>
                        {e.kind.slice(0, -1)} · {formatDate(e.deletedAt)}
                      </span>
                    </span>
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => void restoreTrashEntry(e.trashId)}
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="form-actions">
              <button className="btn-primary" onClick={() => setTrashOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Backups panel (gap 27) ---- */}
      {backupsOpen && (
        <div className="modal-overlay" onClick={() => setBackupsOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Restore from backup</span>
              <button className="icon-button" onClick={() => setBackupsOpen(false)}>×</button>
            </div>
            {backupsLoading ? (
              <p className="settings-hint">Loading…</p>
            ) : backupEntries.length === 0 ? (
              <p className="settings-hint">No backups yet. Backups are created automatically on every save.</p>
            ) : (
              <ul style={{ margin: '8px 0', paddingLeft: 0, listStyle: 'none', maxHeight: 300, overflowY: 'auto' }}>
                {backupEntries.map((e) => (
                  <li key={e.backupId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 13 }}>
                    <span style={{ flex: 1 }}>
                      <strong>{e.itemName}</strong>
                      <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 6 }}>
                        {e.kind.slice(0, -1)} · {formatDate(e.timestamp)}
                      </span>
                    </span>
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => void restoreBackupEntry(e.backupId)}
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="form-actions">
              <button className="btn-primary" onClick={() => setBackupsOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {runlogOpen && (
        <div className="modal-overlay" onClick={() => setRunlogOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Runbook run log</span>
              <button className="icon-button" onClick={() => setRunlogOpen(false)}>×</button>
            </div>
            {runlog.length === 0 ? (
              <p className="settings-hint">No runbook runs recorded yet.</p>
            ) : (
              <ul style={{ margin: '8px 0', paddingLeft: 0, listStyle: 'none', maxHeight: 320, overflowY: 'auto' }}>
                {runlog.map((e, i) => {
                  const vals = Object.entries(e.values).filter(([, v]) => v)
                  return (
                    <li key={`${e.startedAt}-${i}`} style={{ marginBottom: 8, fontSize: 13 }}>
                      <strong>{e.name}</strong>
                      <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 6 }}>{formatDate(e.startedAt)}</span>
                      {vals.length > 0 && (
                        <div className="item-meta code">
                          {vals.map(([k, v]) => `${k}=${v}`).join('  ')}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="form-actions">
              {runlog.length > 0 && (
                <button
                  className="btn-ghost"
                  onClick={() => { void window.api.runlog.clear().then(() => setRunlog([])) }}
                >
                  Clear log
                </button>
              )}
              <button className="btn-primary" onClick={() => setRunlogOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {activityOpen && (
        <div className="modal-overlay" onClick={() => setActivityOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">Activity log</span>
              <button className="icon-button" onClick={() => setActivityOpen(false)}>×</button>
            </div>
            <p className="settings-hint">
              Commands typed into terminals via snippets and runbooks. Shows the command
              template — secret values are never recorded.
            </p>
            {activity.length === 0 ? (
              <p className="settings-hint">Nothing logged yet.</p>
            ) : (
              <ul style={{ margin: '8px 0', paddingLeft: 0, listStyle: 'none', maxHeight: 320, overflowY: 'auto' }}>
                {activity.map((e, i) => (
                  <li key={`${e.at}-${i}`} style={{ marginBottom: 8, fontSize: 13 }}>
                    <strong>{e.name}</strong>
                    <span className="palette-kind" style={{ marginLeft: 6 }}>{e.kind}</span>
                    <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 6 }}>{formatDate(e.at)}</span>
                    <div className="item-meta code">{e.command}</div>
                  </li>
                ))}
              </ul>
            )}
            <div className="form-actions">
              {activity.length > 0 && (
                <button
                  className="btn-ghost"
                  onClick={() => { void window.api.activity.clear().then(() => setActivity([])) }}
                >
                  Clear log
                </button>
              )}
              <button className="btn-primary" onClick={() => setActivityOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Export picker: choose folders to bundle ---- */}
      {exportOpen && (
        <div className="modal-overlay" onClick={() => setExportOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title">{t('export.title', 'Export library')}</span>
              <button className="icon-button" aria-label={t('btn.close', 'Close')} onClick={() => setExportOpen(false)}>×</button>
            </div>
            {exportBuckets.length === 0 ? (
              <p className="settings-hint">{t('export.empty', 'Nothing to export.')}</p>
            ) : (
              <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = !allSelected && exportSel.size > 0 }}
                    onChange={toggleAll}
                  />
                  <span><strong>{t('export.selectAll', 'Select all')}</strong></span>
                </label>
                {(['snippets', 'runbooks', 'connections'] as LibraryKind[]).map((kind) => {
                  const rows = exportBuckets.filter((b) => b.kind === kind)
                  if (rows.length === 0) return null
                  return (
                    <div key={kind} style={{ marginTop: 8 }}>
                      <label className="field-label" style={{ textTransform: 'capitalize' }}>
                        {t(`sidebar.${kind}`, kind)}
                      </label>
                      {rows.map((b) => (
                        <label key={b.id} className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={exportSel.has(b.id)}
                            onChange={() => toggleBucket(b.id)}
                          />
                          <span dir="auto">
                            {b.label}
                            <span style={{ opacity: 0.5, fontSize: 11, marginLeft: 6 }}>· {b.ids.length}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
            <p className="settings-hint">
              Exports the chosen folders as one JSON bundle, with their last-used values.
            </p>
            <div className="form-actions">
              {status && <span className="export-saved">{status}</span>}
              <button className="btn-ghost" onClick={() => setExportOpen(false)}>{t('btn.cancel', 'Cancel')}</button>
              <button
                className="btn-primary"
                disabled={exportSel.size === 0}
                onClick={() => void runExport()}
              >
                {t('export.button', 'Export selected…')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
