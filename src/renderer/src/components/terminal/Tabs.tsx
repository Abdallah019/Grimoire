import type { ReactElement } from 'react'

interface TabEntry {
  id: string
  title: string
  hasActivity: boolean
  broadcastInput: boolean
  /** Connection accent color, if this tab is an ssh connection (gap 4). */
  color?: string
}

interface TabsProps {
  tabs: TabEntry[]
  activeTabId: string | null
  onSelect(tabId: string): void
  onClose(tabId: string): void
  onToggleBroadcast(tabId: string): void
}

export default function Tabs({ tabs, activeTabId, onSelect, onClose, onToggleBroadcast }: TabsProps): ReactElement {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          className={`tab${tab.id === activeTabId ? ' active' : ''}${tab.hasActivity ? ' has-activity' : ''}${tab.broadcastInput ? ' broadcasting' : ''}`}
          style={tab.color ? { borderTop: `2px solid ${tab.color}` } : undefined}
          onMouseDown={(event) => {
            if (event.button === 0) onSelect(tab.id)
          }}
          onAuxClick={(event) => {
            if (event.button === 1) onClose(tab.id)
          }}
        >
          {tab.color && <span className="tab-color-dot" style={{ background: tab.color }} />}
          {tab.hasActivity && <span className="tab-activity-dot" title="New output" />}
          <span className="tab-title">{tab.title}</span>
          {tab.broadcastInput && (
            <span className="tab-broadcast-indicator" title="Broadcast input is on">⊕</span>
          )}
          <button
            className={`tab-broadcast-btn${tab.broadcastInput ? ' active' : ''}`}
            title={tab.broadcastInput ? 'Broadcast input ON — click to turn off' : 'Broadcast input to all panes'}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onToggleBroadcast(tab.id)
            }}
          >
            ⊕
          </button>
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
