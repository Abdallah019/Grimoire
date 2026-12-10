import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rename, stat, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { dialog, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import type { Connection, ItemValues, LibraryItemMap, LibraryKind, Placeholder, RunbookStep } from '../shared/types'
import { atomicWrite, retryWhileLocked } from './jsonStore'
import * as values from './values'

const KINDS: readonly string[] = ['snippets', 'runbooks', 'connections']
// Ids become file names; restricting the alphabet prevents path traversal.
const ID_PATTERN = /^[A-Za-z0-9-]+$/
// Library items are small JSON files; bundles hold a whole library.
const MAX_BUNDLE_BYTES = 20_000_000
// Rolling backup limits
const MAX_BACKUPS = 50
const BACKUP_TTL_MS = 14 * 24 * 60 * 60 * 1000 // 14 days
// Trash auto-purge
const TRASH_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
// Debounce window after an app write during which fs.watch events are suppressed
const OWN_WRITE_SUPPRESS_MS = 1000

/** Current schema version stamped into export bundles (gap 35). */
export const SCHEMA_VERSION = 1

// Chosen on first run (or defaulted); set before any IPC handler can fire.
let libraryRoot: string | null = null

// Track mtime of loaded items for conflict detection (gap 32): key = "<kind>/<id>"
const loadedMtimes = new Map<string, number>()

// Timestamp of the last app-initiated write; suppresses spurious fs.watch events.
let lastOwnWriteAt = 0

// fs.watch handle so we can close it on re-init (gap 26)
let watcher: ReturnType<typeof import('node:fs').watch> | null = null

// Callbacks registered by main/index.ts so library can push events to the renderer (gap 26).
type ChangeListener = () => void
const changeListeners = new Set<ChangeListener>()

export function onLibraryChanged(cb: ChangeListener): () => void {
  changeListeners.add(cb)
  return () => changeListeners.delete(cb)
}

function notifyChanged(): void {
  for (const cb of changeListeners) cb()
}

export function initLibrary(root: string): void {
  libraryRoot = root
  loadedMtimes.clear()
  startWatcher()
}

// ---- fs.watch (gap 26) ----

function startWatcher(): void {
  if (watcher) {
    try { watcher.close() } catch { /* ignore */ }
    watcher = null
  }
  if (!libraryRoot) return
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { watch } = require('node:fs') as typeof import('node:fs')
    watcher = watch(libraryRoot, { recursive: true }, () => {
      // Ignore events caused by our own atomic writes
      if (Date.now() - lastOwnWriteAt < OWN_WRITE_SUPPRESS_MS) return
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        notifyChanged()
      }, 300)
    })
    // Do not crash if the watcher errors (e.g. network share)
    watcher.on('error', () => {
      watcher = null
    })
  } catch {
    // fs.watch unavailable — silently skip
  }
}

// ---- Path helpers ----

function dirFor(kind: LibraryKind): string {
  if (!KINDS.includes(kind)) throw new Error(`Unknown library kind: ${String(kind)}`)
  if (!libraryRoot) throw new Error('Library not initialized')
  return join(libraryRoot, kind)
}

function backupsDir(): string {
  if (!libraryRoot) throw new Error('Library not initialized')
  return join(libraryRoot, '.backups')
}

function trashDir(): string {
  if (!libraryRoot) throw new Error('Library not initialized')
  return join(libraryRoot, '.trash')
}

function assertValidId(id: string): void {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new Error(`Invalid library item id: ${String(id)}`)
  }
}

const isOptionalString = (v: unknown): boolean => v === undefined || typeof v === 'string'

/**
 * Structural validation for anything not written by this code path: imported
 * files, hand-edited files (ADR 0003 invites editing), and renderer payloads.
 */
