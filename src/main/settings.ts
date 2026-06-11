import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { DEFAULT_SETTINGS } from '../shared/types'
import type { AppSettings } from '../shared/types'

let cache: AppSettings | null = null
let writing: Promise<void> = Promise.resolve()

function filePath(): string {
  return join(app.getPath('userData'), 'state', 'settings.json')
}

function sanitize(patch: Partial<AppSettings>): Partial<AppSettings> {
  const out: Partial<AppSettings> = {}
  if (typeof patch.themeId === 'string' && patch.themeId) out.themeId = patch.themeId
  if (typeof patch.fontSize === 'number' && Number.isFinite(patch.fontSize)) {
    out.fontSize = Math.min(24, Math.max(8, Math.round(patch.fontSize)))
  }
  if (typeof patch.fontFamily === 'string' && patch.fontFamily.trim()) {
    out.fontFamily = patch.fontFamily.trim()
  }
  return out
}

async function load(): Promise<AppSettings> {
  if (cache) return cache
  try {
    const raw = JSON.parse(await readFile(filePath(), 'utf8')) as Partial<AppSettings>
    cache = { ...DEFAULT_SETTINGS, ...sanitize(raw) }
  } catch {
    cache = { ...DEFAULT_SETTINGS }
  }
  return cache
}

function persist(data: AppSettings): Promise<void> {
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

export async function getSettings(): Promise<AppSettings> {
  return load()
}

export async function setSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await load()
  cache = { ...current, ...sanitize(patch) }
  await persist(cache)
  return cache
}
