import { Children, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactElement, ReactNode } from 'react'
import { gridColumns } from '../../lib/workspace'

/** A pane can't be dragged narrower/shorter than this (px). */
const MIN_PANE_PX = 80

/**
 * Smallest a pane may shrink to before the grid overflows and scrolls instead.
 * Lets a tab hold many panes (up to MAX_PANES) without squeezing them into
 * unusable slivers — once they hit these floors, you scroll to reach the rest.
 */
const MIN_CELL_W = 220
const MIN_CELL_H = 140

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

/** Wire up a divider drag: track the mouse until release, with a resize cursor. */
function attachDrag(onMove: (e: MouseEvent) => void, cursor: string): void {
  const onUp = (): void => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
  document.body.style.cursor = cursor
  document.body.style.userSelect = 'none'
}

/**
 * Lays out 1–N terminal panes in a balanced, resizable grid. Columns come from
 * gridColumns() — ceil(√count) capped at MAX_COLS — so panes stay roughly square
 * but never thinner than a usable terminal; a short final row's last pane spans
 * the leftover columns so there's no empty cell. Row/column tracks are fr units
 * the user can drag to resize via the dividers; sizes reset to equal whenever a
 * pane is added or removed (the grid reshapes). Each track has a minimum size, so
 * a tab packed with many panes overflows and scrolls instead of shrinking them
 * into slivers. Every pane is a direct grid child placed by grid-area, so a
 * reshape never re-parents — and so never restarts — a live terminal.
 */
export default function SplitLayout({
  count,
  children
}: {
  count: number
  children: ReactNode
}): ReactElement {
  const panes = Children.toArray(children)
  const n = panes.length
  const cols = gridColumns(count)
  const rows = Math.max(1, Math.ceil(n / cols))
  const lastIncomplete = n % cols !== 0

  // Relative track sizes (fr), equal by default. A reshape (count change) resets
  // them — old sizes are meaningless once the rows/columns change.
  const [colSizes, setColSizes] = useState<number[]>(() => Array.from({ length: cols }, () => 1))
  const [rowSizes, setRowSizes] = useState<number[]>(() => Array.from({ length: rows }, () => 1))
  useEffect(() => {
    setColSizes(Array.from({ length: cols }, () => 1))
    setRowSizes(Array.from({ length: rows }, () => 1))
    // cols/rows derive from count; resetting on count covers every reshape.
  }, [count]) // eslint-disable-line react-hooks/exhaustive-deps

  // The reset effect runs after render; guard the one render in between against
  // arrays whose length no longer matches the new grid.
  const safeCol = colSizes.length === cols ? colSizes : Array.from({ length: cols }, () => 1)
  const safeRow = rowSizes.length === rows ? rowSizes : Array.from({ length: rows }, () => 1)

  const containerRef = useRef<HTMLDivElement>(null)

  // Interleave content tracks with 1px divider tracks: "minmax(min,1fr) 1px …".
  // The minmax floor lets the grid overflow (and the container scroll) once the
  // panes would otherwise shrink past a usable size.
  const track = (sizes: number[], minPx: number): string =>
    sizes
      .map((fr, i) => {
        const cell = `minmax(${minPx}px, ${fr}fr)`
        return i < sizes.length - 1 ? `${cell} 1px` : cell
      })
      .join(' ')

  // Redistribute fr between two adjacent tracks as the divider is dragged. The
  // pair's combined size is fixed, so dragging only trades space between them.
  const startResize =
    (axis: 'col' | 'row', i: number) =>
    (e: ReactMouseEvent): void => {
      e.preventDefault()
      const el = containerRef.current
      if (!el) return
      const horizontal = axis === 'col'
      const sizes = horizontal ? safeCol : safeRow
      const total = sizes.reduce((a, b) => a + b, 0)
      const tracks = horizontal ? cols : rows
      const contentPx = (horizontal ? el.clientWidth : el.clientHeight) - (tracks - 1)
      const aFr = sizes[i]
      const bFr = sizes[i + 1]
      const combinedFr = aFr + bFr
      const combinedPx = total > 0 ? (combinedFr / total) * contentPx : 0
      const minFr = combinedPx > 0 ? (MIN_PANE_PX / combinedPx) * combinedFr : 0
      const start = horizontal ? e.clientX : e.clientY
      // In RTL the horizontal axis is mirrored, so flip the drag direction.
      const rtl = horizontal && document.documentElement.dir === 'rtl'
      const setSizes = horizontal ? setColSizes : setRowSizes
      const onMove = (ev: MouseEvent): void => {
        const deltaPx = ((horizontal ? ev.clientX : ev.clientY) - start) * (rtl ? -1 : 1)
        const deltaFr = combinedPx > 0 ? (deltaPx / combinedPx) * combinedFr : 0
        const na = clamp(aFr + deltaFr, minFr, combinedFr - minFr)
        setSizes((prev) => {
          const next = prev.length === tracks ? prev.slice() : sizes.slice()
          next[i] = na
          next[i + 1] = combinedFr - na
          return next
        })
      }
      attachDrag(onMove, horizontal ? 'col-resize' : 'row-resize')
    }

  return (
    <div
      ref={containerRef}
      className={`split-layout${n > 1 ? ' is-split' : ''}`}
      style={{ gridTemplateColumns: track(safeCol, MIN_CELL_W), gridTemplateRows: track(safeRow, MIN_CELL_H) }}
    >
      {panes.map((pane, i) => {
        const cr = Math.floor(i / cols)
        const cc = i % cols
        const spanLast = i === n - 1 && lastIncomplete
        return (
          <div
            key={(pane as ReactElement).key ?? i}
            className="split-cell"
            style={{
              gridRow: `${cr * 2 + 1}`,
              gridColumn: spanLast ? `${cc * 2 + 1} / -1` : `${cc * 2 + 1}`,
              // A spanning last pane sits above the dividers it overlaps.
              zIndex: spanLast ? 5 : undefined
            }}
          >
            {pane}
          </div>
        )
      })}
      {Array.from({ length: cols - 1 }, (_, d) => (
        <div
          key={`c${d}`}
          className="col-divider"
          style={{ gridColumn: `${d * 2 + 2}`, gridRow: '1 / -1' }}
          onMouseDown={startResize('col', d)}
        />
      ))}
      {Array.from({ length: rows - 1 }, (_, d) => (
        <div
          key={`r${d}`}
          className="row-divider"
          style={{ gridRow: `${d * 2 + 2}`, gridColumn: '1 / -1' }}
          onMouseDown={startResize('row', d)}
        />
      ))}
    </div>
  )
}
