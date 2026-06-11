import type { UsageMap } from '../shared/types'
import { createJsonStore, isSafeKey } from './jsonStore'

const ENTRY_CAP = 500

const store = createJsonStore<UsageMap>('state/usage.json', () => ({}))

export async function getUsage(): Promise<UsageMap> {
  return store.load()
}

export async function record(itemId: string): Promise<void> {
  if (!isSafeKey(itemId)) return
  const data = await store.load()
  const entry = data[itemId]
  data[itemId] = { count: (entry?.count ?? 0) + 1, lastUsedAt: Date.now() }
  // Keep only the most recently used entries so the file cannot grow unbounded.
  const ids = Object.keys(data)
  if (ids.length > ENTRY_CAP) {
    ids
      .sort((a, b) => (data[b]?.lastUsedAt ?? 0) - (data[a]?.lastUsedAt ?? 0))
      .slice(ENTRY_CAP)
      .forEach((id) => delete data[id])
  }
  await store.persist(data)
}
