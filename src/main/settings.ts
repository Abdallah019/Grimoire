import { DEFAULT_SETTINGS } from '../shared/types'
import type { AppSettings } from '../shared/types'
import { createJsonStore } from './jsonStore'

const store = createJsonStore<Partial<AppSettings>>('state/settings.json', () => ({}))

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

export async function getSettings(): Promise<AppSettings> {
  const raw = await store.load()
  return { ...DEFAULT_SETTINGS, ...sanitize(raw) }
}

export async function setSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings()
  const next = { ...current, ...sanitize(patch) }
  await store.persist(next)
  return next
}
