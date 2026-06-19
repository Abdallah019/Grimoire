import { useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { useT } from '../../lib/i18n'
import '../../library.css'

interface ConfirmCloseDialogProps {
  /** Name of the tab or pane about to close, shown in the prompt. */
  name: string
  /** Whether the whole tab is closing, or a single pane of a split. */
  kind?: 'tab' | 'pane'
  onCancel(): void
  onConfirm(): void
}

/**
 * Guards an accidental close of a tab (× button, middle-click, Mod+W) or a
 * single split pane (the pane's × button). The Close button is the default:
 * it's focused on mount, so the whole interaction is Enter-to-close; Escape
 * (or Cancel) backs out and keeps the shell alive.
 */
export default function ConfirmCloseDialog({
  name,
  kind = 'tab',
  onCancel,
  onConfirm
}: ConfirmCloseDialogProps): ReactElement {
  const { t } = useT()
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    confirmRef.current?.focus()
  }, [])

  const body =
    kind === 'pane'
      ? t('confirmClose.pane', 'Close this pane? This ends its shell session.')
      : t('confirmClose.body', 'Close this tab? This ends its shell session.')

  return (
    <div
      className="modal-overlay"
      onClick={onCancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel()
      }}
    >
      <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
        <p className="confirm-close-name"><strong>{name}</strong></p>
        <p>{body}</p>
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
