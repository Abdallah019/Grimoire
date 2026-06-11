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

  // invoke: (kind: LibraryKind) => LibraryItemMap[kind][]
  LibraryList: 'library:list',
  // invoke: (kind: LibraryKind, item: LibraryItemMap[kind]) => LibraryItemMap[kind] (id assigned if empty)
  LibrarySave: 'library:save',
  // invoke: (kind: LibraryKind, id: string) => void
  LibraryDelete: 'library:delete',

  // invoke: (itemId: string) => ItemValues
  ValuesGet: 'values:get',
  // invoke: (itemId: string, used: Record<string, string>) => void  (merges, updates last + history)
  ValuesRecordUse: 'values:recordUse'
} as const
