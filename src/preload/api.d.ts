import type {
  Connection,
  ItemValues,
  LibraryKind,
  LibraryItemMap,
  PtyCreateOptions,
  Runbook,
  Snippet
} from '../shared/types'

/** The complete surface exposed to the renderer via contextBridge as `window.api`. */
export interface RendererApi {
  platform: NodeJS.Platform
  pty: {
    create(opts: PtyCreateOptions): Promise<string>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    kill(id: string): void
    onData(listener: (id: string, data: string) => void): () => void
    onExit(listener: (id: string, exitCode: number) => void): () => void
  }
  library: {
    list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]>
    save<K extends LibraryKind>(kind: K, item: LibraryItemMap[K]): Promise<LibraryItemMap[K]>
    remove(kind: LibraryKind, id: string): Promise<void>
  }
  values: {
    get(itemId: string): Promise<ItemValues>
    recordUse(itemId: string, used: Record<string, string>): Promise<void>
  }
}

declare global {
  interface Window {
    api: RendererApi
  }
}

export type { Snippet, Runbook, Connection }
