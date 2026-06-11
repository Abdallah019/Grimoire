import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { UsageMap } from '../shared/types'

let cache: UsageMap | null = null
let writing: Promise<void> = Promise.resolve()

function filePath(): string {
  return join(app.getPath('userData'), 'state', 'usage.json')
}

async function load(): Promise<UsageMap> {
  if (cache) return cache
  try {
    cache = JSON.parse(await readFile(filePath(), 'utf8')) as UsageMap
  } catch {
    cache = {}
  }
  return cache
}

function persist(data: UsageMap): Promise<void> {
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

export async function getUsage(): Promise<UsageMap> {
  return load()
}

export async function record(itemId: string): Promise<void> {
  const data = await load()
  const entry = data[itemId]
  data[itemId] = { count: (entry?.count ?? 0) + 1, lastUsedAt: Date.now() }
  await persist(data)
}
