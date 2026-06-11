import type { ReactElement, ReactNode } from 'react'

/** Lays out 1–2 terminal panes side by side with equal widths. */
export default function SplitLayout({ children }: { children: ReactNode }): ReactElement {
  return <div className="split-layout">{children}</div>
}
