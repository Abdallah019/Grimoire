import type { ReactElement } from 'react'
import { altLabel, modLabel } from '../../lib/keys'
import { COMMANDS, effectiveBinding, formatBinding } from '../../lib/keybindings'
import { useSettings } from '../../hooks/useSettings'
import { useEscapeKey } from '../../hooks/useEscapeKey'
import { useT } from '../../lib/i18n'
import '../../library.css'

/**
 * Reference of every keyboard shortcut and mouse gesture. The keyboard rows are
 * built from the live keybindings so they always reflect what's actually bound
 * (including any the user rebound in Settings). `mod` is ⌘ on macOS / Ctrl+
 * elsewhere; tab-by-number and arrow navigation are fixed and listed separately.
 */
const mod = modLabel
const alt = altLabel

interface Shortcut {
  keys: string
  action: string
}

/** Mouse gestures: i18n key stem + English fallbacks (".keys" / ".action"). */
const MOUSE: Array<{ id: string; keys: string; action: string }> = [
  { id: 'renameTab', keys: 'Double-click a tab', action: 'Rename that tab' },
  { id: 'dragTab', keys: 'Drag a tab', action: 'Reorder tabs' },
  { id: 'middleClickTab', keys: 'Middle-click a tab', action: 'Close that tab' },
  { id: 'renamePane', keys: 'Double-click a split pane’s name', action: 'Rename that pane (a hint for what it’s for)' },
  { id: 'closePane', keys: 'Hover a split pane → ×', action: 'Close just that pane' },
  { id: 'resizePanes', keys: 'Drag a divider between panes', action: 'Resize the panes either side' },
  { id: 'rightClick', keys: 'Right-click in terminal', action: 'Paste (when enabled in Settings)' },
  { id: 'dropFiles', keys: 'Drop files or folders on a terminal', action: 'Type their paths, quoted for that shell' }
]

export default function ShortcutsModal({ onClose }: { onClose(): void }): ReactElement {
  const { settings } = useSettings()
  const { t } = useT()
  // Escape closes the modal — matches the other dialogs.
  useEscapeKey(onClose)

  const keyboard: Shortcut[] = COMMANDS.map((c) => ({
    keys: formatBinding(effectiveBinding(settings.keybindings, c.id)),
    action: t(c.labelKey, c.label)
  }))
  const navigation: Shortcut[] = [
    { keys: `${mod}1 – ${mod}9`, action: t('shortcut.jumpTab', 'Jump to tab 1–9') },
    { keys: `${mod}←  /  ${mod}→`, action: t('shortcut.prevNextTab', 'Previous / next tab') },
    { keys: `${mod}${alt}←↑↓→`, action: t('shortcut.movePane', 'Move between split panes') }
  ]

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">{t('shortcuts.title', 'Keyboard shortcuts')}</span>
          <button className="icon-button" aria-label={t('btn.close', 'Close')} onClick={onClose}>×</button>
        </div>

        <table className="shortcuts-table">
          <tbody>
            {keyboard.map((s) => (
              <tr key={s.action}>
                <td className="shortcut-keys"><kbd>{s.keys}</kbd></td>
                <td className="shortcut-action">{s.action}</td>
              </tr>
            ))}
            {navigation.map((s) => (
              <tr key={s.action}>
                <td className="shortcut-keys"><kbd>{s.keys}</kbd></td>
                <td className="shortcut-action">{s.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="settings-hint">{t('shortcuts.navNote', 'Tab navigation by number and arrow keys is fixed. Edit the rest in Settings.')}</p>

        <label className="field-label" style={{ marginTop: 12 }}>{t('shortcuts.mouse', 'Mouse')}</label>
        <table className="shortcuts-table">
          <tbody>
            {MOUSE.map((m) => (
              <tr key={m.id}>
                <td className="shortcut-keys"><kbd>{t(`mouse.${m.id}.keys`, m.keys)}</kbd></td>
                <td className="shortcut-action">{t(`mouse.${m.id}.action`, m.action)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="form-actions">
          <button className="btn-primary" onClick={onClose}>{t('btn.done', 'Done')}</button>
        </div>
      </div>
    </div>
  )
}
