import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { useT } from './i18n'

/** A translatable label: an i18n key plus its English fallback. */
interface Label {
  key: string
  fallback: string
}

export interface ConfirmOptions {
  /** Heading line, translated via its key. */
  title: Label
  /** Optional raw text shown under the title (e.g. the command) — not translated. */
  detail?: string
  /** Confirm button label; defaults to OK. */
  confirm?: Label
  /** Cancel button label; defaults to Cancel. */
  cancel?: Label
  /** Style the confirm button as destructive (red). */
  danger?: boolean
}

interface PendingConfirm extends ConfirmOptions {
  resolve(ok: boolean): void
}

// Module-level bridge: the mounted <ConfirmHost> registers its opener here, so
// non-component code (e.g. runSnippet) can call appConfirm() from anywhere.
let opener: ((opts: ConfirmOptions) => Promise<boolean>) | null = null

/**
 * Ask the user to confirm, using the app's own styled dialog — translated and
 * arrow-key / Enter navigable like every other dialog (replaces the native
 * `window.confirm`). Resolves true on confirm, false on cancel/Escape. Falls
 * back to the native confirm if the host isn't mounted, so the check is never
 * silently skipped.
 */
export function appConfirm(opts: ConfirmOptions): Promise<boolean> {
  if (opener) return opener(opts)
  return Promise.resolve(
    window.confirm([opts.title.fallback, opts.detail].filter(Boolean).join('\n\n'))
  )
}

/** Mount once near the app root; renders the confirm dialog on demand. */
export function ConfirmHost(): ReactElement | null {
  const { t } = useT()
  const [pending, setPending] = useState<PendingConfirm | null>(null)

  useEffect(() => {
    opener = (opts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve }))
    return () => {
      opener = null
    }
  }, [])

  if (!pending) return null
  const done = (ok: boolean): void => {
    pending.resolve(ok)
    setPending(null)
  }
  return (
    <div
      className="modal-overlay"
      onClick={() => done(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') done(false)
      }}
    >
      <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
        <p className="confirm-close-name">
          <strong>{t(pending.title.key, pending.title.fallback)}</strong>
        </p>
        {pending.detail && <pre className="command-preview">{pending.detail}</pre>}
        <div className="form-actions">
          <button className="btn-ghost" onClick={() => done(false)}>
            {t(pending.cancel?.key ?? 'btn.cancel', pending.cancel?.fallback ?? 'Cancel')}
          </button>
          {/* Focused by default so the whole confirm is Enter-to-accept; arrow
              keys move to Cancel (handled globally by useDialogArrowNav). */}
          <button
            autoFocus
            className={pending.danger ? 'btn-danger' : 'btn-primary'}
            onClick={() => done(true)}
          >
            {t(pending.confirm?.key ?? 'btn.ok', pending.confirm?.fallback ?? 'OK')}
          </button>
        </div>
      </div>
    </div>
  )
}
