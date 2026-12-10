import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { dirname, join } from 'node:path'
import { BrowserWindow, Menu, app, clipboard, dialog, globalShortcut, ipcMain, session, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent, MenuItemConstructorOptions, WebContents } from 'electron'
import { IPC } from '../shared/ipc'
import { encodeWindowsPtyArg, windowsPtyInfo } from '../shared/types'
import type { AppSettings, LibraryItemMap, LibraryKind, PtyCreateOptions } from '../shared/types'
import * as activity from './activity'
import * as config from './config'
import { readShellHistory } from './history'
import * as library from './library'
import { PtyManager, conptyPassthroughAvailable, listShells } from './pty'
import * as runlog from './runlog'
import * as secrets from './secrets'
import * as settings from './settings'
import * as usage from './usage'
import * as values from './values'
import { loadWindowState, trackWindowState } from './windowState'
import { getExplorerMenu, setExplorerMenu } from './explorerMenu'
import { openFolderFromArgv } from './openFolderArg'

const ptys = new PtyManager()
// Only webContents created by createWindow may use our IPC surface.
const trustedSenders = new WeakSet<WebContents>()

// In development the installed Grimoire is usually already running. It holds the
// single-instance lock (keyed on userData), so a dev launch would be refused the
// lock and merely focus the installed window — never opening the dev build. Give
// dev its own name + userData dir so it gets a distinct lock and runs as a
// separate window, and so it never reads or writes your real library/state.
if (!app.isPackaged) {
  app.setName('Grimoire Dev')
  app.setPath('userData', join(app.getPath('appData'), 'Grimoire Dev'))
}

// Windows ties taskbar buttons, pinned shortcuts and toast notifications to an
// AppUserModelID. The installer stamps its shortcuts with electron-builder's
// appId; unless the running process claims the same id, Electron falls back to
// "electron.app.Grimoire" — so a pinned Grimoire opens as a second, separate
// taskbar button, and bell notifications belong to an id Windows has no
// shortcut for and may never show. Must match `appId` in electron-builder.yml.
// Dev keeps Electron's default (it has no installed shortcut to match).
if (process.platform === 'win32' && app.isPackaged) {
  app.setAppUserModelId('dev.abdullah.grimoire')
}

/**
 * The app was renamed Terminal → Grimoire, which moves the userData path.
 * Carry the user's library and state across, once, before any store loads.
 * Only our own subdirectories are moved — never a foreign "Terminal" folder.
 */
function migrateLegacyUserData(): void {
  try {
    const current = app.getPath('userData')
    const legacy = join(dirname(current), 'Terminal')
    if (legacy === current) return
    for (const sub of ['library', 'state']) {
      const from = join(legacy, sub)
      const to = join(current, sub)
      if (existsSync(from) && !existsSync(to)) {
        mkdirSync(current, { recursive: true })
        renameSync(from, to)
      }
    }
  } catch {
    // best-effort: a failed migration must never block startup
  }
}
migrateLegacyUserData()

/** `dir` if it is an existing directory, else ''. */
function existingDirOrEmpty(dir: string): string {
  if (!dir) return ''
  try {
    return statSync(dir).isDirectory() ? dir : ''
  } catch {
    return ''
  }
}

/**
 * A folder to open in a new tab, asked for with `--open-folder` (File
 * Explorer's "Open in Grimoire", see explorerMenu.ts) — at launch, or by a
 * second launch. It waits here until the renderer takes it (OpenFolderTake).
 */
let pendingOpenFolder = existingDirOrEmpty(openFolderFromArgv(process.argv))

// Generous: a confirmed paste arrives as ONE write, so this must comfortably
// exceed any realistic paste while still bounding a runaway sender.
const MAX_WRITE_BYTES = 8_000_000

/**
 * VS Code's own executable on Windows: next to the `code.cmd` shim its
 * installer puts on PATH (<install>\bin\code.cmd → <install>\Code.exe), else
 * the default per-user or per-machine install folder. Null if not installed.
 */