function isValidShape(kind: LibraryKind, item: unknown): item is LibraryItemMap[LibraryKind] {
  if (typeof item !== 'object' || item === null) return false
  const obj = item as Record<string, unknown>
  if (typeof obj.name !== 'string' || !obj.name) return false
  if (!isOptionalString(obj.folder)) return false
  if (kind === 'connections') return typeof obj.host === 'string' && !!(obj.host as string).trim()
  if (!isOptionalString(obj.description)) return false
  if (kind === 'snippets') return typeof obj.command === 'string'
  // runbooks: every step must be an object with a string title; id/note/command optional strings
  if (!Array.isArray(obj.steps)) return false
  return obj.steps.every(
    (s) =>
      typeof s === 'object' &&
      s !== null &&
      typeof (s as RunbookStep).title === 'string' &&
      isOptionalString((s as RunbookStep).id) &&
      isOptionalString((s as RunbookStep).note) &&
      isOptionalString((s as RunbookStep).command)
  )
}

/**
 * Repair the gaps validation tolerates: missing step ids (React keys and the
 * runbook checklist need them) and malformed placeholders arrays.
 */
function normalize<K extends LibraryKind>(kind: K, item: LibraryItemMap[K]): LibraryItemMap[K] {
  if (kind === 'snippets' || kind === 'runbooks') {
    const withPh = item as { placeholders?: unknown }
    const raw = Array.isArray(withPh.placeholders) ? withPh.placeholders : []
    withPh.placeholders = raw.filter(
      (p): p is Placeholder =>
        typeof p === 'object' && p !== null && typeof (p as Placeholder).key === 'string'
    )
  }
  if (kind === 'runbooks') {
    const runbook = item as LibraryItemMap['runbooks']
    for (const step of runbook.steps) {
      if (!step.id || typeof step.id !== 'string') step.id = randomUUID()
    }
  }
  return item
}

// ---- Skipped-file tracking (gap 34) ----

export interface SkippedFile {
  kind: LibraryKind
  filename: string
  reason: 'parse-error' | 'invalid-shape' | 'invalid-id'
}

let lastSkippedFiles: SkippedFile[] = []

export function getSkippedFiles(): SkippedFile[] {
  return lastSkippedFiles
}

// ---- list() ----

export async function list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]> {
  const dir = dirFor(kind)
  await mkdir(dir, { recursive: true })
  const items: LibraryItemMap[K][] = []
  const skipped: SkippedFile[] = []

  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json')) continue
    const filePath = join(dir, name)
    let parsed: LibraryItemMap[K]
    try {
      const raw: unknown = JSON.parse(await readFile(filePath, 'utf8'))
      if (!isValidShape(kind, raw)) {
        skipped.push({ kind, filename: name, reason: 'invalid-shape' })
        continue
      }
      parsed = raw as LibraryItemMap[K]
    } catch {
      skipped.push({ kind, filename: name, reason: 'parse-error' })
      continue
    }
    // The file name is canonical — a renamed/copied file keeps working and
    // delete/save target the file the item actually came from.
    const stem = name.slice(0, -'.json'.length)
    if (ID_PATTERN.test(stem)) {
      parsed.id = stem
    } else if (!parsed.id || !ID_PATTERN.test(parsed.id)) {
      skipped.push({ kind, filename: name, reason: 'invalid-id' })
      continue
    }

    // Record mtime for conflict detection (gap 32)
    try {
      const s = await stat(filePath)
      loadedMtimes.set(`${kind}/${parsed.id}`, s.mtimeMs)
    } catch {
      // non-fatal
    }

    items.push(normalize(kind, parsed))
  }

  // Replace skipped entries for this kind
  lastSkippedFiles = [
    ...lastSkippedFiles.filter((f) => f.kind !== kind),
    ...skipped
  ]

  return items
}

// ---- Backup helpers (gap 27) ----

export interface BackupEntry {
  /** Unique id used when calling restore */
  backupId: string
  kind: LibraryKind
  itemId: string
  /** Original item name, read from the snapshot */
  itemName: string
  timestamp: number
}

async function snapshotToBackup(kind: LibraryKind, id: string, content: string): Promise<void> {
  const dir = join(backupsDir(), kind)
  await mkdir(dir, { recursive: true })
  const ts = Date.now()
  const backupId = `${id}-${ts}`
  await atomicWrite(join(dir, `${backupId}.json`), content)
  await pruneBackups(kind)
}

