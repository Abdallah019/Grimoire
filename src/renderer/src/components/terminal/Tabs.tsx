import { useEffect, useRef, useState } from 'react'
import type { DragEvent, ReactElement } from 'react'

interface TabEntry {
  id: string
  title: string
  hasActivity: boolean
  /** Connection accent color, if this tab is an ssh connection (gap 4). */
  color?: string
}

interface TabsProps {
  tabs: TabEntry[]
  activeTabId: string | null
  onSelect(tabId: string): void
  onClose(tabId: string): void
  /** Drag-reorder: move tab `fromId` to where `toId` currently sits. */
  onReorder(fromId: string, toId: string): void
  /** Inline rename: called with the new title (empty string clears custom name). */
  onRename(tabId: string, title: string): void
}

export default function Tabs({
  tabs,
  activeTabId,
  onSelect,
  onClose,
  onReorder,
  onRename
}: TabsProps): ReactElement {
  // The tab being dragged, and the one currently hovered as a drop target —
  // both purely for the drag visuals; the actual move happens on drop.
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const editInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editingId) editInputRef.current?.select()
  }, [editingId])

  const commitRename = (tabId: string): void => {
    onRename(tabId, editValue)
    setEditingId(null)
  }

  const startEdit = (tab: TabEntry): void => {
    setEditValue(tab.title)
    setEditingId(tab.id)
  }

  const onDrop = (targetId: string) => (event: DragEvent): void => {
    event.preventDefault()
    const fromId = event.dataTransfer.getData('text/tab-id') || draggingId
    if (fromId && fromId !== targetId) onReorder(fromId, targetId)
    setDraggingId(null)
    setDropTargetId(null)
  }

  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          draggable
          className={`tab${tab.id === activeTabId ? ' active' : ''}${tab.hasActivity ? ' has-activity' : ''}${tab.id === draggingId ? ' dragging' : ''}${tab.id === dropTargetId ? ' drop-target' : ''}`}
          style={tab.color ? { borderTop: `2px solid ${tab.color}` } : undefined}
          onMouseDown={(event) => {
            if (event.button === 0) onSelect(tab.id)
          }}
          onAuxClick={(event) => {
            if (event.button === 1) onClose(tab.id)
          }}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/tab-id', tab.id)
            setDraggingId(tab.id)
          }}
          onDragOver={(event) => {
            // Required for the element to be a valid drop target.
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            if (tab.id !== dropTargetId) setDropTargetId(tab.id)
          }}
          onDragEnd={() => {
            setDraggingId(null)
            setDropTargetId(null)
          }}
          onDrop={onDrop(tab.id)}
        >
          {tab.color && <span className="tab-color-dot" style={{ background: tab.color }} />}
          {tab.hasActivity && <span className="tab-activity-dot" title="New output" />}
          {editingId === tab.id ? (
            <input
              ref={editInputRef}
              className="tab-title-input"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(tab.id)
                else if (e.key === 'Escape') setEditingId(null)
              }}
              onBlur={() => commitRename(tab.id)}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span
              className="tab-title"
              onDoubleClick={(e) => {
                e.stopPropagation()
                startEdit(tab)
              }}
            >
              {tab.title}
            </span>
          )}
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