function findVsCodeExe(): string | null {
  const candidates: string[] = []
  for (const entry of (process.env.PATH ?? '').split(';')) {
    const dir = entry.trim().replace(/^"(.*)"$/, '$1')
    if (dir && existsSync(join(dir, 'code.cmd'))) candidates.push(join(dir, '..', 'Code.exe'))
  }
  const { LOCALAPPDATA, ProgramFiles } = process.env
  if (LOCALAPPDATA) candidates.push(join(LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'))
  if (ProgramFiles) candidates.push(join(ProgramFiles, 'Microsoft VS Code', 'Code.exe'))
  return candidates.find((exe) => existsSync(exe)) ?? null
}

/**
 * Open a folder in VS Code. macOS launches the app bundle via `open -a` so we
 * don't depend on the `code` CLI being on PATH; Windows launches Code.exe
 * itself; Linux invokes `code`. Local launch only — no network (ADR 0003).
 * Resolves 'opened' once the child spawns and 'failed' if VS Code (or the CLI)
 * isn't found.
 */
function openInEditor(dir: string): Promise<'opened' | 'failed' | 'no-dir'> {
  if (typeof dir !== 'string' || !dir) return Promise.resolve('no-dir')
  try {
    if (!statSync(dir).isDirectory()) return Promise.resolve('no-dir')
  } catch {
    return Promise.resolve('no-dir')
  }
  return new Promise((resolve) => {
    let settled = false
    const done = (r: 'opened' | 'failed'): void => {
      if (!settled) {
        settled = true
        resolve(r)
      }
    }
    try {
      if (process.platform === 'darwin') {
        // `open` exits quickly: code 0 = VS Code launched, non-zero = not found.
        const child = spawn('open', ['-a', 'Visual Studio Code', dir], { stdio: 'ignore' })
        child.once('error', () => done('failed'))
        child.once('exit', (code) => done(code === 0 ? 'opened' : 'failed'))
      } else if (process.platform === 'win32') {
        // Start Code.exe directly with the folder, as Explorer's "Open with Code"
        // does. The `code.cmd` shim would need cmd.exe, which re-parses the
        // folder name: a space splits it in two, and & or ^ in it would run as
        // commands. A running VS Code picks the folder up from its second instance.
        const exe = findVsCodeExe()
        if (!exe) {
          done('failed')
          return
        }
        const child = spawn(exe, [dir], { detached: true, stdio: 'ignore' })
        child.once('error', () => done('failed'))
        child.once('spawn', () => {
          child.unref()
          done('opened')
        })
      } else {
        // The `code` CLI signals a running instance and detaches; a missing CLI
        // surfaces as an ENOENT 'error'.
        const child = spawn('code', [dir], { detached: true, stdio: 'ignore' })
        child.once('error', () => done('failed'))
        child.once('spawn', () => {
          child.unref()
          done('opened')
        })
      }
    } catch {
      done('failed')
    }
  })
}

// Derived from the same os.release() string node-pty checks, so both layers agree
// on which backend is running. Constant for the life of the process.
//
// Only the *fallback* backend needs telling: these are workarounds for Windows'
// own ConPTY re-rendering the screen instead of forwarding it. In passthrough
// mode (`conptyPassthroughAvailable`) the shell's real escape sequences reach
// xterm, so the Unix defaults — reflow on resize, no wrapped-line guessing — are
// the correct ones, exactly as on macOS. Left set, they would garble genuinely
// wrapped lines and suppress reflow for no reason.
const windowsPty = conptyPassthroughAvailable()
  ? undefined
  : windowsPtyInfo(process.platform, release())

// The window being created, if any. Creating waits for the saved window state,
// so a second launch (or macOS activate) in that moment must join it, not open
// a second window.
let windowCreating: Promise<void> | null = null
// Set once the library and IPC handlers are ready, i.e. a window can work.
let startupDone = false

function createWindow(): Promise<void> {
  windowCreating ??= buildWindow().finally(() => {
    windowCreating = null
  })
  return windowCreating
}

async function buildWindow(): Promise<void> {
  // Reopen where it was last (size, position, maximized) — see windowState.ts.
  const { bounds, maximized } = await loadWindowState()
  const win = new BrowserWindow({
    ...bounds,
    // A maximized window is shown by maximize() below, so it never flashes at
    // its normal size first.
    show: !maximized,
    backgroundColor: '#1e1e22',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    // Pin traffic lights to a known position so CSS padding can match exactly.
    // x:12 y:13 centres the 12px buttons inside our 40px macOS topbar.
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 12, y: 13 } } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // xterm has to be told it is driving a Windows pty before the first line of
      // output arrives, so the fact rides in on argv rather than an async call.
      // Empty (and absent from argv) on macOS/Linux.
      additionalArguments: windowsPty ? [encodeWindowsPtyArg(windowsPty)] : []
    }
  })
  trustedSenders.add(win.webContents)
  if (maximized) {
    win.maximize()
    // Windows shows a window as it maximizes; macOS may not — never leave the
    // app running with its only window hidden.
    if (!win.isVisible()) win.show()
  }
  trackWindowState(win)
  // A bell flashes the taskbar/dock icon (WindowAttention); stop once seen.
  win.on('focus', () => win.flashFrame(false))

  // Tell the renderer about OS full-screen so it can reclaim the space reserved
  // for the macOS traffic lights (which are hidden in full screen). The initial
  // send is on did-finish-load — the renderer subscribes synchronously at script
  // load, before that fires, so a window restored into full screen is covered.
  const sendFullScreen = (): void => {
    if (!win.isDestroyed()) win.webContents.send(IPC.WindowFullScreen, win.isFullScreen())
  }
  win.on('enter-full-screen', sendFullScreen)
  win.on('leave-full-screen', sendFullScreen)
  win.webContents.on('did-finish-load', sendFullScreen)

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/** ipcMain.handle, but rejecting calls from webContents we did not create. */
function handle(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trustedSenders.has(event.sender)) throw new Error('Untrusted IPC sender')
    return fn(event, ...args)
  })
}

