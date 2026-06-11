import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { ItemValues } from '../shared/types'

const HISTORY_CAP = 20

type ValuesFile = Record<string, ItemValues>

let cache: ValuesFile | null = null
let writing: Promise<void> = Promise.resolve()

function filePath(): string {
  return join(app.getPath('userData'), 'state', 'values.json')
}

async function load(): Promise<ValuesFile> {
  if (cache) return cache
  try {
    cache = JSON.parse(await readFile(filePath(), 'utf8')) as ValuesFile
  } catch {
    cache = {}
  }
  return cache
}

function persist(data: ValuesFile): Promise<void> {
  // Serialize writes; tmp-then-rename keeps the file intact if the app dies mid-write.
  writing = writing
    .catch(() => undefined)
    .then(async () => {
      const file = filePath()
      await mkdir(dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
      await rename(tmp, file)
    })
  return writing
}

export async function getValues(itemId: string): Promise<ItemValues> {
  const data = await load()
  return data[itemId] ?? {}
}

export async function recordUse(itemId: string, used: Record<string, string>): Promise<void> {
  const data = await load()
  const item = (data[itemId] ??= {})
  let changed = false
  for (const [key, value] of Object.entries(used)) {
    if (!value) continue
    const memory = item[key]
    if (!memory) {
      item[key] = { last: value, history: [] }
      changed = true
      continue
    }
    if (memory.last === value) continue
    const previous = memory.last
    memory.history = [previous, ...memory.history.filter((v) => v !== previous && v !== value)]
      .slice(0, HISTORY_CAP)
    memory.last = value
    changed = true
  }
  if (changed) await persist(data)
}
