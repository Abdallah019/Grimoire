import { screen } from 'electron'
import type { BrowserWindow, Rectangle } from 'electron'
import { createJsonStore } from './jsonStore'

/** The main window's last size, position and maximized state (per machine). */
interface WindowState {
  x?: number
  y?: number
  width?: number
  height?: number
  maximized?: boolean
}

export interface OpenBounds {
  x?: number
  y?: number
  width: number
  height: number
}

const DEFAULT_SIZE = { width: 1280, height: 800 }
const MIN_SIZE = { width: 400, height: 300 }
// How much of the title bar must land on a screen for a saved position to be
// reused — enough to grab and drag the window back.
const GRAB_WIDTH = 100
const GRAB_HEIGHT = 30

const store = createJsonStore<WindowState>('state/window.json', () => ({}))

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Bounds to open the window with, given the saved state and the work areas of
 * the screens connected now: the saved bounds if a grabbable strip of the title
 * bar is on some screen; otherwise the saved size with no position (the OS
 * places it — e.g. after the monitor it was on was unplugged); with nothing
 * saved, the default size. The size never exceeds the largest screen.
 * Pure, so it can be checked without real displays.
 */
export function restorableBounds(saved: WindowState, workAreas: Rectangle[]): OpenBounds {
  if (!isNum(saved.width) || !isNum(saved.height)) return { ...DEFAULT_SIZE }
  const maxWidth = Math.max(MIN_SIZE.width, ...workAreas.map((a) => a.width))
  const maxHeight = Math.max(MIN_SIZE.height, ...workAreas.map((a) => a.height))
  const width = Math.round(Math.min(Math.max(saved.width, MIN_SIZE.width), maxWidth))
  const height = Math.round(Math.min(Math.max(saved.height, MIN_SIZE.height), maxHeight))
  if (!isNum(saved.x) || !isNum(saved.y)) return { width, height }
  const x = Math.round(saved.x)
  const y = Math.round(saved.y)
  const grabbable = workAreas.some(
    (a) =>
      x + width - GRAB_WIDTH >= a.x &&
      x + GRAB_WIDTH <= a.x + a.width &&
      y >= a.y &&
      y + GRAB_HEIGHT <= a.y + a.height
  )
  return grabbable ? { x, y, width, height } : { width, height }
}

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
