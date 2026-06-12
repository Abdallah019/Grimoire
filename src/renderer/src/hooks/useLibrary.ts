import { useCallback, useEffect, useRef, useState } from 'react'
import type { Connection, Runbook, Snippet } from '../../../shared/types'
import type { SaveConflict, SkippedFile } from '../../../preload/api'

interface LibraryStore {
  snippets: Snippet[]
  runbooks: Runbook[]
  connections: Connection[]
  /** Set when the last load failed; reload() retries. */
  error: string | null
  /** Files that failed to parse/validate during the last load (gap 34). */
  skippedFiles: SkippedFile[]
  reload(): Promise<void>
  saveSnippet(item: Snippet): Promise<Snippet | SaveConflict>
  saveRunbook(item: Runbook): Promise<Runbook | SaveConflict>
  saveConnection(item: Connection): Promise<Connection | SaveConflict>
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
  error: null as string | null,
  skippedFiles: [] as SkippedFile[]
}

function notify(): void {
  for (const sub of subscribers) sub()
}

async function reload(): Promise<void> {
  try {
    const [snippets, runbooks, connections, skippedFiles] = await Promise.all([
      window.api.library.list('snippets'),
      window.api.library.list('runbooks'),
      window.api.library.list('connections'),
      window.api.library.getSkippedFiles()
    ])
    state.snippets = snippets
    state.runbooks = runbooks
    state.connections = connections
    state.skippedFiles = skippedFiles
    state.error = null
  } catch (err) {
    state.error = err instanceof Error ? err.message : String(err)
  }
  notify()
}

let loaded = false
// Unsubscribe function for the fs.watch event subscription
let unsubscribeChanged: (() => void) | null = null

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
      // Subscribe to external filesystem changes (gap 26)
      unsubscribeChanged = window.api.library.onChanged(() => {
        void reload()
      })
      void reload()
    } else {
      tick()
    }
    return () => {
      subscribers.delete(sub)
      // When the last subscriber leaves, unsubscribe from fs.watch events
      if (subscribers.size === 0 && unsubscribeChanged) {
        unsubscribeChanged()
        unsubscribeChanged = null
        loaded = false
      }
    }
  }, [tick])

  return {
    snippets: state.snippets,
    runbooks: state.runbooks,
    connections: state.connections,
    error: state.error,
    skippedFiles: state.skippedFiles,
    reload,
    async saveSnippet(item) {
      const result = await window.api.library.save('snippets', item)
      if (!('conflict' in result)) await reload()
      return result
    },
    async saveRunbook(item) {
      const result = await window.api.library.save('runbooks', item)
      if (!('conflict' in result)) await reload()
      return result
    },
    async saveConnection(item) {
      const result = await window.api.library.save('connections', item)
      if (!('conflict' in result)) await reload()
      return result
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
