/**
 * IPC channel contract between main and renderer (via preload).
 * Request/response channels use ipcRenderer.invoke / ipcMain.handle.
 * Event channels push main → renderer via webContents.send.
 */
export const IPC = {
  // invoke: (opts: PtyCreateOptions) => PtyCreated (pty id + the shell it ran)
  PtyCreate: 'pty:create',
  // send: (id: string, data: string)
  PtyWrite: 'pty:write',
  // send: (id: string, cols: number, rows: number)
  PtyResize: 'pty:resize',
  // send: (id: string)
  PtyKill: 'pty:kill',
  // send: (id: string) — after the renderer cleared its screen, make ConPTY drop
  // its copy too (Windows; a no-op elsewhere)
  PtyClear: 'pty:clear',
  // event: (id: string, data: string)
  PtyData: 'pty:data',
  // event: (id: string, exitCode: number)
  PtyExit: 'pty:exit',
  // event: (id: string, title: string) — foreground process name or OSC title
  PtyTitle: 'pty:title',
  // invoke: () => string[]  (OS-sanctioned login shells; the first is the default)
  ShellsList: 'shells:list',

  // invoke: (kind: LibraryKind) => LibraryItemMap[kind][]
  LibraryList: 'library:list',
  // invoke: (kind: LibraryKind, item: LibraryItemMap[kind]) => LibraryItemMap[kind] | SaveConflict
  LibrarySave: 'library:save',
  // invoke: (kind: LibraryKind, id: string) => void
  LibraryDelete: 'library:delete',

  // invoke: () => 'saved' | 'canceled'  (everything as one bundle file)
  LibraryExportAll: 'library:exportAll',
  // invoke: (kind: LibraryKind, id: string) => 'saved' | 'canceled'  (export one item to a file)
  LibraryExportItem: 'library:exportItem',
  // invoke: (kind: LibraryKind, folder: string) => 'saved' | 'canceled'  (export all items in a folder)
  LibraryExportFolder: 'library:exportFolder',
  // invoke: (ids: { snippets: string[]; runbooks: string[]; connections: string[] }) => 'saved' | 'canceled' | 'empty'
  //   (export a chosen set of items, by id, as one bundle file)
  LibraryExportSelection: 'library:exportSelection',
  // invoke: () => number  (open-file dialog; accepts bundles or single-item files)
  LibraryImport: 'library:import',
  // invoke: () => string  (absolute path of the library folder)
  LibraryLocation: 'library:location',
  // invoke: () => void  (open the library folder in Finder/Explorer)
  LibraryRevealLocation: 'library:revealLocation',
  // invoke: () => string  (open directory picker, move library there; returns new path or '' if canceled)
  LibraryPickAndChangeLocation: 'library:pickAndChangeLocation',

  // invoke: () => BackupEntry[]  (list backup snapshots, newest first)
  LibraryBackupList: 'library:backupList',
  // invoke: (backupId: string) => void  (restore a single snapshot back to its kind folder)
  LibraryBackupRestore: 'library:backupRestore',

  // invoke: () => TrashEntry[]  (list items currently in trash)
  LibraryTrashList: 'library:trashList',
  // invoke: (trashId: string) => void  (restore a trashed item back to its kind folder)
  LibraryTrashRestore: 'library:trashRestore',

  // invoke: () => SkippedFile[]  (files in library dirs that failed to parse/validate)
  LibrarySkippedFiles: 'library:skippedFiles',

  // event: () => void  — debounced ~300 ms; fired when external fs changes detected in libraryRoot
  LibraryChanged: 'library:changed',

  // invoke: () => string  (Electron app version, e.g. "0.3.0")
  AppVersion: 'app:version',

  // invoke: (itemId: string) => ItemValues
  ValuesGet: 'values:get',
  // invoke: (itemId: string, used: Record<string, string>) => void  (merges, updates last + history)
  ValuesRecordUse: 'values:recordUse',

  // invoke: (itemId: string) => void
  UsageRecord: 'usage:record',
  // invoke: () => UsageMap
  UsageGet: 'usage:get',

  // invoke: () => AppSettings
  SettingsGet: 'settings:get',
  // invoke: (patch: Partial<AppSettings>) => AppSettings
  SettingsSet: 'settings:set',

  // invoke: () => string[]  (recent shell history lines, deduped, most recent first)
  HistoryRead: 'history:read',

  // invoke: () => void  (confirm dialog, then delete all data + trash the app + quit)
  AppUninstall: 'app:uninstall',

  // invoke: (ptyId: string) => string  (best-effort cwd of a running pty; '' on failure / ssh)
  PtyCwd: 'pty:cwd',

  // invoke: (text: string) => 'saved' | 'canceled'  (save scrollback text to file via dialog)
  ScrollbackSave: 'scrollback:save',

  // invoke: (text: string) => void  (write to OS clipboard; renderer clipboard is permission-denied)
  ClipboardWrite: 'clipboard:write',
  // invoke: () => string  (read OS clipboard text)
  ClipboardRead: 'clipboard:read',

  // invoke: () => number  (parse ~/.ssh/config into Connections; returns count imported)
  LibraryImportSshConfig: 'library:importSshConfig',
  // invoke: () => string  (open-file dialog, returns chosen path or '')
  DialogPickFile: 'dialog:pickFile',

  // invoke: (dir: string) => 'opened' | 'failed' | 'no-dir'  (open a folder in VS Code)
  ShellOpenInEditor: 'shell:openInEditor',

  // invoke: (entry: RunLogEntry) => void  (append a runbook-run record)
  RunLogAppend: 'runlog:append',
  // invoke: () => RunLogEntry[]  (recent runbook runs, newest first)
  RunLogList: 'runlog:list',
  // invoke: () => void  (clear the run log)
  RunLogClear: 'runlog:clear',

  // invoke: (itemId: string) => Record<string,string>  (decrypted secret values for an item)
  SecretsGet: 'secrets:get',
  // invoke: (itemId: string, values: Record<string,string>) => void  (encrypt + store in keychain)
  SecretsSet: 'secrets:set',

  // invoke: (entry: ActivityEntry) => void  (append to the local activity log)
  ActivityRecord: 'activity:record',
  // invoke: () => ActivityEntry[]
  ActivityList: 'activity:list',
  // invoke: () => void
  ActivityClear: 'activity:clear',

  // event: (isFullScreen: boolean) — pushed on OS full-screen enter/leave and
  // once on load, so the chrome can reclaim the macOS traffic-light padding.
  WindowFullScreen: 'window:fullScreen',
  // send: () — bring this window to the front (clicking a bell notification)
  WindowFocus: 'window:focus',
  // send: () — flash the taskbar/dock icon if the window isn't focused (a bell)
  WindowAttention: 'window:attention',
  // invoke: () => string  (a folder Grimoire was launched to open via
  // `--open-folder` — File Explorer's "Open in Grimoire" — or ''; consumed)
  OpenFolderTake: 'app:takeOpenFolder',
  // event: () — "Open in Grimoire" while running: call OpenFolderTake now. (A
  // ping, not the path, so a renderer still loading can't miss it: the folder
  // waits in main until taken, once.)
  OpenFolder: 'app:openFolder',
  // invoke: () => 'on' | 'off' | 'unsupported'  (File Explorer right-click entry)
  ExplorerMenuGet: 'explorerMenu:get',
  // invoke: (enabled: boolean) => 'on' | 'off' | 'unsupported'
  ExplorerMenuSet: 'explorerMenu:set'
} as const
