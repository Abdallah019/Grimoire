import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'

/** Write a file atomically (tmp + rename) so a crash mid-write never corrupts it. */
export async function atomicWrite(file: string, contents: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await writeFile(tmp, contents, 'utf8')
  await rename(tmp, file)
}

/**
 * A lazily-loaded JSON file under userData with serialized atomic writes —
 * the shared persistence shape of the values/usage/settings stores.
 */
export function createJsonStore<T>(relPath: string, fallback: () => T): {
  load(): Promise<T>
  persist(data: T): Promise<void>
} {
  let cache: T | null = null
  let writing: Promise<void> = Promise.resolve()

  const filePath = (): string => join(app.getPath('userData'), relPath)

  return {
    async load(): Promise<T> {
      if (cache !== null) return cache
      try {
        cache = JSON.parse(await readFile(filePath(), 'utf8')) as T
      } catch {
        cache = fallback()
      }
      return cache
    },
    persist(data: T): Promise<void> {
      cache = data
      writing = writing
        .catch(() => undefined)
        .then(() => atomicWrite(filePath(), JSON.stringify(data, null, 2) + '\n'))
      return writing
    }
  }
}

/**
 * Keys that collide with Object.prototype members must never be used as
 * dynamic property names on JSON-backed records (prototype pollution).
 */
export function isSafeKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 200 &&
    key !== '__proto__' &&
    key !== 'constructor' &&
    key !== 'prototype'
  )
}
