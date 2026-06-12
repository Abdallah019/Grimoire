/**
 * IPC channel contract between main and renderer (via preload).
 * Request/response channels use ipcRenderer.invoke / ipcMain.handle.
 * Event channels push main → renderer via webContents.send.
 */
export const IPC = {
  // invoke: (opts: PtyCreateOptions) => string (pty id)
  PtyCreate: 'pty:create',
  // send: (id: string, data: string)
  PtyWrite: 'pty:write',
  // send: (id: string, cols: number, rows: number)
  PtyResize: 'pty:resize',
  // send: (id: string)
  PtyKill: 'pty:kill',
  // event: (id: string, data: string)
  PtyData: 'pty:data',
  // event: (id: string, exitCode: number)
  PtyExit: 'pty:exit',
  // event: (id: string, title: string) — foreground process name or OSC title
  PtyTitle: 'pty:title',

  // invoke: (kind: LibraryKind) => LibraryItemMap[kind][]
  LibraryList: 'library:list',
  // invoke: (kind: LibraryKind, item: LibraryItemMap[kind]) => LibraryItemMap[kind] (id assigned if empty)
  LibrarySave: 'library:save',
  // invoke: (kind: LibraryKind, id: string) => void
  LibraryDelete: 'library:delete',

  // invoke: () => 'saved' | 'canceled'  (everything as one bundle file)
  LibraryExportAll: 'library:exportAll',
  // invoke: () => number  (open-file dialog; accepts bundles or single-item files)
  LibraryImport: 'library:import',
  // invoke: () => string  (absolute path of the library folder)
  LibraryLocation: 'library:location',
  // invoke: () => void  (open the library folder in Finder/Explorer)
  LibraryRevealLocation: 'library:revealLocation',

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
  AppUninstall: 'app:uninstall'
} as const
