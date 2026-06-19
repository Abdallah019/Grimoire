import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import '../../library.css'

interface ConfirmCloseDialogProps {
  /** Name of the tab about to close, shown in the prompt. */
  tabName: string
  onCancel(): void
  onConfirm(): void
}

/**
 * Guards an accidental tab close (× button, middle-click, or Mod+W). The Close
 * button is the default: it's focused on mount, so the whole interaction is
 * Enter-to-close; Escape (or Cancel) backs out and keeps the shell alive.
 */
export default function ConfirmCloseDialog({
  tabName,
  onCancel,
  onConfirm
}: ConfirmCloseDialogProps): ReactElement {
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    confirmRef.current?.focus()
  }, [])

  return (
    <div
      className="modal-overlay"
      onClick={onCancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel()
      }}
    >
      <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
        <p>
          Close <strong>{tabName}</strong>? This ends its shell session.
        </p>
        <div className="form-actions">
          <button className="btn-ghost" onClick={onCancel}>Cancel</button>
          <button ref={confirmRef} className="btn-primary" onClick={onConfirm}>Close</button>
        </div>
      </div>
    </div>
  )
}
