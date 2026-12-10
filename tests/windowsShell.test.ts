import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  CwdTracker,
  POWERSHELL_CWD_HOOK,
  cmdPromptEnv,
  windowsShellKind,
  windowsShellLaunch,
  windowsShellTitle
} from '../src/main/windowsShell.ts'

const ESC = '\x1b'
const BEL = '\x07'

function track(...chunks: string[]): string {
  const t = new CwdTracker()
  for (const c of chunks) t.feed(c)
  return t.cwd
}

describe('CwdTracker (OSC 9;9 / OSC 7 folder reports)', () => {
  it('reads OSC 9;9 ended by BEL or by ST', () => {
    assert.equal(track(`${ESC}]9;9;C:\\a${BEL}`), 'C:\\a')
    assert.equal(track(`${ESC}]9;9;C:\\b${ESC}\\`), 'C:\\b')
  })
  it('strips quotes around the path', () => {
    assert.equal(track(`${ESC}]9;9;"C:\\Program Files"${BEL}`), 'C:\\Program Files')
  })
  it('completes sequences split across chunks', () => {
    assert.equal(track(`${ESC}]9;9;C:\\Us`, `ers\\x${BEL}PS> `), 'C:\\Users\\x')
    assert.equal(track(`out${ESC}`, `]9;9;D:\\work${BEL}`), 'D:\\work')
    assert.equal(track(`${ESC}]9;9;C:\\c${ESC}`, '\\'), 'C:\\c')
  })
  it('reads OSC 7 file URLs as Windows paths', () => {
    assert.equal(track(`${ESC}]7;file://PC/C:/My%20Dir${BEL}`), 'C:\\My Dir')
  })
  it('accepts UNC paths', () => {
    assert.equal(track(`${ESC}]9;9;\\\\server\\share${BEL}`), '\\\\server\\share')
  })
  it('ignores POSIX paths (e.g. from an ssh session) and other OSCs', () => {
    assert.equal(track(`${ESC}]9;9;C:\\keep${BEL}`, `${ESC}]7;file://host/home/me${BEL}`), 'C:\\keep')
    assert.equal(track(`${ESC}]0;Windows PowerShell${BEL}`), '')
  })
  it('keeps the last report', () => {
    assert.equal(track(`${ESC}]9;9;C:\\one${BEL}x${ESC}]9;9;C:\\two${BEL}`), 'C:\\two')
  })
  it('drops a runaway unterminated OSC and keeps working', () => {
    assert.equal(track(`${ESC}]52;c;${'A'.repeat(5000)}`, `more${BEL}`, `${ESC}]9;9;C:\\ok${BEL}`), 'C:\\ok')
  })
})

describe('prompt hooks', () => {
  it('PowerShell hook survives Windows argv quoting (no " or \\)', () => {
    assert.ok(!POWERSHELL_CWD_HOOK.includes('"'))
    assert.ok(!POWERSHELL_CWD_HOOK.includes('\\'))
  })
  it('cmd PROMPT gets the report in front of the existing prompt, once', () => {
    assert.equal(cmdPromptEnv({}).PROMPT, '$e]9;9;$P$e\\$P$G')
    const custom = cmdPromptEnv({ Prompt: '$N$G' })
    assert.equal(custom.Prompt, '$e]9;9;$P$e\\$N$G')
    assert.equal(custom.PROMPT, undefined, 'keeps the existing key casing')
    assert.deepEqual(cmdPromptEnv(custom), custom, 'idempotent')
  })
})

describe('Windows shells', () => {
  it('classifies shell-list entries', () => {
    assert.equal(windowsShellKind('powershell.exe'), 'powershell')
    assert.equal(windowsShellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'powershell')
    assert.equal(windowsShellKind('cmd.exe'), 'cmd')
    assert.equal(windowsShellKind('C:\\Program Files\\Git\\bin\\bash.exe'), 'gitbash')
    assert.equal(windowsShellKind('wsl:Ubuntu'), 'wsl')
    assert.equal(windowsShellKind('C:\\tools\\nu.exe'), 'other')
  })
  it('names tabs after the shell', () => {
    assert.equal(windowsShellTitle('powershell.exe'), 'powershell')
    assert.equal(windowsShellTitle('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'pwsh')
    assert.equal(windowsShellTitle('C:\\Program Files\\Git\\bin\\bash.exe'), 'bash')
    assert.equal(windowsShellTitle('wsl:Ubuntu-22.04'), 'Ubuntu-22.04')
  })
  it('launches each kind with its folder hook / arguments', () => {
    const ps = windowsShellLaunch('powershell.exe', {})
    assert.deepEqual(ps.args, ['-NoExit', '-Command', POWERSHELL_CWD_HOOK])
    assert.match(windowsShellLaunch('cmd.exe', {}).env.PROMPT ?? '', /^\$e\]9;9;/)
    const bash = windowsShellLaunch('C:\\Program Files\\Git\\bin\\bash.exe', { PROMPT_COMMAND: 'history -a' })
    assert.deepEqual(bash.args, ['--login', '-i'])
    assert.match(bash.env.PROMPT_COMMAND ?? '', /__grimoire_d.*; history -a$/)
    const wsl = windowsShellLaunch('wsl:Ubuntu', {})
    assert.match(wsl.file, /wsl\.exe$/i)
    assert.deepEqual(wsl.args, ['-d', 'Ubuntu'])
  })
})
