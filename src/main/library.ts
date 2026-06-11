import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, dialog } from 'electron'
import type { BrowserWindow } from 'electron'
import type { LibraryItemMap, LibraryKind } from '../shared/types'

const KINDS: readonly string[] = ['snippets', 'runbooks', 'connections']
// Ids become file names; restricting the alphabet prevents path traversal.
const ID_PATTERN = /^[A-Za-z0-9-]+$/

function dirFor(kind: LibraryKind): string {
  if (!KINDS.includes(kind)) throw new Error(`Unknown library kind: ${String(kind)}`)
  return join(app.getPath('userData'), 'library', kind)
}

function assertValidId(id: string): void {
  if (!ID_PATTERN.test(id)) throw new Error(`Invalid library item id: ${String(id)}`)
}

export async function list<K extends LibraryKind>(kind: K): Promise<LibraryItemMap[K][]> {
  const dir = dirFor(kind)
  await mkdir(dir, { recursive: true })
  const items: LibraryItemMap[K][] = []
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json')) continue
    try {
      items.push(JSON.parse(await readFile(join(dir, name), 'utf8')) as LibraryItemMap[K])
    } catch {
      // library files are user-editable (ADR 0003); skip unreadable or unparseable ones
    }
  }
  return items
}

export async function save<K extends LibraryKind>(
  kind: K,
  item: LibraryItemMap[K]
): Promise<LibraryItemMap[K]> {
  const dir = dirFor(kind)
  if (!item.id) item.id = randomUUID()
  assertValidId(item.id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, `${item.id}.json`), JSON.stringify(item, null, 2) + '\n', 'utf8')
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

/** Minimal structural validation for imported files (they come from outside the app). */
function isValidShape(kind: LibraryKind, item: unknown): item is LibraryItemMap[LibraryKind] {
  if (typeof item !== 'object' || item === null) return false
  const obj = item as Record<string, unknown>
  if (typeof obj.name !== 'string' || !obj.name) return false
  if (kind === 'snippets') return typeof obj.command === 'string'
  if (kind === 'runbooks') return Array.isArray(obj.steps)
  return typeof obj.host === 'string'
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
  await writeFile(result.filePath, raw, 'utf8')
  return 'saved'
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

  const existing = new Set((await list(kind)).map((i) => i.id))
  let imported = 0
  for (const path of result.filePaths) {
    try {
      const item = JSON.parse(await readFile(path, 'utf8')) as LibraryItemMap[LibraryKind]
      if (!isValidShape(kind, item)) continue
      // Imported ids must be fresh: avoid overwriting and reject odd file names.
      if (!item.id || !ID_PATTERN.test(item.id) || existing.has(item.id)) {
        item.id = randomUUID()
      }
      await save(kind, item)
      existing.add(item.id)
      imported++
    } catch {
      // unreadable or unparseable file — skip
    }
  }
  return imported
}