/** ipcMain.on with the same sender guard; untrusted or malformed events are dropped. */
function on(channel: string, fn: (event: IpcMainEvent, ...args: unknown[]) => void): void {
  ipcMain.on(channel, (event, ...args) => {
    if (!trustedSenders.has(event.sender)) return
    fn(event, ...args)
  })
}

function isPtyCreateOptions(opts: unknown): opts is PtyCreateOptions {
  if (typeof opts !== 'object' || opts === null) return false
  const o = opts as PtyCreateOptions
  return (
    typeof o.cols === 'number' &&
    typeof o.rows === 'number' &&
    (o.sshHost === undefined || typeof o.sshHost === 'string') &&
    (o.cwd === undefined || typeof o.cwd === 'string') &&
    (o.shell === undefined || typeof o.shell === 'string')
  )
}

function registerIpc(): void {
  handle(IPC.PtyCreate, (event, opts) => {
    if (!isPtyCreateOptions(opts)) throw new Error('Invalid pty options')
    return ptys.create(opts, event.sender)
  })
  handle(IPC.ShellsList, () => listShells())
  on(IPC.PtyWrite, (_event, id, data) => {
    // A malformed payload must not throw inside an ipcMain.on listener.
    if (typeof id !== 'string' || typeof data !== 'string' || data.length > MAX_WRITE_BYTES) return
    ptys.write(id, data)
  })
  on(IPC.PtyResize, (_event, id, cols, rows) => {
    if (typeof id !== 'string' || typeof cols !== 'number' || typeof rows !== 'number') return
    ptys.resize(id, cols, rows)
  })
  on(IPC.PtyKill, (_event, id) => {
    if (typeof id !== 'string') return
    ptys.kill(id)
  })
  on(IPC.PtyClear, (_event, id) => {
    if (typeof id !== 'string') return
    ptys.clear(id)
  })
  on(IPC.WindowFocus, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  on(IPC.WindowAttention, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    // Flashes until the window is focused (Windows stops it by itself then).
    if (win && !win.isFocused()) win.flashFrame(true)
  })

  handle(IPC.LibraryList, (_event, kind) => library.list(kind as LibraryKind))
  handle(IPC.LibrarySave, (_event, kind, item) =>
    library.save(kind as LibraryKind, item as LibraryItemMap[LibraryKind])
  )
  handle(IPC.LibraryDelete, (_event, kind, id) =>
    library.remove(kind as LibraryKind, id as string)
  )
  handle(IPC.LibraryExportAll, (event) =>
    library.exportAll(BrowserWindow.fromWebContents(event.sender))
  )
  handle(IPC.LibraryExportItem, (event, kind, id) =>
    library.exportItem(
      BrowserWindow.fromWebContents(event.sender),
      kind as LibraryKind,
      id as string
    )
  )
  handle(IPC.LibraryExportFolder, (event, kind, folder) =>
    library.exportFolder(
      BrowserWindow.fromWebContents(event.sender),
      kind as LibraryKind,
      folder as string
    )
  )
  handle(IPC.LibraryExportSelection, (event, ids) =>
    library.exportSelection(
      BrowserWindow.fromWebContents(event.sender),
      ids as { snippets: string[]; runbooks: string[]; connections: string[] }
    )
  )
  handle(IPC.LibraryImport, (event) =>
    library.importItems(BrowserWindow.fromWebContents(event.sender))
  )
  handle(IPC.LibraryLocation, () => library.location())
  handle(IPC.LibraryRevealLocation, () => library.revealLocation())
  handle(IPC.LibraryPickAndChangeLocation, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const newPath = await library.pickAndChangeLocation(win)
    if (newPath) {
      // Persist the new root so it survives restart
      await config.setLibraryRoot(newPath)
      // Notify renderer to reload (gap 30)
      event.sender.send(IPC.LibraryChanged)
    }
    return newPath
  })

  handle(IPC.LibraryBackupList, () => library.listBackups())
  handle(IPC.LibraryBackupRestore, (_event, backupId) =>
    library.restoreBackup(backupId as string)
  )

  handle(IPC.LibraryTrashList, () => library.listTrash())
  handle(IPC.LibraryTrashRestore, (_event, trashId) =>
    library.restoreFromTrash(trashId as string)
  )

  handle(IPC.LibrarySkippedFiles, () => library.getSkippedFiles())

  handle(IPC.AppVersion, () => app.getVersion())

  // File Explorer's "Open in Grimoire": the folder waiting to open, taken once.
  handle(IPC.OpenFolderTake, () => {
    const dir = pendingOpenFolder
    pendingOpenFolder = ''
    return dir
  })
  handle(IPC.ExplorerMenuGet, () => getExplorerMenu())
  handle(IPC.ExplorerMenuSet, (_event, enabled) => setExplorerMenu(enabled === true))

  handle(IPC.ValuesGet, (_event, itemId) => values.getValues(itemId as string))
  handle(IPC.ValuesRecordUse, (_event, itemId, used) =>
    values.recordUse(itemId as string, used as Record<string, string>)
  )

  handle(IPC.UsageRecord, (_event, itemId) => usage.record(itemId as string))
  handle(IPC.UsageGet, () => usage.getUsage())

  handle(IPC.SettingsGet, () => settings.getSettings())
  handle(IPC.SettingsSet, (_event, patch) => settings.setSettings(patch as Partial<AppSettings>))

  handle(IPC.HistoryRead, () => readShellHistory())

  handle(IPC.AppUninstall, (event) => uninstall(BrowserWindow.fromWebContents(event.sender)))

  // Gap 1: cwd lookup for the focused pane (local shells only; ssh → '')
  handle(IPC.PtyCwd, (_event, id) => {
    if (typeof id !== 'string') return ''
    return ptys.getCwd(id)
  })

  // Gap 4: save scrollback text to a file via native save dialog
  handle(IPC.ScrollbackSave, async (event, text) => {
    if (typeof text !== 'string') return 'canceled'
    const win = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(
      win ?? BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0],
      {
        title: 'Save scrollback',
        defaultPath: `scrollback-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`,
        filters: [{ name: 'Text files', extensions: ['txt'] }]
      }
    )
    if (canceled || !filePath) return 'canceled'
    await writeFile(filePath, text, 'utf8')
    return 'saved'
  })

  // Gaps 6/7: OS clipboard (renderer navigator.clipboard is permission-denied)
  handle(IPC.ClipboardWrite, (_event, text) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })
  handle(IPC.ClipboardRead, () => clipboard.readText())

  // Gap 17: import hosts from ~/.ssh/config as Connections
  handle(IPC.LibraryImportSshConfig, () => library.importSshConfig())
  // Gap 25: pick a local file to build an scp command from
  handle(IPC.DialogPickFile, (event) =>
    library.pickFile(BrowserWindow.fromWebContents(event.sender))
  )

  // Open the focused pane's folder in VS Code (local launch only — ADR 0003).
  handle(IPC.ShellOpenInEditor, (_event, dir) => openInEditor(dir as string))

  // Gap 23: runbook run log
  handle(IPC.RunLogAppend, (_event, entry) => runlog.append(entry as never))
  handle(IPC.RunLogList, () => runlog.list())
  handle(IPC.RunLogClear, () => runlog.clear())

  // Gap 36: secret placeholder values (OS keychain via safeStorage)
  handle(IPC.SecretsGet, (_event, itemId) => secrets.getForItem(itemId as string))
  handle(IPC.SecretsSet, (_event, itemId, vals) =>
    secrets.setForItem(itemId as string, vals as Record<string, string>)
  )

  // Gap 37: local activity log of commands typed via the library
  handle(IPC.ActivityRecord, (_event, entry) => activity.record(entry as never))
  handle(IPC.ActivityList, () => activity.list())
  handle(IPC.ActivityClear, () => activity.clear())
}

