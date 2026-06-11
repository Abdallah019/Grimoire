import type { ReactElement } from 'react'

interface TabsProps {
  tabs: Array<{ id: string; title: string }>
  activeTabId: string | null
  onSelect(tabId: string): void
  onClose(tabId: string): void
}

export default function Tabs({ tabs, activeTabId, onSelect, onClose }: TabsProps): ReactElement {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          className={`tab${tab.id === activeTabId ? ' active' : ''}`}
          onMouseDown={(event) => {
            if (event.button === 0) onSelect(tab.id)
          }}
          onAuxClick={(event) => {
            if (event.button === 1) onClose(tab.id)
          }}
        >
          <span className="tab-title">{tab.title}</span>
          <button
            className="tab-close"
            title="Close tab"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={() => onClose(tab.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