async function pruneBackups(kind: LibraryKind): Promise<void> {
  const dir = join(backupsDir(), kind)
  let names: string[]
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json'))
  } catch {
    return
  }

  const now = Date.now()
  names.sort()

  // Remove entries older than TTL
  for (const name of names) {
    const parts = name.replace('.json', '').split('-')
    const ts = parseInt(parts[parts.length - 1], 10)
    if (now - ts > BACKUP_TTL_MS) {
      await unlink(join(dir, name)).catch(() => undefined)
    }
  }

  // Cap total backups across all kinds
  let allPaths: string[] = []
  try {
    const allDirs = await readdir(backupsDir())
    for (const d of allDirs) {
      if (!KINDS.includes(d)) continue
      const sub = join(backupsDir(), d)
      const files = (await readdir(sub)).filter((n) => n.endsWith('.json'))
      allPaths.push(...files.map((f) => join(sub, f)))
    }
  } catch {
    return
  }
  // Evict by AGE (trailing -<timestamp> in the filename), not lexicographically
  // by path — otherwise the cap could delete a newer backup of an early-id item
  // while keeping older backups of a later-id item.
  const tsOf = (p: string): number => {
    const stem = p.slice(p.lastIndexOf('/') + 1).replace('.json', '')
    return parseInt(stem.slice(stem.lastIndexOf('-') + 1), 10) || 0
  }
  allPaths.sort((a, b) => tsOf(a) - tsOf(b)) // oldest first
  const excess = allPaths.length - MAX_BACKUPS
  for (let i = 0; i < excess; i++) {
    await unlink(allPaths[i]).catch(() => undefined)
  }
}

export async function listBackups(): Promise<BackupEntry[]> {
  const entries: BackupEntry[] = []
  let kindDirs: string[]
  try {
    kindDirs = await readdir(backupsDir())
  } catch {
    return entries
  }

  for (const kindDir of kindDirs) {
    if (!KINDS.includes(kindDir)) continue
    const kind = kindDir as LibraryKind
    const dir = join(backupsDir(), kind)
    let files: string[]
    try {
      files = (await readdir(dir)).filter((n) => n.endsWith('.json'))
    } catch {
      continue
    }
    for (const file of files) {
      try {
        const content = await readFile(join(dir, file), 'utf8')
        const parsed = JSON.parse(content) as Record<string, unknown>
        const stem = file.slice(0, -'.json'.length)
        // stem = "<itemId>-<timestamp>" where timestamp is the last hyphen-segment
        const parts = stem.split('-')
        const ts = parseInt(parts[parts.length - 1], 10)
        const itemId = parts.slice(0, -1).join('-')
        entries.push({
          backupId: stem,
          kind,
          itemId,
          itemName: typeof parsed.name === 'string' ? parsed.name : itemId,
          timestamp: ts
        })
      } catch {
        // unparseable backup — skip
      }
    }
  }

  entries.sort((a, b) => b.timestamp - a.timestamp)
  return entries
}

export async function restoreBackup(backupId: string): Promise<void> {
  let kindDirs: string[]
  try {
    kindDirs = await readdir(backupsDir())
  } catch {
    throw new Error('No backups found')
  }

  for (const kindDir of kindDirs) {
    if (!KINDS.includes(kindDir)) continue
    const kind = kindDir as LibraryKind
    const backupPath = join(backupsDir(), kind, `${backupId}.json`)
    try {
      const content = await readFile(backupPath, 'utf8')
      const parsed = JSON.parse(content) as Record<string, unknown>
      if (!isValidShape(kind, parsed)) throw new Error('Backup content is invalid')
      const parts = backupId.split('-')
      const itemId = parts.slice(0, -1).join('-')
      if (ID_PATTERN.test(itemId)) parsed.id = itemId
      // Narrowed through isValidShape; cast required because kind is a runtime variable
      await save(kind, parsed as LibraryItemMap[typeof kind])
      return
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw err
    }
  }
  throw new Error(`Backup not found: ${backupId}`)
}

// ---- Trash helpers (gap 31) ----

export interface TrashEntry {
  trashId: string
  kind: LibraryKind
  itemId: string
  itemName: string
  deletedAt: number
}

async function moveToTrash(kind: LibraryKind, id: string, content: string): Promise<void> {
  const dir = join(trashDir(), kind)
  await mkdir(dir, { recursive: true })
  const trashId = `${id}-${Date.now()}`
  await atomicWrite(join(dir, `${trashId}.json`), content)
  await purgeOldTrash()
}