/**
 * The NSIS uninstaller electron-builder places next to Grimoire.exe, or null
 * when there is none (dev builds, other platforms, a hand-copied folder).
 */
function windowsUninstallerPath(): string | null {
  if (process.platform !== 'win32' || !app.isPackaged) return null
  const exe = join(dirname(app.getPath('exe')), `Uninstall ${app.getName()}.exe`)
  return existsSync(exe) ? exe : null
}

/**
 * Launch the Windows uninstaller silently (/S) and resolve once it started.
 * It copies itself to %TEMP% first, waits for (or closes) Grimoire, then
 * removes the program folder, the Start-menu/desktop shortcuts, the "Apps"
 * entry, and %APPDATA%\Grimoire (deleteAppDataOnUninstall).
 */
function startWindowsUninstaller(exe: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(exe, ['/S'], { detached: true, stdio: 'ignore' })
      child.once('error', () => resolve(false))
      child.once('spawn', () => {
        child.unref()
        resolve(true)
      })
    } catch {
      resolve(false)
    }
  })
}

/**
 * Full uninstall: macOS has no hook when an app is trashed, so the cleanup
 * the OS can't do lives here — wipe all data, trash the bundle, quit.
 *
 * Windows can't trash the folder of a running app (its files are in use), and
 * doing so would orphan the shortcuts and the "Apps" entry anyway — so there
 * the data is wiped here and the real uninstaller removes the app itself.
 */
