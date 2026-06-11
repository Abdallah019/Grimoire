import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS } from '../../../shared/types'
import type { AppSettings } from '../../../shared/types'

// Module-level store so every component sees the same settings instantly.
const state = { settings: { ...DEFAULT_SETTINGS }, loaded: false }
const subscribers = new Set<() => void>()

function notify(): void {
  for (const sub of subscribers) sub()
}

export function useSettings(): {
  settings: AppSettings
  update(patch: Partial<AppSettings>): void
} {
  const [, rerender] = useState(0)
  const tick = useCallback(() => rerender((n) => n + 1), [])
  const tickRef = useRef(tick)
  tickRef.current = tick

  useEffect(() => {
    const sub = (): void => tickRef.current()
    subscribers.add(sub)
    if (!state.loaded) {
      state.loaded = true
      void window.api.settings.get().then((loaded) => {
        state.settings = loaded
        notify()
      })
    }
    return () => {
      subscribers.delete(sub)
    }
  }, [])

  return {
    settings: state.settings,
    update(patch) {
      // Optimistic local apply; main sanitizes and persists.
      state.settings = { ...state.settings, ...patch }
      notify()
      void window.api.settings.set(patch).then((saved) => {
        state.settings = saved
        notify()
      })
    }
  }
}
