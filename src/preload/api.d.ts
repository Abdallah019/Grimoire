import type {
  AppSettings,
  ItemValues,
  LibraryKind,
  LibraryItemMap,
  PtyCreateOptions,
  UsageMap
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
    onTitle(listener: (id: string, title: string) => void): () => void
  }
  library: {
    list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]>
    save<K extends LibraryKind>(kind: K, item: LibraryItemMap[K]): Promise<LibraryItemMap[K]>
    remove(kind: LibraryKind, id: string): Promise<void>
    exportAll(): Promise<'saved' | 'canceled'>
    importItems(): Promise<number>
    getLocation(): Promise<string>
    revealLocation(): Promise<void>
  }
  values: {
    get(itemId: string): Promise<ItemValues>
    recordUse(itemId: string, used: Record<string, string>): Promise<void>
  }
  usage: {
    record(itemId: string): Promise<void>
    get(): Promise<UsageMap>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  history: {
    read(): Promise<string[]>
  }
  app: {
    /** Confirmation dialog, then: wipe all data, trash the app, quit. */
    uninstall(): Promise<void>
  }
}

declare global {
  interface Window {
    api: RendererApi
  }
}
