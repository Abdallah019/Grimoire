import type { ActivityEntry } from '../shared/types'
import { createJsonStore } from './jsonStore'

const CAP = 1000

const store = createJsonStore<ActivityEntry[]>('state/activity.json', () => [])

export async function record(entry: ActivityEntry): Promise<void> {
  const log = await store.load()
  await store.persist([entry, ...log].slice(0, CAP))
}

export async function list(): Promise<ActivityEntry[]> {
  return store.load()
}

export async function clear(): Promise<void> {
  await store.persist([])
}
