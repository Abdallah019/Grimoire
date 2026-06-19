import { DEFAULT_SETTINGS } from '../shared/types'
import type { AppSettings } from '../shared/types'
import { createJsonStore } from './jsonStore'

const store = createJsonStore<Partial<AppSettings>>('state/settings.json', () => ({}))

const changeListeners = new Set<() => void>()

/** Register a callback to be called whenever settings are updated. Returns unsubscribe fn. */
export function onSettingsChanged(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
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
  if (typeof patch.scrollback === 'number' && Number.isFinite(patch.scrollback)) {
    out.scrollback = Math.min(100000, Math.max(1000, Math.round(patch.scrollback)))
  }
  if (typeof patch.summonHotkey === 'string' && patch.summonHotkey.trim()) {
    out.summonHotkey = patch.summonHotkey.trim()
  }
  if (typeof patch.copyOnSelect === 'boolean') out.copyOnSelect = patch.copyOnSelect
  if (typeof patch.rightClickPaste === 'boolean') out.rightClickPaste = patch.rightClickPaste
  if (typeof patch.restoreTabsOnLaunch === 'boolean') out.restoreTabsOnLaunch = patch.restoreTabsOnLaunch
  if (typeof patch.autoRun === 'boolean') out.autoRun = patch.autoRun
  if (patch.language === 'en' || patch.language === 'ar') out.language = patch.language
  if (patch.keybindings && typeof patch.keybindings === 'object') {
    // Keep only string→string entries (command id → canonical binding); the
    // renderer is the source of truth for which ids and combos are valid, so we
    // just guard the shape and a sane length here.
    const kb: Record<string, string> = {}
    for (const [id, binding] of Object.entries(patch.keybindings)) {
      if (typeof id === 'string' && typeof binding === 'string' && binding.length <= 40) {
        kb[id] = binding
      }
    }
    out.keybindings = kb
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
  for (const listener of changeListeners) listener()
  return next
}