async function uninstall(win: BrowserWindow | null): Promise<void> {
  const libRoot = library.location()
  const userData = app.getPath('userData')
  const windowsUninstaller = windowsUninstallerPath()
  const options = {
    type: 'warning' as const,
    buttons: ['Cancel', 'Delete Everything'],
    defaultId: 0,
    cancelId: 0,
    message: 'Uninstall Grimoire?',
    detail:
      'This permanently deletes:\n' +
      `• your library — ${libRoot}\n` +
      '• settings, usage history, and caches\n' +
      (windowsUninstaller
        ? '• the app itself (removed by the Windows uninstaller)\n\n'
        : '• the app itself (moved to Trash)\n\n') +
      'This cannot be undone. Tip: use "Export all" first if you might want your library back.'
  }
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options)
  if (response !== 1) return

  ptys.killAll()
  // Data first (library may live outside userData if a custom folder was chosen).
  // On Windows some userData files stay locked while the app runs; whatever is
  // left, the uninstaller deletes once Grimoire has exited.
  await rm(libRoot, { recursive: true, force: true }).catch(() => undefined)
  await rm(userData, { recursive: true, force: true }).catch(() => undefined)
  if (windowsUninstaller) {
    if (!(await startWindowsUninstaller(windowsUninstaller))) {
      await dialog.showMessageBox({
        type: 'error',
        message: "Couldn't start the Windows uninstaller",
        detail:
          'Your data has been deleted. To remove the app itself, open Windows Settings → Apps, ' +
          'select Grimoire, and choose Uninstall.'
      })
    }
    app.quit()
    return
  }
  if (process.platform === 'darwin') {
    const name = app.getName()
    await rm(join(homedir(), 'Library', 'Caches', name), { recursive: true, force: true }).catch(
      () => undefined
    )
    await rm(join(homedir(), 'Library', 'Saved Application State', 'dev.abdullah.grimoire.savedState'), {
      recursive: true,
      force: true
    }).catch(() => undefined)
  }
  // The bundle last — only when packaged (in dev there is no bundle to trash).
  if (app.isPackaged) {
    const bundle =
      process.platform === 'darwin'
        ? join(dirname(app.getPath('exe')), '..', '..') // …/Grimoire.app
        : dirname(app.getPath('exe'))
    await shell.trashItem(bundle).catch(() => undefined)
  }
  app.quit()
}

/**
 * Minimal application menu: keeps clipboard/quit working (macOS requires the
 * roles for Cmd+C/V), drops Reload/DevTools in production, and deliberately
 * omits the Close Window role — Cmd+W is the renderer's close-tab shortcut.
 *
 * Packaged Windows gets no menu at all. There an application menu is drawn as
 * a bar across the top of the window, and every item in it is inert: Chromium
 * handles Ctrl+C/V/X/A/Z natively in text fields, the terminal consumes those
 * keys before a menu accelerator could fire, and zoom/front are macOS-only.
 * The bar would be pure clutter. Dev builds keep it for View → Reload/DevTools.
 */
