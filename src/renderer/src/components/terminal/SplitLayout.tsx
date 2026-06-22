import type { CSSProperties, ReactElement, ReactNode } from 'react'

/**
 * Lays out 1–N terminal panes in a balanced grid. One pane fills the tab; two
 * sit side by side; 3+ wrap into a grid with ceil(√count) columns, so panes
 * stay as square as possible. Panes on a short final row grow to fill the
 * width. The column count is published as a CSS var the panes read for their
 * flex-basis (see styles.css `.terminal-pane`).
 */
export default function SplitLayout({
  count,
  children
}: {
  count: number
  children: ReactNode
}): ReactElement {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)))
  return (
    <div className="split-layout" style={{ '--pane-cols': cols } as CSSProperties}>
      {children}
    </div>
  )
}
