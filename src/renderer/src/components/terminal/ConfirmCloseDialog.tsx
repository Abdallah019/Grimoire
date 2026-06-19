import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { useT } from '../../lib/i18n'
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
  const { t } = useT()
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
        <p className="confirm-close-name"><strong>{tabName}</strong></p>
        <p>{t('confirmClose.body', 'Close this tab? This ends its shell session.')}</p>
        <div className="form-actions">
          <button className="btn-ghost" onClick={onCancel}>{t('btn.cancel', 'Cancel')}</button>
          <button ref={confirmRef} className="btn-primary" onClick={onConfirm}>
            {t('btn.close', 'Close')}
          </button>
        </div>
      </div>
    </div>
  )
}