async function purgeOldTrash(): Promise<void> {
  const now = Date.now()
  let kindDirs: string[]
  try {
    kindDirs = await readdir(trashDir())
  } catch {
    return
  }
  for (const kindDir of kindDirs) {
    if (!KINDS.includes(kindDir)) continue
    const dir = join(trashDir(), kindDir)
    let files: string[]
    try {
      files = (await readdir(dir)).filter((n) => n.endsWith('.json'))
    } catch {
      continue
    }
    for (const file of files) {
      const parts = file.replace('.json', '').split('-')
      const ts = parseInt(parts[parts.length - 1], 10)
      if (now - ts > TRASH_TTL_MS) {
        await unlink(join(dir, file)).catch(() => undefined)
      }
    }
  }
}

export async function listTrash(): Promise<TrashEntry[]> {
  const entries: TrashEntry[] = []
  let kindDirs: string[]
  try {
    kindDirs = await readdir(trashDir())
  } catch {
    return entries
  }

  for (const kindDir of kindDirs) {
    if (!KINDS.includes(kindDir)) continue
    const kind = kindDir as LibraryKind
    const dir = join(trashDir(), kind)
    let files: string[]
    try {
      files = (await readdir(dir)).filter((n) => n.endsWith('.json'))
    } catch {
      continue
    }
    for (const file of files) {
      try {
        const content = await readFile(join(dir, file), 'utf8')
        const parsed = JSON.parse(content) as Record<string, unknown>
        const stem = file.slice(0, -'.json'.length)
        const parts = stem.split('-')
        const ts = parseInt(parts[parts.length - 1], 10)
        const itemId = parts.slice(0, -1).join('-')
        entries.push({
          trashId: stem,
          kind,
          itemId,
          itemName: typeof parsed.name === 'string' ? parsed.name : itemId,
          deletedAt: ts
        })
      } catch {
        // unparseable trash entry — skip
      }
    }
  }

  entries.sort((a, b) => b.deletedAt - a.deletedAt)
  return entries
}

export async function restoreFromTrash(trashId: string): Promise<void> {
  let kindDirs: string[]
  try {
    kindDirs = await readdir(trashDir())
  } catch {
    throw new Error('Trash is empty')
  }

  for (const kindDir of kindDirs) {
    if (!KINDS.includes(kindDir)) continue
    const kind = kindDir as LibraryKind
    const trashPath = join(trashDir(), kind, `${trashId}.json`)
    try {
      const content = await readFile(trashPath, 'utf8')
      const parsed = JSON.parse(content) as Record<string, unknown>
      if (!isValidShape(kind, parsed)) throw new Error('Trash entry is invalid')
      const parts = trashId.split('-')
      const itemId = parts.slice(0, -1).join('-')
      if (ID_PATTERN.test(itemId)) parsed.id = itemId
      // Narrowed through isValidShape; cast required because kind is a runtime variable
      await save(kind, parsed as LibraryItemMap[typeof kind])
      await unlink(trashPath).catch(() => undefined)
      return
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw err
    }
  }
  throw new Error(`Trash entry not found: ${trashId}`)
}

// ---- SaveConflict (gap 32) ----

export interface SaveConflict {
  conflict: true
  kind: LibraryKind
  id: string
}

// ---- save() ----

