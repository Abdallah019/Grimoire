import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS } from '../../../shared/types'
import type { AppSettings } from '../../../shared/types'

// Module-level store so every component sees the same settings instantly.
const state = { settings: { ...DEFAULT_SETTINGS }, loaded: false }
const subscribers = new Set<() => void>()
// Monotonic update counter: stale async responses must never overwrite newer state.
let updateSeq = 0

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
      void window.api.settings
        .get()
        .then((loaded) => {
          // A user update that raced ahead of the initial load wins.
          if (updateSeq > 0) return
          state.settings = loaded
          notify()
        })
        .catch(() => undefined)
    }
    return () => {
      subscribers.delete(sub)
    }
  }, [])

  return {
    settings: state.settings,
    update(patch) {
      // Optimistic local apply; main sanitizes and persists.
      const seq = ++updateSeq
      state.settings = { ...state.settings, ...patch }
      notify()
      void window.api.settings
        .set(patch)
        .then((saved) => {
          if (seq !== updateSeq) return // a newer update superseded this one
          state.settings = saved
          notify()
        })
        .catch(() => undefined)
    }
  }
}
