import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  gridColumns,
  initialWorkspace,
  serializeWorkspace,
  workspaceReducer
} from '../src/renderer/src/lib/workspace.ts'

describe('pty-created records the launched shell', () => {
  it('fills in the shell of a tab opened with the default', () => {
    const ws = initialWorkspace()
    const key = ws.tabs[0].sessions[0].key
    assert.equal(ws.tabs[0].sessions[0].shell, undefined)
    const next = workspaceReducer(ws, { type: 'pty-created', sessionKey: key, ptyId: 'p1', shell: 'powershell.exe' })
    assert.equal(next.tabs[0].sessions[0].id, 'p1')
    assert.equal(next.tabs[0].sessions[0].shell, 'powershell.exe')
  })
  it('never overwrites a shell the tab was opened with', () => {
    const ws = workspaceReducer(initialWorkspace(), { type: 'new-tab', shell: 'cmd.exe' })
    const tab = ws.tabs[ws.tabs.length - 1]
    const key = tab.sessions[0].key
    const next = workspaceReducer(ws, { type: 'pty-created', sessionKey: key, ptyId: 'p2', shell: 'powershell.exe' })
    assert.equal(next.tabs[next.tabs.length - 1].sessions[0].shell, 'cmd.exe')
  })
  it('the saved layout keeps the recorded shell', () => {
    const ws = initialWorkspace()
    const key = ws.tabs[0].sessions[0].key
    const next = workspaceReducer(ws, { type: 'pty-created', sessionKey: key, ptyId: 'p1', shell: 'C:\\Program Files\\Git\\bin\\bash.exe' })
    assert.match(JSON.stringify(serializeWorkspace(next)), /Git\\\\bin\\\\bash\.exe/)
  })
})

describe('gridColumns', () => {
  it('lays panes out in a near-square grid, capped', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 9, 99].map(gridColumns), [1, 2, 2, 2, 3, 3, 4])
  })
})