export async function save<K extends LibraryKind>(
  kind: K,
  item: LibraryItemMap[K]
): Promise<LibraryItemMap[K] | SaveConflict> {
  const dir = dirFor(kind)
  if (!isValidShape(kind, item)) throw new Error(`Invalid ${kind} item`)
  if (!item.id) item.id = randomUUID()
  assertValidId(item.id)
  normalize(kind, item)

  const filePath = join(dir, `${item.id}.json`)

  // Conflict detection (gap 32): on-disk mtime newer than what we loaded → conflict
  const knownMtime = loadedMtimes.get(`${kind}/${item.id}`)
  if (knownMtime !== undefined) {
    try {
      const s = await stat(filePath)
      if (s.mtimeMs > knownMtime + 500) {
        // +500ms tolerance for filesystem resolution
        return { conflict: true, kind, id: item.id }
      }
    } catch {
      // file doesn't exist yet — not a conflict
    }
  }

  // Snapshot prior content to backup before overwriting (gap 27)
  try {
    const prior = await readFile(filePath, 'utf8')
    await snapshotToBackup(kind, item.id, prior)
  } catch {
    // file didn't exist yet (new item) — no backup needed
  }

  lastOwnWriteAt = Date.now()
  await atomicWrite(filePath, JSON.stringify(item, null, 2) + '\n')

  // Update mtime cache
  try {
    const s = await stat(filePath)
    loadedMtimes.set(`${kind}/${item.id}`, s.mtimeMs)
  } catch {
    // non-fatal
  }

  return item
}

// ---- remove() → trash (gap 31) ----

