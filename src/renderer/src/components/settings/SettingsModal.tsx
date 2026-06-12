import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { THEMES } from '../../lib/themes'
import { useSettings } from '../../hooks/useSettings'
import '../../library.css'

export default function SettingsModal({ onClose }: { onClose(): void }): ReactElement {
  const { settings, update } = useSettings()
  const [fontFamilyDraft, setFontFamilyDraft] = useState(settings.fontFamily)
  const [libraryPath, setLibraryPath] = useState('')
  const [exportStatus, setExportStatus] = useState<'idle' | 'saved'>('idle')

  useEffect(() => {
    void window.api.library.getLocation().then(setLibraryPath)
  }, [])

  const exportAll = async (): Promise<void> => {
    const result = await window.api.library.exportAll()
    if (result === 'saved') {
      setExportStatus('saved')
      setTimeout(() => setExportStatus('idle'), 2500)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">Settings</span>
          <button className="icon-button" onClick={onClose}>×</button>
        </div>

        <label className="field-label">Theme</label>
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

        <div className="settings-divider" />

        <label className="field-label">Library</label>
        <div className="location-row">
          <span className="location-path" title={libraryPath}>{libraryPath}</span>
          <button
            className="btn-ghost btn-sm"
            onClick={() => void window.api.library.revealLocation()}
          >
            {window.api.platform === 'darwin' ? 'Show in Finder' : 'Show folder'}
          </button>
        </div>
        <p className="settings-hint">
          Every snippet, runbook, and connection is one JSON file in this folder —
          share an item by copying its file.
        </p>
        <div className="settings-row" style={{ marginTop: 8 }}>
          <button className="btn-ghost" onClick={() => void exportAll()}>
            ⤒ Export all to one file…
          </button>
          {exportStatus === 'saved' && <span className="export-saved">Saved ✓</span>}
        </div>

        <div className="form-actions">
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
