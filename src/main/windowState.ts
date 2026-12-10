import { screen } from 'electron'
import type { BrowserWindow } from 'electron'
import { createJsonStore } from './jsonStore'
import { restorableBounds } from './windowBounds'
import type { OpenBounds, WindowState } from './windowBounds'

const store = createJsonStore<WindowState>('state/window.json', () => ({}))

/** What to open the main window with, from the last saved state. */
export async function loadWindowState(): Promise<{ bounds: OpenBounds; maximized: boolean }> {
  const saved = await store.load().catch((): WindowState => ({}))
  const workAreas = screen.getAllDisplays().map((d) => d.workArea)
  return { bounds: restorableBounds(saved, workAreas), maximized: saved.maximized === true }
}

/**
 * Keep the saved state current: shortly after the window is moved, resized,
 * maximized or restored, and again as it closes — so a quit or crash right
 * after a change doesn't lose it. Saves the *normal* bounds even while
 * maximized, so un-maximizing next time returns to them.
 */
export function trackWindowState(win: BrowserWindow): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const state = (): WindowState | null =>
    win.isDestroyed() || win.isMinimized() || win.isFullScreen()
      ? null
      : { ...win.getNormalBounds(), maximized: win.isMaximized() }
  const save = (): void => {
    const s = state()
    if (s) void store.persist(s).catch(() => undefined)
  }
  const saveSoon = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 500)
  }
  win.on('resize', saveSoon)
  win.on('move', saveSoon)
  win.on('maximize', saveSoon)
  win.on('unmaximize', saveSoon)
  // Closing the last window quits the app right away (Windows/Linux), which
  // would cut an async write short — so this final save is synchronous.
  win.on('close', () => {
    if (timer) clearTimeout(timer)
    const s = state()
    if (!s) return
    try {
      store.persistSync(s)
    } catch {
      // best-effort: losing the window position must never block closing
    }
  })
}
