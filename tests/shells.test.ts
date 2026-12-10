import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { shellLabel, shellPath } from '../src/renderer/src/lib/shells.ts'

const t = (_key: string, fallback: string): string => fallback
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe'

describe('shellPath (dropped files)', () => {
  it('leaves safe paths bare', () => {
    assert.equal(shellPath('C:\\x\\a.txt', 'powershell.exe', 'win32'), 'C:\\x\\a.txt')
    assert.equal(shellPath('/Users/me/a.txt', undefined, 'darwin'), '/Users/me/a.txt')
  })
  it('double-quotes for PowerShell and cmd', () => {
    assert.equal(shellPath('C:\\My Files\\a.png', 'powershell.exe', 'win32'), '"C:\\My Files\\a.png"')
    assert.equal(shellPath('C:\\x&y.txt', 'cmd.exe', 'win32'), '"C:\\x&y.txt"')
    assert.equal(shellPath("C:\\it's.txt", undefined, 'win32'), '"C:\\it\'s.txt"')
  })
  it("single-quotes in PowerShell when $ or ` would expand", () => {
    assert.equal(shellPath("C:\\$money's.txt", 'powershell.exe', 'win32'), "'C:\\$money''s.txt'")
    assert.equal(shellPath('C:\\$money.txt', 'cmd.exe', 'win32'), '"C:\\$money.txt"')
  })
  it('translates for Git Bash and WSL', () => {
    assert.equal(shellPath('C:\\My Files\\a.png', GIT_BASH, 'win32'), "'/c/My Files/a.png'")
    assert.equal(shellPath('D:\\work\\b.txt', 'wsl:Ubuntu', 'win32'), '/mnt/d/work/b.txt')
    assert.equal(shellPath("C:\\it's", GIT_BASH, 'win32'), "'/c/it'\\''s'")
  })
  it('POSIX-quotes on macOS/Linux', () => {
    assert.equal(shellPath('/tmp/a b', '/bin/zsh', 'darwin'), "'/tmp/a b'")
  })
})

describe('shellLabel', () => {
  it('uses friendly names', () => {
    assert.equal(shellLabel('powershell.exe', t), 'Windows PowerShell')
    assert.equal(shellLabel('C:\\Program Files\\PowerShell\\7\\pwsh.exe', t), 'PowerShell 7')
    assert.equal(shellLabel('cmd.exe', t), 'Command Prompt')
    assert.equal(shellLabel(GIT_BASH, t), 'Git Bash')
    assert.equal(shellLabel('wsl:Ubuntu', t), 'Ubuntu (WSL)')
    assert.equal(shellLabel('/bin/zsh', t), 'zsh')
  })
})
