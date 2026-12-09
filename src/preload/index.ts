import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import { decodeWindowsPtyArg } from '../shared/types'
import type { RendererApi } from './api'

// Sandbox-safe: only 'electron' plus bundled shared code; no other Node APIs.

function subscribe<Args extends unknown[]>(
  channel: string,
  listener: (...args: Args) => void
): () => void {
  const wrapped = (_event: IpcRendererEvent, ...args: unknown[]): void => {
    listener(...(args as Args))
  }
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

const api: RendererApi = {
  platform: process.platform,
  // Static platform facts like `platform` above — read straight from argv so a
  // pane can configure xterm synchronously as it mounts.
  windowsPty: decodeWindowsPtyArg(process.argv),
  pty: {
    create: (opts) => ipcRenderer.invoke(IPC.PtyCreate, opts),
    write: (id, data) => {
      ipcRenderer.send(IPC.PtyWrite, id, data)
    },
    resize: (id, cols, rows) => {
      ipcRenderer.send(IPC.PtyResize, id, cols, rows)
    },
    kill: (id) => {
      ipcRenderer.send(IPC.PtyKill, id)
    },
    clear: (id) => {
      ipcRenderer.send(IPC.PtyClear, id)
    },
    onData: (listener) => subscribe<[string, string]>(IPC.PtyData, listener),
    onExit: (listener) => subscribe<[string, number]>(IPC.PtyExit, listener),
    onTitle: (listener) => subscribe<[string, string]>(IPC.PtyTitle, listener),
    getCwd: (ptyId) => ipcRenderer.invoke(IPC.PtyCwd, ptyId)
  },
  shells: {
    list: () => ipcRenderer.invoke(IPC.ShellsList)
  },
  terminal: {
    saveScrollback: (text) => ipcRenderer.invoke(IPC.ScrollbackSave, text)
  },
  clipboard: {
    write: (text) => ipcRenderer.invoke(IPC.ClipboardWrite, text),
    read: () => ipcRenderer.invoke(IPC.ClipboardRead)
  },
  files: {
    // Electron removed File.path; webUtils is the sandbox-safe replacement.
    pathFor: (file) => {
      try {
        return webUtils.getPathForFile(file)
      } catch {
        return ''
      }
    }
  },
  library: {
    list: (kind) => ipcRenderer.invoke(IPC.LibraryList, kind),
    save: (kind, item) => ipcRenderer.invoke(IPC.LibrarySave, kind, item),
    remove: (kind, id) => ipcRenderer.invoke(IPC.LibraryDelete, kind, id),
    exportAll: () => ipcRenderer.invoke(IPC.LibraryExportAll),
    exportItem: (kind, id) => ipcRenderer.invoke(IPC.LibraryExportItem, kind, id),
    exportFolder: (kind, folder) => ipcRenderer.invoke(IPC.LibraryExportFolder, kind, folder),
    exportSelection: (ids) => ipcRenderer.invoke(IPC.LibraryExportSelection, ids),
    importItems: () => ipcRenderer.invoke(IPC.LibraryImport),
    getLocation: () => ipcRenderer.invoke(IPC.LibraryLocation),
    revealLocation: () => ipcRenderer.invoke(IPC.LibraryRevealLocation),
    pickAndChangeLocation: () => ipcRenderer.invoke(IPC.LibraryPickAndChangeLocation),
    listBackups: () => ipcRenderer.invoke(IPC.LibraryBackupList),
    restoreBackup: (backupId) => ipcRenderer.invoke(IPC.LibraryBackupRestore, backupId),
    listTrash: () => ipcRenderer.invoke(IPC.LibraryTrashList),
    restoreFromTrash: (trashId) => ipcRenderer.invoke(IPC.LibraryTrashRestore, trashId),
    getSkippedFiles: () => ipcRenderer.invoke(IPC.LibrarySkippedFiles),
    importSshConfig: () => ipcRenderer.invoke(IPC.LibraryImportSshConfig),
    onChanged: (listener) => subscribe<[]>(IPC.LibraryChanged, listener)
  },
  dialog: {
    pickFile: () => ipcRenderer.invoke(IPC.DialogPickFile)
  },
  editor: {
    open: (dir) => ipcRenderer.invoke(IPC.ShellOpenInEditor, dir)
  },
  runlog: {
    append: (entry) => ipcRenderer.invoke(IPC.RunLogAppend, entry),
    list: () => ipcRenderer.invoke(IPC.RunLogList),
    clear: () => ipcRenderer.invoke(IPC.RunLogClear)
  },
  secrets: {
    get: (itemId) => ipcRenderer.invoke(IPC.SecretsGet, itemId),
    set: (itemId, values) => ipcRenderer.invoke(IPC.SecretsSet, itemId, values)
  },
  activity: {
    record: (entry) => ipcRenderer.invoke(IPC.ActivityRecord, entry),
    list: () => ipcRenderer.invoke(IPC.ActivityList),
    clear: () => ipcRenderer.invoke(IPC.ActivityClear)
  },
  values: {
    get: (itemId) => ipcRenderer.invoke(IPC.ValuesGet, itemId),
    recordUse: (itemId, used) => ipcRenderer.invoke(IPC.ValuesRecordUse, itemId, used)
  },
  usage: {
    record: (itemId) => ipcRenderer.invoke(IPC.UsageRecord, itemId),
    get: () => ipcRenderer.invoke(IPC.UsageGet)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.SettingsGet),
    set: (patch) => ipcRenderer.invoke(IPC.SettingsSet, patch)
  },
  history: {
    read: () => ipcRenderer.invoke(IPC.HistoryRead)
  },
  app: {
    uninstall: () => ipcRenderer.invoke(IPC.AppUninstall),
    getVersion: () => ipcRenderer.invoke(IPC.AppVersion),
    takeOpenFolder: () => ipcRenderer.invoke(IPC.OpenFolderTake),
    onOpenFolder: (listener) => subscribe<[]>(IPC.OpenFolder, listener)
  },
  explorerMenu: {
    get: () => ipcRenderer.invoke(IPC.ExplorerMenuGet),
    set: (enabled) => ipcRenderer.invoke(IPC.ExplorerMenuSet, enabled)
  },
  window: {
    onFullScreenChange: (listener) => subscribe<[boolean]>(IPC.WindowFullScreen, listener),
    focus: () => {
      ipcRenderer.send(IPC.WindowFocus)
    },
    requestAttention: () => {
      ipcRenderer.send(IPC.WindowAttention)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
