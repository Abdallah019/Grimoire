import type {
  ActivityEntry,
  AppSettings,
  ItemValues,
  LibraryKind,
  LibraryItemMap,
  PtyCreateOptions,
  PtyCreated,
  RunLogEntry,
  UsageMap,
  WindowsPtyInfo
} from '../shared/types'

export interface BackupEntry {
  backupId: string
  kind: LibraryKind
  itemId: string
  itemName: string
  timestamp: number
}

export interface TrashEntry {
  trashId: string
  kind: LibraryKind
  itemId: string
  itemName: string
  deletedAt: number
}

export interface SkippedFile {
  kind: LibraryKind
  filename: string
  reason: 'parse-error' | 'invalid-shape' | 'invalid-id'
}

export interface SaveConflict {
  conflict: true
  kind: LibraryKind
  id: string
}

/** The complete surface exposed to the renderer via contextBridge as `window.api`. */
export interface RendererApi {
  platform: NodeJS.Platform
  /** xterm's `windowsPty` option for this machine; undefined off Windows. */
  windowsPty: WindowsPtyInfo | undefined
  pty: {
    create(opts: PtyCreateOptions): Promise<PtyCreated>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    kill(id: string): void
    /** Make ConPTY drop its copy of the screen after a local clear (Windows; no-op elsewhere). */
    clear(id: string): void
    onData(listener: (id: string, data: string) => void): () => void
    onExit(listener: (id: string, exitCode: number) => void): () => void
    onTitle(listener: (id: string, title: string) => void): () => void
    /** Best-effort cwd of the running pty ('' for ssh, Windows, or on failure). */
    getCwd(ptyId: string): Promise<string>
  }
  shells: {
    /** OS-sanctioned login shells (full paths), default first. */
    list(): Promise<string[]>
  }
  terminal: {
    /** Save scrollback text to a user-chosen file. */
    saveScrollback(text: string): Promise<'saved' | 'canceled'>
  }
  clipboard: {
    /** Write text to the OS clipboard (via Electron — renderer clipboard is denied). */
    write(text: string): Promise<void>
    /** Read text from the OS clipboard. */
    read(): Promise<string>
  }
  files: {
    /** Local path of a dropped File ('' if it has none, e.g. text dragged from a page). */
    pathFor(file: File): string
  }
  library: {
    list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]>
    save<K extends LibraryKind>(kind: K, item: LibraryItemMap[K]): Promise<LibraryItemMap[K] | SaveConflict>
    remove(kind: LibraryKind, id: string): Promise<void>
    exportAll(): Promise<'saved' | 'canceled'>
    /** Export a single item to a user-chosen file. */
    exportItem(kind: LibraryKind, id: string): Promise<'saved' | 'canceled'>
    /** Export all items in a folder to a user-chosen file. */
    exportFolder(kind: LibraryKind, folder: string): Promise<'saved' | 'canceled'>
    /** Export a chosen set of items (by id, per kind) as one bundle file. */
    exportSelection(ids: {
      snippets: string[]
      runbooks: string[]
      connections: string[]
    }): Promise<'saved' | 'canceled' | 'empty'>
    importItems(): Promise<number>
    getLocation(): Promise<string>
    revealLocation(): Promise<void>
    /** Open a directory picker, move the library there, return new path ('' = canceled). */
    pickAndChangeLocation(): Promise<string>
    /** List backup snapshots, newest first. */
    listBackups(): Promise<BackupEntry[]>
    /** Restore a snapshot back to the library. */
    restoreBackup(backupId: string): Promise<void>
    /** List items currently in trash. */
    listTrash(): Promise<TrashEntry[]>
    /** Restore a trashed item back to the library. */
    restoreFromTrash(trashId: string): Promise<void>
    /** List files that failed to parse/validate during the last list() call. */
    getSkippedFiles(): Promise<SkippedFile[]>
    /** Import hosts from ~/.ssh/config as connections; returns count imported. */
    importSshConfig(): Promise<number>
    /** Subscribe to external-change notifications (fs.watch, debounced). Returns unsubscribe fn. */
    onChanged(listener: () => void): () => void
  }
  dialog: {
    /** Open a file picker; returns the chosen absolute path or '' if canceled. */
    pickFile(): Promise<string>
  }
  editor: {
    /** Open a folder in VS Code. 'no-dir' = empty path, 'failed' = editor not found. */
    open(dir: string): Promise<'opened' | 'failed' | 'no-dir'>
  }
  runlog: {
    append(entry: RunLogEntry): Promise<void>
    list(): Promise<RunLogEntry[]>
    clear(): Promise<void>
  }
  secrets: {
    /** Decrypted secret values for an item (keychain-backed). */
    get(itemId: string): Promise<Record<string, string>>
    /** Encrypt + store secret values; empty value removes one. */
    set(itemId: string, values: Record<string, string>): Promise<void>
  }
  activity: {
    record(entry: ActivityEntry): Promise<void>
    list(): Promise<ActivityEntry[]>
    clear(): Promise<void>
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
    /** Returns the Electron app version string (e.g. "0.3.0"). */
    getVersion(): Promise<string>
    /** A folder to open in a new tab (File Explorer's "Open in Grimoire"), or ''. Consumes it. */
    takeOpenFolder(): Promise<string>
    /** Fires when "Open in Grimoire" is used while running — then call takeOpenFolder. */
    onOpenFolder(listener: () => void): () => void
  }
  /** File Explorer's "Open in Grimoire" right-click entry (Windows, installed app only). */
  explorerMenu: {
    get(): Promise<'on' | 'off' | 'unsupported'>
    set(enabled: boolean): Promise<'on' | 'off' | 'unsupported'>
  }
  window: {
    /** Subscribe to OS full-screen enter/leave (fires once on load). Returns unsubscribe. */
    onFullScreenChange(listener: (isFullScreen: boolean) => void): () => void
    /** Bring this window to the front (restoring it if minimized). */
    focus(): void
    /** Flash the taskbar/dock icon until the window is focused (no-op if it is). */
    requestAttention(): void
  }
}

declare global {
  interface Window {
    api: RendererApi
  }
}
