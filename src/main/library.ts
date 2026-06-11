import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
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
