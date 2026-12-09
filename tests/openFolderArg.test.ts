import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { openFolderFromArgv } from '../src/main/openFolderArg.ts'

const win = process.platform === 'win32'

describe('openFolderFromArgv', () => {
  it('is empty without the switch', () => {
    assert.equal(openFolderFromArgv(['Grimoire.exe']), '')
    assert.equal(openFolderFromArgv(['Grimoire.exe', '--open-folder']), '')
  })
  it('rejects relative paths', () => {
    assert.equal(openFolderFromArgv(['Grimoire.exe', '--open-folder', 'some\\dir']), '')
  })
  // What File Explorer passes for "<exe>" --open-folder "%V\." (as Windows splits it).
  it('normalizes the trailing \\. from the context menu', { skip: !win }, () => {
    assert.equal(openFolderFromArgv(['Grimoire.exe', '--open-folder', 'C:\\\\.']), 'C:\\')
    assert.equal(openFolderFromArgv(['Grimoire.exe', '--open-folder', 'C:\\Program Files\\.']), 'C:\\Program Files')
    assert.equal(
      openFolderFromArgv(['Grimoire.exe', '--open-folder', '\\\\server\\share\\dir\\.']),
      '\\\\server\\share\\dir'
    )
  })
  it('accepts --open-folder=<dir> and finds it among Chromium switches', { skip: !win }, () => {
    assert.equal(
      openFolderFromArgv(['Grimoire.exe', '--allow-file-access-from-files', '--open-folder=D:\\work']),
      'D:\\work'
    )
  })
})