export async function remove(kind: LibraryKind, id: string): Promise<void> {
  const dir = dirFor(kind)
  assertValidId(id)
  const filePath = join(dir, `${id}.json`)

  try {
    const content = await readFile(filePath, 'utf8')
    lastOwnWriteAt = Date.now()
    await moveToTrash(kind, id, content)
    // Windows may briefly hold the file open (antivirus, indexer) — retry.
    await retryWhileLocked(() => unlink(filePath))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
  loadedMtimes.delete(`${kind}/${id}`)
}

// ---- location + reveal ----

/** Absolute path of the library folder (shown in Settings). */
export function location(): string {
  if (!libraryRoot) throw new Error('Library not initialized')
  return libraryRoot
}

export async function revealLocation(): Promise<void> {
  const dir = location()
  await mkdir(dir, { recursive: true })
  await shell.openPath(dir)
}

// ---- Change library location (gap 30) ----

export async function pickAndChangeLocation(win: BrowserWindow | null): Promise<string> {
  const options = {
    title: 'Choose new library folder',
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return ''

  const newRoot = result.filePaths[0]
  if (newRoot === libraryRoot) return newRoot

  await changeLibraryLocation(newRoot)
  return newRoot
}

export async function changeLibraryLocation(newRoot: string): Promise<void> {
  if (!libraryRoot) throw new Error('Library not initialized')
  const oldRoot = libraryRoot

  // Copy existing library files to the new location. If ANY file fails to copy,
  // abort BEFORE switching — never point the app at an incomplete library.
  for (const kind of KINDS) {
    const src = join(oldRoot, kind)
    const dst = join(newRoot, kind)
    await mkdir(dst, { recursive: true })
    let files: string[]
    try {
      files = (await readdir(src)).filter((n) => n.endsWith('.json'))
    } catch {
      continue
    }
    for (const file of files) {
      // Throws on failure → IPC rejects, the renderer keeps the old location.
      await copyFile(join(src, file), join(dst, file))
    }
  }

  // Best-effort move of .backups and .trash (non-fatal if they don't move).
  for (const dotDir of ['.backups', '.trash']) {
    try {
      await rename(join(oldRoot, dotDir), join(newRoot, dotDir))
    } catch {
      // ignore: may not exist or cross-device move
    }
  }

  // Re-init only after all item files copied successfully.
  initLibrary(newRoot)
}

// ---- Export helpers (gaps 35, 43) ----

/** App version set from main/index.ts after app.whenReady() (gap 35). */
let _appVersion = '0.0.0'
export function setAppVersion(v: string): void {
  _appVersion = v
}

interface LibraryBundle {
  schemaVersion?: number
  appVersion?: string
  snippets?: unknown[]
  runbooks?: unknown[]
  connections?: unknown[]
  /** Last-used placeholder values, so they travel between machines (gap 33). */
  values?: Record<string, ItemValues>
}

function isBundle(parsed: unknown): parsed is LibraryBundle {
  if (typeof parsed !== 'object' || parsed === null) return false
  const b = parsed as LibraryBundle
  return Array.isArray(b.snippets) || Array.isArray(b.runbooks) || Array.isArray(b.connections)
}

/** Export the entire library as one human-readable bundle file. */
export async function exportAll(win: BrowserWindow | null): Promise<'saved' | 'canceled'> {
  const bundle = {
    schemaVersion: SCHEMA_VERSION,
    appVersion: _appVersion,
    snippets: await list('snippets'),
    runbooks: await list('runbooks'),
    connections: await list('connections'),
    // Non-secret last-used values travel too (secrets live in the keychain).
    values: await values.getAll()
  }
  const options = {
    defaultPath: 'grimoire-library.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'
  lastOwnWriteAt = Date.now()
  await atomicWrite(result.filePath, JSON.stringify(bundle, null, 2) + '\n')
  return 'saved'
}

/** Export a single item to a file (gap 43). */
export async function exportItem(
  win: BrowserWindow | null,
  kind: LibraryKind,
  id: string
): Promise<'saved' | 'canceled'> {
  assertValidId(id)
  const items = await list(kind)
  const item = items.find((i) => i.id === id)
  if (!item) throw new Error(`Item not found: ${id}`)

  const safeName = item.name.replace(/[^A-Za-z0-9_-]/g, '_')
  const options = {
    defaultPath: `grimoire-${kind.slice(0, -1)}-${safeName}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'

  const payload = { schemaVersion: SCHEMA_VERSION, appVersion: _appVersion, ...item }
  lastOwnWriteAt = Date.now()
  await atomicWrite(result.filePath, JSON.stringify(payload, null, 2) + '\n')
  return 'saved'
}

/** Export all items in a folder (gap 43). */
export async function exportFolder(
  win: BrowserWindow | null,
  kind: LibraryKind,
  folder: string
): Promise<'saved' | 'canceled'> {
  const items = (await list(kind)).filter((i) => i.folder === folder)
  if (items.length === 0) throw new Error(`No items in folder: ${folder}`)

  const bundle = {
    schemaVersion: SCHEMA_VERSION,
    appVersion: _appVersion,
    [kind]: items
  }
  const safeName = folder.replace(/[^A-Za-z0-9_-]/g, '_')
  const options = {
    defaultPath: `grimoire-folder-${safeName}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'

  lastOwnWriteAt = Date.now()
  await atomicWrite(result.filePath, JSON.stringify(bundle, null, 2) + '\n')
  return 'saved'
}

/**
 * Export a chosen set of items (by id, per kind) as one bundle file — the
 * Settings export picker passes whichever folders the user ticked, resolved to
 * ids. Only the placeholder values belonging to the exported items travel along.
 * Returns 'empty' when nothing was selected, so the renderer can stay silent.
 */
export async function exportSelection(
  win: BrowserWindow | null,
  ids: { snippets: string[]; runbooks: string[]; connections: string[] }
): Promise<'saved' | 'canceled' | 'empty'> {
  const want = {
    snippets: new Set(ids.snippets ?? []),
    runbooks: new Set(ids.runbooks ?? []),
    connections: new Set(ids.connections ?? [])
  }
  const snippets = (await list('snippets')).filter((i) => want.snippets.has(i.id))
  const runbooks = (await list('runbooks')).filter((i) => want.runbooks.has(i.id))
  const connections = (await list('connections')).filter((i) => want.connections.has(i.id))
  if (snippets.length + runbooks.length + connections.length === 0) return 'empty'

  // Carry only the values of the exported items (secrets stay in the keychain).
  const keep = new Set([...snippets, ...runbooks, ...connections].map((i) => i.id))
  const allValues = await values.getAll()
  const selectedValues: Record<string, ItemValues> = {}
  for (const [id, v] of Object.entries(allValues)) if (keep.has(id)) selectedValues[id] = v

  const bundle = {
    schemaVersion: SCHEMA_VERSION,
    appVersion: _appVersion,
    snippets,
    runbooks,
    connections,
    values: selectedValues
  }
  const options = {
    defaultPath: 'grimoire-library.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'
  lastOwnWriteAt = Date.now()
  await atomicWrite(result.filePath, JSON.stringify(bundle, null, 2) + '\n')
  return 'saved'
}

// ---- Import (merge-aware, gap 28) ----

/**
 * Merge-aware import: if the incoming item's id matches an existing item,
 * UPDATE it in place rather than duplicate. Only assign a fresh id when the
 * incoming id is absent or invalid. Makes export→import round-trip idempotent.
 */
async function importOne(kind: LibraryKind, raw: unknown, existing: Set<string>): Promise<boolean> {
  if (!isValidShape(kind, raw)) return false
  const item = raw as LibraryItemMap[LibraryKind]

  if (!item.id || !ID_PATTERN.test(item.id)) {
    // No valid id → assign a fresh one
    item.id = randomUUID()
  }
  // Existing id → overwrite in place (merge semantics); new id → insert
  const result = await save(kind, item)
  if ('conflict' in result) {
    // On conflict during import, force-save: update mtime cache to current and retry
    loadedMtimes.delete(`${kind}/${item.id}`)
    await save(kind, item)
  }
  existing.add(item.id)
  return true
}

/** A single exported item declares its kind by shape. */
function inferKind(raw: unknown): LibraryKind | null {
  if (typeof raw !== 'object' || raw === null) return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.command === 'string') return 'snippets'
  if (Array.isArray(obj.steps)) return 'runbooks'
  if (typeof obj.host === 'string') return 'connections'
  return null
}

export async function importItems(win: BrowserWindow | null): Promise<number> {
  const options = {
    properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled) return 0

  const existingByKind = {
    snippets: new Set((await list('snippets')).map((i) => i.id)),
    runbooks: new Set((await list('runbooks')).map((i) => i.id)),
    connections: new Set((await list('connections')).map((i) => i.id))
  }
  let imported = 0
  for (const path of result.filePaths) {
    try {
      if ((await stat(path)).size > MAX_BUNDLE_BYTES) continue
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))

      // Schema version warning (gap 35): non-blocking
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'schemaVersion' in (parsed as object)
      ) {
        const sv = (parsed as Record<string, unknown>).schemaVersion
        if (typeof sv === 'number' && sv > SCHEMA_VERSION) {
          console.warn(
            `[library] Importing bundle from newer schemaVersion ${sv} ` +
              `(app supports ${SCHEMA_VERSION}). Some fields may be ignored.`
          )
        }
      }

      if (isBundle(parsed)) {
        for (const k of ['snippets', 'runbooks', 'connections'] as const) {
          for (const raw of parsed[k] ?? []) {
            if (await importOne(k, raw, existingByKind[k])) imported++
          }
        }
        // Carry over last-used placeholder values when present (gap 33).
        if (parsed.values) await values.importAll(parsed.values)
      } else {
        const kind = inferKind(parsed)
        if (kind && (await importOne(kind, parsed, existingByKind[kind]))) imported++
      }
    } catch {
      // unreadable or unparseable file — skip
    }
  }
  return imported
}

/**
 * Import hosts from ~/.ssh/config as Connections (gap 17). Each non-wildcard
 * `Host` alias becomes a connection whose host is the alias (ssh resolves it
 * via the config). Existing connections with the same host are skipped.
 */
export async function importSshConfig(): Promise<number> {
  let text: string
  try {
    text = await readFile(join(homedir(), '.ssh', 'config'), 'utf8')
  } catch {
    return 0
  }
  const existingHosts = new Set((await list('connections')).map((c) => c.host))
  let imported = 0
  let pendingHostName: string | undefined

  // Each "Host x" line opens a block; HostName (if any) is a useful folder hint.
  const aliases: Array<{ alias: string }> = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const hostMatch = trimmed.match(/^Host\s+(.+)$/i)
    if (hostMatch) {
      for (const alias of hostMatch[1].split(/\s+/)) {
        if (alias && !alias.includes('*') && !alias.includes('?')) aliases.push({ alias })
      }
      pendingHostName = undefined
    }
  }

  for (const { alias } of aliases) {
    if (existingHosts.has(alias)) continue
    const conn: Connection = { id: '', name: alias, host: alias, folder: 'SSH config' }
    await save('connections', conn)
    existingHosts.add(alias)
    imported++
  }
  void pendingHostName
  return imported
}

/** Open a file picker and return the chosen path (for building scp commands). */
export async function pickFile(win: BrowserWindow | null): Promise<string> {
  const options = { properties: ['openFile'] as Array<'openFile'> }
  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? '' : (result.filePaths[0] ?? '')
}
