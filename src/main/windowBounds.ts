/**
 * Where to reopen the main window — the pure half of windowState.ts, kept free
 * of Electron so it can be unit-tested (tests/windowBounds.test.ts).
 */

/** The main window's last size, position and maximized state (per machine). */
export interface WindowState {
  x?: number
  y?: number
  width?: number
  height?: number
  maximized?: boolean
}

/** A screen's usable area (Electron's Display.workArea). */
export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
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

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Bounds to open the window with, given the saved state and the work areas of
 * the screens connected now: the saved bounds if a grabbable strip of the title
 * bar is on some screen; otherwise the saved size with no position (the OS
 * places it — e.g. after the monitor it was on was unplugged); with nothing
 * saved, the default size. The size never exceeds the largest screen.
 */
export function restorableBounds(saved: WindowState, workAreas: WorkArea[]): OpenBounds {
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
