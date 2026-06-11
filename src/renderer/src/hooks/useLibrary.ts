import { useCallback, useEffect, useRef, useState } from 'react'
import type { Connection, Runbook, Snippet } from '../../../shared/types'

interface LibraryStore {
  snippets: Snippet[]
  runbooks: Runbook[]
  connections: Connection[]
  /** Set when the last load failed; reload() retries. */
  error: string | null
  reload(): Promise<void>
  saveSnippet(item: Snippet): Promise<Snippet>
  saveRunbook(item: Runbook): Promise<Runbook>
  saveConnection(item: Connection): Promise<Connection>
  removeSnippet(id: string): Promise<void>
  removeRunbook(id: string): Promise<void>
  removeConnection(id: string): Promise<void>
}

// Module-level subscribers so all mounted hooks share one fetch.
type Subscriber = () => void
const subscribers = new Set<Subscriber>()
const state = {
  snippets: [] as Snippet[],
  runbooks: [] as Runbook[],
  connections: [] as Connection[],
  error: null as string | null
}

function notify(): void {
  for (const sub of subscribers) sub()
}

async function reload(): Promise<void> {
  try {
    const [snippets, runbooks, connections] = await Promise.all([
      window.api.library.list('snippets'),
      window.api.library.list('runbooks'),
      window.api.library.list('connections')
    ])
    state.snippets = snippets
    state.runbooks = runbooks
    state.connections = connections
    state.error = null
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err)
  }
  notify()
}

let loaded = false

export function useLibrary(): LibraryStore {
  const [, rerender] = useState(0)
  const tick = useCallback(() => rerender((n) => n + 1), [])
  const tickRef = useRef(tick)
  tickRef.current = tick

  useEffect(() => {
    const sub = (): void => tickRef.current()
    subscribers.add(sub)
    if (!loaded) {
      loaded = true
      void reload()
    } else {
      tick()
    }
    return () => {
      subscribers.delete(sub)
    }
  }, [tick])

  return {
    snippets: state.snippets,
    runbooks: state.runbooks,
    connections: state.connections,
    error: state.error,
    reload,
    async saveSnippet(item) {
      const saved = await window.api.library.save('snippets', item)
      await reload()
      return saved
    },
    async saveRunbook(item) {
      const saved = await window.api.library.save('runbooks', item)
      await reload()
      return saved
    },
    async saveConnection(item) {
      const saved = await window.api.library.save('connections', item)
      await reload()
      return saved
    },
    async removeSnippet(id) {
      await window.api.library.remove('snippets', id)
      await reload()
    },
    async removeRunbook(id) {
      await window.api.library.remove('runbooks', id)
      await reload()
    },
    async removeConnection(id) {
      await window.api.library.remove('connections', id)
      await reload()
    }
  }
}
