import { randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'

// Windows refuses to replace or delete a file that another process has open —
// an antivirus scan of the file we just wrote, the search indexer, a sync
// client — failing with EPERM/EACCES/EBUSY even though the same call would
// succeed a moment later. Retry those briefly (~3s in all), on Windows only;
// anywhere else they are real permission errors and surface at once.
const WINDOWS_LOCK_CODES = new Set(['EPERM', 'EACCES', 'EBUSY'])
const LOCK_RETRY_DELAYS_MS = [20, 50, 100, 200, 400, 800, 1500]

/** Run a file operation, retrying it while Windows reports the file as locked. */
export async function retryWhileLocked<T>(op: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await op()
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      const delay = LOCK_RETRY_DELAYS_MS[attempt]
      const retryable = process.platform === 'win32' && !!code && WINDOWS_LOCK_CODES.has(code)
      if (!retryable || delay === undefined) throw err
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

/** Write a file atomically (tmp + rename) so a crash mid-write never corrupts it. */
export async function atomicWrite(file: string, contents: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  // Unique per write, so two saves of the same file in flight never share (or,
  // on Windows, lock each other out of) one temp file. Not *.json, so library
  // scans never pick it up.
  const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(tmp, contents, 'utf8')
    await retryWhileLocked(() => rename(tmp, file))
  } catch (err) {
    // Don't leave a stray temp file behind when the save fails for good.
    await rm(tmp, { force: true }).catch(() => undefined)
    throw err
  }
}

/**
 * A lazily-loaded JSON file under userData with serialized atomic writes —
 * the shared persistence shape of the values/usage/settings stores.
 */
export function createJsonStore<T>(relPath: string, fallback: () => T): {
  load(): Promise<T>
  persist(data: T): Promise<void>
  /**
   * Write now, synchronously — for the last moment before the app exits (a
   * window closing), when an async write would be cut short and leave a stray
   * temp file. Atomic like persist, but without the Windows lock retry.
   */
  persistSync(data: T): void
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
    },
    persistSync(data: T): void {
      cache = data
      const file = filePath()
      mkdirSync(dirname(file), { recursive: true })
      const tmp = `${file}.${randomBytes(6).toString('hex')}.tmp`
      try {
        writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
        renameSync(tmp, file)
      } catch (err) {
        rmSync(tmp, { force: true })
        throw err
      }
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
