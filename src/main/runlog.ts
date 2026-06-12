import type { RunLogEntry } from '../shared/types'
import { createJsonStore } from './jsonStore'

const CAP = 200

const store = createJsonStore<RunLogEntry[]>('state/runlog.json', () => [])

export async function append(entry: RunLogEntry): Promise<void> {
  const log = await store.load()
  // Newest first, capped so the file can't grow without bound.
  const next = [entry, ...log].slice(0, CAP)
  await store.persist(next)
}

export async function list(): Promise<RunLogEntry[]> {
  return store.load()
}

export async function clear(): Promise<void> {
  await store.persist([])
}
