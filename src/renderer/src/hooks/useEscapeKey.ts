import { useEffect, useRef } from 'react'

/**
 * Close a dialog when Escape is pressed, from anywhere — not just when a field
 * inside it is focused. Mirrors the inline handlers the older modals already
 * use, so every dialog backs out the same way. The handler is held in a ref so
 * passing an inline arrow doesn't re-subscribe on every render.
 */
export function useEscapeKey(onEscape: () => void): void {
  const ref = useRef(onEscape)
  ref.current = onEscape
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') ref.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
