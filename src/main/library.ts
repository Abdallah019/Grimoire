import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { app, dialog, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import type { LibraryItemMap, LibraryKind, Placeholder, RunbookStep } from '../shared/types'
import { atomicWrite } from './jsonStore'

const KINDS: readonly string[] = ['snippets', 'runbooks', 'connections']
// Ids become file names; restricting the alphabet prevents path traversal.
const ID_PATTERN = /^[A-Za-z0-9-]+$/
// Library items are small JSON files; bundles hold a whole library.
const MAX_BUNDLE_BYTES = 20_000_000

function dirFor(kind: LibraryKind): string {
  if (!KINDS.includes(kind)) throw new Error(`Unknown library kind: ${String(kind)}`)
  return join(app.getPath('userData'), 'library', kind)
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

export async function list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]> {
  const dir = dirFor(kind)
  await mkdir(dir, { recursive: true })
  const items: LibraryItemMap[K][] = []
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json')) continue
    try {
      const parsed = JSON.parse(await readFile(join(dir, name), 'utf8')) as LibraryItemMap[K]
      // Skip files that would crash the renderer (hand-edited, ADR 0003).
      if (!isValidShape(kind, parsed)) continue
      // The file name is canonical — a renamed/copied file keeps working and
      // delete/save target the file the item actually came from.
      const stem = name.slice(0, -'.json'.length)
      if (ID_PATTERN.test(stem)) parsed.id = stem
      else if (!parsed.id || !ID_PATTERN.test(parsed.id)) continue
      items.push(normalize(kind, parsed))
    } catch {
      // unreadable or unparseable — skip
    }
  }
  return items
}

export async function save<K extends LibraryKind>(
  kind: K,
  item: LibraryItemMap[K]
): Promise<LibraryItemMap[K]> {
  const dir = dirFor(kind)
  if (!isValidShape(kind, item)) throw new Error(`Invalid ${kind} item`)
  if (!item.id) item.id = randomUUID()
  assertValidId(item.id)
  normalize(kind, item)
  // Atomic: a crash mid-write must never corrupt the user's library (ADR 0003).
  await atomicWrite(join(dir, `${item.id}.json`), JSON.stringify(item, null, 2) + '\n')
  return item
}

export async function remove(kind: LibraryKind, id: string): Promise<void> {
  const dir = dirFor(kind)
  assertValidId(id)
  try {
    await unlink(join(dir, `${id}.json`))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
}

export async function exportItem(
  kind: LibraryKind,
  id: string,
  win: BrowserWindow | null
): Promise<'saved' | 'canceled'> {
  const dir = dirFor(kind)
  assertValidId(id)
  const raw = await readFile(join(dir, `${id}.json`), 'utf8')
  const item = JSON.parse(raw) as { name?: string }
  const safeName = (item.name || id).replace(/[^\w. -]/g, '_')
  const options = {
    defaultPath: `${safeName}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'
  await atomicWrite(result.filePath, raw)
  return 'saved'
}

/** Absolute path of the library folder (shown in Settings). */
export function location(): string {
  return join(app.getPath('userData'), 'library')
}

export async function revealLocation(): Promise<void> {
  const dir = location()
  await mkdir(dir, { recursive: true })
  await shell.openPath(dir)
}

interface LibraryBundle {
  snippets?: unknown[]
  runbooks?: unknown[]
  connections?: unknown[]
}

function isBundle(parsed: unknown): parsed is LibraryBundle {
  if (typeof parsed !== 'object' || parsed === null) return false
  const b = parsed as LibraryBundle
  return Array.isArray(b.snippets) || Array.isArray(b.runbooks) || Array.isArray(b.connections)
}

/** Export the entire library as one human-readable bundle file. */
export async function exportAll(win: BrowserWindow | null): Promise<'saved' | 'canceled'> {
  const bundle = {
    snippets: await list('snippets'),
    runbooks: await list('runbooks'),
    connections: await list('connections')
  }
  const options = {
    defaultPath: 'grimoire-library.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return 'canceled'
  await atomicWrite(result.filePath, JSON.stringify(bundle, null, 2) + '\n')
  return 'saved'
}

async function importOne(kind: LibraryKind, raw: unknown, existing: Set<string>): Promise<boolean> {
  if (!isValidShape(kind, raw)) return false
  const item = raw as LibraryItemMap[LibraryKind]
  // Imported ids must be fresh: avoid overwriting and reject odd file names.
  if (!item.id || !ID_PATTERN.test(item.id) || existing.has(item.id)) {
    item.id = randomUUID()
  }
  await save(kind, item)
  existing.add(item.id)
  return true
}

export async function importItems(kind: LibraryKind, win: BrowserWindow | null): Promise<number> {
  dirFor(kind) // validates kind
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
      if (isBundle(parsed)) {
        // An "Export all" bundle restores every kind, whichever section's
        // import button was clicked.
        for (const k of ['snippets', 'runbooks', 'connections'] as const) {
          for (const raw of parsed[k] ?? []) {
            if (await importOne(k, raw, existingByKind[k])) imported++
          }
        }
      } else if (await importOne(kind, parsed, existingByKind[kind])) {
        imported++
      }
    } catch {
      // unreadable or unparseable file — skip
    }
  }
  return imported
}
