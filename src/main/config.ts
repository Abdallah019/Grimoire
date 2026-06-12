import { createJsonStore } from './jsonStore'

/** Machine-level app config (not the user's library — that lives at libraryRoot). */
interface AppConfig {
  libraryRoot?: string
}

const store = createJsonStore<AppConfig>('state/config.json', () => ({}))

export async function getLibraryRoot(): Promise<string | undefined> {
  const config = await store.load()
  return typeof config.libraryRoot === 'string' && config.libraryRoot ? config.libraryRoot : undefined
}

export async function setLibraryRoot(path: string): Promise<void> {
  const config = await store.load()
  await store.persist({ ...config, libraryRoot: path })
}