function buildMenu(): void {
  if (process.platform === 'win32' && app.isPackaged) {
    Menu.setApplicationMenu(null)
    return
  }
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    { role: 'editMenu' },
    ...(!app.isPackaged ? [{ role: 'viewMenu' } as MenuItemConstructorOptions] : []),
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'togglefullscreen' },
        { role: 'front' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    // "Open in Grimoire" from File Explorer while Grimoire is running.
    const dir = existingDirOrEmpty(openFolderFromArgv(argv))
    if (dir) pendingOpenFolder = dir
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      if (dir) win.webContents.send(IPC.OpenFolder)
    } else if (startupDone) {
      // Before startup finishes (e.g. the first-run library dialog is still
      // open) there are no IPC handlers yet; that window is coming anyway.
      void createWindow()
    }
  })

  // ADR 0003: offline-only — the renderer never navigates and never opens
  // windows. Same-URL navigation is a reload (the crash screen's only recovery
  // path) and stays allowed.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event, url) => {
      if (url !== contents.getURL()) event.preventDefault()
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  /**
   * The library lives wherever the user chose on first run. Existing
   * installations (data already in the default spot) are never asked.
   */
  async function chooseLibraryRoot(): Promise<string> {
    const saved = await config.getLibraryRoot()
    if (saved) return saved
    const defaultRoot = join(app.getPath('userData'), 'library')
    let root = defaultRoot
    if (!existsSync(defaultRoot)) {
      const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: ['Use default location', 'Choose folder…'],
        defaultId: 0,
        cancelId: 0,
        title: 'Grimoire',
        message: 'Where should Grimoire keep your library?',
        detail:
          'Snippets, runbooks, and connections are saved as plain JSON files you can back up or share.\n\n' +
          `Default: ${defaultRoot}`
      })
      if (response === 1) {
        const picked = await dialog.showOpenDialog({
          title: 'Choose library folder',
          properties: ['openDirectory', 'createDirectory']
        })
        if (!picked.canceled && picked.filePaths[0]) root = picked.filePaths[0]
      }
    }
    await config.setLibraryRoot(root)
    return root
  }

  void app.whenReady().then(async () => {
    // The renderer needs no browser permissions except local desktop notifications
    // (gap 3: alert when a background tab rings the bell). Everything else denied.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
      callback(permission === 'notifications')
    )
    const libraryRoot = await chooseLibraryRoot()
    library.initLibrary(libraryRoot)
    library.setAppVersion(app.getVersion())

    // Push fs.watch notifications to all trusted renderer windows (gap 26)
    library.onLibraryChanged(() => {
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send(IPC.LibraryChanged)
      }
    })

    // Loaded before any window can ask for a pty: the default shell for new
    // tabs comes from settings (pty.listShells reads them synchronously).
    await settings.getSettings().catch(() => undefined)
    buildMenu()
    registerIpc()
    startupDone = true
    void createWindow()

    // Gap 5: global summon hotkey — show/hide the window (quake-style toggle).
    // Re-register whenever settings change; unregister on quit.
    let registeredSummonKey = ''
    function registerSummonHotkey(accelerator: string): void {
      if (registeredSummonKey) {
        try { globalShortcut.unregister(registeredSummonKey) } catch { /* ignore */ }
        registeredSummonKey = ''
      }
      if (!accelerator) return
      try {
        const ok = globalShortcut.register(accelerator, () => {
          const win = BrowserWindow.getAllWindows()[0]
          if (!win) return
          if (win.isFocused()) {
            win.hide()
          } else {
            if (win.isMinimized()) win.restore()
            win.show()
            win.focus()
          }
        })
        if (ok) registeredSummonKey = accelerator
      } catch {
        // Accelerator parse error — silently ignore
      }
    }

    // Load initial hotkey from settings
    settings.getSettings().then((s) => {
      registerSummonHotkey(s.summonHotkey)
    }).catch(() => undefined)

    // Re-register when settings are updated: hook into the existing SettingsSet handle
    // by listening on the ipcMain invoke channel (prefixed by Electron internally).
    // The cleaner approach: extend SettingsSet handler to notify us.
    settings.onSettingsChanged(() => {
      settings.getSettings().then((s) => {
        registerSummonHotkey(s.summonHotkey)
      }).catch(() => undefined)
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('will-quit', () => {
    ptys.killAll()
    globalShortcut.unregisterAll()
  })
}
