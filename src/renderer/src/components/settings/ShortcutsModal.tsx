import { useEffect } from 'react'
import type { ReactElement } from 'react'
import { modLabel } from '../../lib/keys'
import '../../library.css'

/**
 * Reference of every keyboard shortcut and mouse gesture. `mod` is ⌘ on macOS
 * and Ctrl+ elsewhere; the labels are built from the same modLabel the handlers
 * use, so this list stays honest about the running platform.
 */
const mod = modLabel

interface Shortcut {
  keys: string
  action: string
}

const KEYBOARD: Shortcut[] = [
  { keys: `${mod}K`, action: 'Command palette (snippets, runbooks, connections)' },
  { keys: `${mod}T`, action: 'New tab' },
  { keys: `${mod}W`, action: 'Close tab (or the focused pane in a split)' },
  { keys: `${mod}D`, action: 'Split pane' },
  { keys: `${mod}B`, action: 'Toggle library sidebar' },
  { keys: `${mod}F`, action: 'Find in scrollback' },
  { keys: `${mod}S`, action: 'Save scrollback to a file' },
  { keys: `${mod}1 – ${mod}9`, action: 'Jump to tab 1–9' },
  { keys: `${mod}[  /  ${mod}]`, action: 'Previous / next tab' },
  { keys: `${mod}←  /  ${mod}→`, action: 'Previous / next tab' },
  { keys: `${mod}/`, action: 'Show this shortcuts list' }
]

const MOUSE: Shortcut[] = [
  { keys: 'Double-click a tab', action: 'Rename that tab' },
  { keys: 'Drag a tab', action: 'Reorder tabs' },
  { keys: 'Middle-click a tab', action: 'Close that tab' },
  { keys: 'Hover a split pane → ×', action: 'Close just that pane' },
  { keys: 'Right-click in terminal', action: 'Paste (when enabled in Settings)' }
]

export default function ShortcutsModal({ onClose }: { onClose(): void }): ReactElement {
  // Escape closes the modal — matches the other dialogs and is faster than
  // reaching for the × button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">Keyboard shortcuts</span>
          <button className="icon-button" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <table className="shortcuts-table">
          <tbody>
            {KEYBOARD.map((s) => (
              <tr key={s.keys}>
                <td className="shortcut-keys"><kbd>{s.keys}</kbd></td>
                <td className="shortcut-action">{s.action}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <label className="field-label" style={{ marginTop: 12 }}>Mouse</label>
        <table className="shortcuts-table">
          <tbody>
            {MOUSE.map((s) => (
              <tr key={s.keys}>
                <td className="shortcut-keys"><kbd>{s.keys}</kbd></td>
                <td className="shortcut-action">{s.action}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="form-actions">
          <button className="btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
