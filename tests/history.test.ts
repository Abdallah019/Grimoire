import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readShellHistory } from '../src/main/history.ts'

describe('readShellHistory on Windows', { skip: process.platform !== 'win32' }, () => {
  it('folds multi-line PSReadLine entries and adds Git Bash history', async () => {
    const root = mkdtempSync(join(tmpdir(), 'grimoire-history-'))
    const saved = { APPDATA: process.env.APPDATA, USERPROFILE: process.env.USERPROFILE }
    try {
      const psDir = join(root, 'appdata', 'Microsoft', 'Windows', 'PowerShell', 'PSReadLine')
      mkdirSync(psDir, { recursive: true })
      mkdirSync(join(root, 'home'))
      // PSReadLine: CRLF lines; a multi-line command ends inner lines with a backtick.
      writeFileSync(
        join(psDir, 'ConsoleHost_history.txt'),
        'Get-ChildItem\r\nforeach ($x in 1..3) {`\n  Write-Host $x`\n}\r\ngit status\r\nGet-ChildItem\r\n'
      )
      writeFileSync(join(root, 'home', '.bash_history'), 'ls -la\ngit log --oneline\ngit status\n')
      process.env.APPDATA = join(root, 'appdata')
      process.env.USERPROFILE = join(root, 'home') // os.homedir() on Windows
      assert.deepEqual(await readShellHistory(), [
        'Get-ChildItem',
        'git status',
        'foreach ($x in 1..3) {\n  Write-Host $x\n}',
        'git log --oneline',
        'ls -la'
      ])
    } finally {
      process.env.APPDATA = saved.APPDATA
      process.env.USERPROFILE = saved.USERPROFILE
      rmSync(root, { recursive: true, force: true })
    }
  })
})
