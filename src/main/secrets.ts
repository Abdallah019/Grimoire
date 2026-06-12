import { safeStorage } from 'electron'
import { createJsonStore, isSafeKey } from './jsonStore'

/**
 * Secret placeholder values (gap 36). Stored encrypted via the OS keychain
 * (Keychain / DPAPI / libsecret) as base64 ciphertext — never plaintext, and
 * never in the shareable library files. If the OS has no secure backend, we
 * decline to persist (the user re-enters the secret each time) rather than
 * write it in the clear.
 */
type SecretsFile = Record<string, Record<string, string>> // itemId -> key -> base64(cipher)

const store = createJsonStore<SecretsFile>('state/secrets.json', () => ({}))

export async function getForItem(itemId: string): Promise<Record<string, string>> {
  if (!isSafeKey(itemId) || !safeStorage.isEncryptionAvailable()) return {}
  const data = await store.load()
  const entry = data[itemId]
  if (!entry) return {}
  const out: Record<string, string> = {}
  for (const [key, b64] of Object.entries(entry)) {
    try {
      out[key] = safeStorage.decryptString(Buffer.from(b64, 'base64'))
    } catch {
      // corrupt/foreign ciphertext — skip
    }
  }
  return out
}

export async function setForItem(itemId: string, values: Record<string, string>): Promise<void> {
  if (!isSafeKey(itemId) || !safeStorage.isEncryptionAvailable()) return
  const data = await store.load()
  const entry = { ...(data[itemId] ?? {}) }
  for (const [key, value] of Object.entries(values)) {
    if (!isSafeKey(key)) continue
    if (!value) {
      delete entry[key]
      continue
    }
    entry[key] = safeStorage.encryptString(value).toString('base64')
  }
  if (Object.keys(entry).length > 0) data[itemId] = entry
  else delete data[itemId]
  await store.persist(data)
}
