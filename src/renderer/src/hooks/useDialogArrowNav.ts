import { useEffect } from 'react'

/**
 * Make every dialog's option row keyboard-drivable. When a dialog button (one
 * inside a `.form-actions` row) is focused, the arrow keys move focus between
 * the buttons in that row and Enter activates the focused one (native button
 * behavior). A single global listener covers every current and future dialog,
 * so individual dialogs only need to focus a button when they open.
 *
 * Arrows are ignored unless a `.form-actions` button is focused, so arrow keys
 * inside a dialog's text input keep moving the cursor as usual.
 *
 * @param rtl when true (Arabic / RTL), the horizontal arrows are mirrored so
 *   ← / → still match the on-screen left/right order.
 */
export function useDialogArrowNav(rtl: boolean): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown'
      ) {
        return
      }
      const active = document.activeElement
      if (!(active instanceof HTMLButtonElement)) return
      const row = active.closest('.form-actions')
      if (!row) return
      const buttons = Array.from(
        row.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
      )
      if (buttons.length < 2) return
      const current = buttons.indexOf(active)
      if (current === -1) return
      e.preventDefault()
      // Down/Right advance; Up/Left go back. In RTL the horizontal pair flips
      // so the arrow still follows the visual order of the buttons.
      let forward = e.key === 'ArrowDown' || e.key === 'ArrowRight'
      if (rtl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) forward = !forward
      const next = (current + (forward ? 1 : -1) + buttons.length) % buttons.length
      buttons[next].focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [rtl])
}
