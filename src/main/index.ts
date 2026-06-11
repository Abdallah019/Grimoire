import { join } from 'node:path'
import { BrowserWindow, app, ipcMain } from 'electron'
import { IPC } from '../shared/ipc'
import type { AppSettings, LibraryItemMap, LibraryKind, PtyCreateOptions } from '../shared/types'
import { readShellHistory } from './history'
import * as library from './library'
import { PtyManager } from './pty'
import * as settings from './settings'
import * as usage from './usage'
import * as values from './values'

const ptys = new PtyManager()

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#1e1e22',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Pin traffic lights to a known position so CSS padding can match exactly.
    // x:12 y:13 centres the 12px buttons inside our 40px macOS topbar.
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 12, y: 13 } } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.PtyCreate, (event, opts: PtyCreateOptions) => ptys.create(opts, event.sender))
  ipcMain.on(IPC.PtyWrite, (_event, id: string, data: string) => ptys.write(id, data))
  ipcMain.on(IPC.PtyResize, (_event, id: string, cols: number, rows: number) =>
    ptys.resize(id, cols, rows)
  )
  ipcMain.on(IPC.PtyKill, (_event, id: string) => ptys.kill(id))

  ipcMain.handle(IPC.LibraryList, (_event, kind: LibraryKind) => library.list(kind))
  ipcMain.handle(IPC.LibrarySave, (_event, kind: LibraryKind, item: LibraryItemMap[LibraryKind]) =>
    library.save(kind, item)
  )
  ipcMain.handle(IPC.LibraryDelete, (_event, kind: LibraryKind, id: string) =>
    library.remove(kind, id)
  )

  ipcMain.handle(IPC.LibraryExport, (event, kind: LibraryKind, id: string) =>
    library.exportItem(kind, id, BrowserWindow.fromWebContents(event.sender))
  )
  ipcMain.handle(IPC.LibraryImport, (event, kind: LibraryKind) =>
    library.importItems(kind, BrowserWindow.fromWebContents(event.sender))
  )

  ipcMain.handle(IPC.ValuesGet, (_event, itemId: string) => values.getValues(itemId))
  ipcMain.handle(IPC.ValuesRecordUse, (_event, itemId: string, used: Record<string, string>) =>
    values.recordUse(itemId, used)
  )

  ipcMain.handle(IPC.UsageRecord, (_event, itemId: string) => usage.record(itemId))
  ipcMain.handle(IPC.UsageGet, () => usage.getUsage())

  ipcMain.handle(IPC.SettingsGet, () => settings.getSettings())
  ipcMain.handle(IPC.SettingsSet, (_event, patch: Partial<AppSettings>) =>
    settings.setSettings(patch)
  )

  ipcMain.handle(IPC.HistoryRead, () => readShellHistory())
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  // ADR 0003: offline-only — the renderer never navigates and never opens windows.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  void app.whenReady().then(() => {
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => ptys.killAll())
}
