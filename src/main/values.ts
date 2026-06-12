import type { ItemValues } from '../shared/types'
import { createJsonStore, isSafeKey } from './jsonStore'

const HISTORY_CAP = 20
const ITEM_CAP = 1000

type ValuesFile = Record<string, ItemValues>

const store = createJsonStore<ValuesFile>('state/values.json', () => ({}))

export async function getValues(itemId: string): Promise<ItemValues> {
  if (!isSafeKey(itemId)) return {}
  const data = await store.load()
  return data[itemId] ?? {}
}

/** Whole map, for including last-used values in an export bundle (gap 33). */
export async function getAll(): Promise<ValuesFile> {
  return store.load()
}

/** Merge an imported values map in (incoming wins per item); used on bundle import. */
export async function importAll(incoming: ValuesFile): Promise<void> {
  if (typeof incoming !== 'object' || incoming === null) return
  const data = await store.load()
  for (const [itemId, mem] of Object.entries(incoming)) {
    if (isSafeKey(itemId) && mem && typeof mem === 'object') data[itemId] = mem
  }
  await store.persist(data)
}

export async function recordUse(itemId: string, used: Record<string, string>): Promise<void> {
  if (!isSafeKey(itemId) || typeof used !== 'object' || used === null) return
  const data = await store.load()
  const item = (data[itemId] ??= {})
  let changed = false
  for (const [key, value] of Object.entries(used)) {
    if (!isSafeKey(key) || typeof value !== 'string' || !value) continue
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
  // Drop oldest-inserted items past the cap so the file cannot grow unbounded
  // (never the item that was just recorded).
  const ids = Object.keys(data).filter((id) => id !== itemId)
  if (ids.length >= ITEM_CAP) {
    for (const id of ids.slice(0, ids.length - ITEM_CAP + 1)) delete data[id]
    changed = true
  }
  if (changed) await store.persist(data)
}
