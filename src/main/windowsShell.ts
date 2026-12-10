import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve, win32 } from 'node:path'

/**
 * Windows shell integration — just enough for Grimoire to know which folder a
 * local PowerShell, cmd or Git Bash tab is in, so splits, new tabs and "Open in
 * VS Code" can follow it. macOS/Linux ask the OS (lsof, /proc); Windows has no API for
 * another process's working directory. So, exactly like Windows Terminal, the
 * shell announces its folder on every prompt with the OSC 9;9 escape sequence,
 * and main reads it back out of the pty's output (see CwdTracker).
 *
 * Nothing is typed into the session and no command is run on the user's
 * behalf (ADR 0002): the hook only changes what the prompt prints.
 */

export type WindowsShellKind = 'powershell' | 'cmd' | 'gitbash' | 'wsl' | 'other'

/** Shell-list entries for a WSL distro are "wsl:<name>", not a path. */
const WSL_PREFIX = 'wsl:'

/** Which kind of Windows shell a shell-list entry launches. */
export function windowsShellKind(shell: string): WindowsShellKind {
  if (shell.startsWith(WSL_PREFIX)) return 'wsl'
  const base = win32.basename(shell).toLowerCase()
  if (base === 'powershell.exe' || base === 'pwsh.exe') return 'powershell'
  if (base === 'cmd.exe') return 'cmd'
  // Only Git's bash can be on the list (System32\bash.exe, WSL's legacy
  // launcher, is never detected), so any bash.exe here is Git Bash.
  if (base === 'bash.exe') return 'gitbash'
  return 'other'
}

/**
 * A tab title for a Windows shell-list entry, in the style of the macOS/Linux
 * process-name titles: powershell, pwsh, cmd, bash, or the WSL distro's name.
 */
export function windowsShellTitle(shell: string): string {
  if (shell.startsWith(WSL_PREFIX)) return shell.slice(WSL_PREFIX.length)
  return win32.basename(shell).replace(/\.exe$/i, '').toLowerCase()
}

/** Directories on PATH, unquoted. */
function pathDirs(): string[] {
  return (process.env.PATH ?? '')
    .split(';')
    .map((entry) => entry.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean)
}

/**
 * The ssh client for Connections on Windows, or undefined if none is
 * installed. node-pty only finds a bare name on PATH when it ends in ".exe"
 * (plain "ssh" fails with "File not found"), so resolve it here: ssh.exe on
 * PATH first — the one typing `ssh` in PowerShell runs — then the OpenSSH
 * client Windows ships in System32.
 */
export function findWindowsSsh(): string | undefined {
  const candidates = pathDirs().map((dir) => join(dir, 'ssh.exe'))
  candidates.push(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe'))
  return candidates.find((exe) => existsSync(exe))
}

/** PowerShell 7+ (pwsh.exe): on PATH (incl. the Store alias) or its default folder. */
function findPwsh(): string | undefined {
  const candidates = pathDirs().map((dir) => join(dir, 'pwsh.exe'))
  if (process.env.ProgramFiles) {
    candidates.push(join(process.env.ProgramFiles, 'PowerShell', '7', 'pwsh.exe'))
  }
  return candidates.find((exe) => existsSync(exe))
}

/**
 * Git Bash (Git for Windows' bin\bash.exe): found from git.exe on PATH
 * (<Git>\cmd\git.exe or <Git>\mingw64\bin\git.exe) or in the default
 * per-machine / per-user install folders.
 */
function findGitBash(): string | undefined {
  const candidates: string[] = []
  for (const dir of pathDirs()) {
    if (!existsSync(join(dir, 'git.exe'))) continue
    candidates.push(resolve(dir, '..', 'bin', 'bash.exe'), resolve(dir, '..', '..', 'bin', 'bash.exe'))
  }
  const { ProgramFiles, LOCALAPPDATA } = process.env
  const programFilesX86 = process.env['ProgramFiles(x86)']
  if (ProgramFiles) candidates.push(join(ProgramFiles, 'Git', 'bin', 'bash.exe'))
  if (programFilesX86) candidates.push(join(programFilesX86, 'Git', 'bin', 'bash.exe'))
  if (LOCALAPPDATA) candidates.push(join(LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe'))
  return candidates.find((exe) => existsSync(exe))
}

function wslExe(): string {
  return join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wsl.exe')
}

/**
 * Installed WSL distros, read from the registry (no WSL process is started).
 * Docker/Rancher Desktop's internal VMs are skipped — Windows Terminal hides
 * them too; they are not shells anyone means to open.
 */
function wslDistros(): string[] {
  if (!existsSync(wslExe())) return []
  try {
    const out = execFileSync(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss', '/s', '/v', 'DistributionName'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    const names: string[] = []
    for (const line of out.split(/\r?\n/)) {
      const name = line.match(/^\s+DistributionName\s+REG_SZ\s+(.+?)\s*$/)?.[1]
      if (name && /^[\w.-]+$/.test(name) && !/^(docker|rancher)-desktop/i.test(name)) names.push(name)
    }
    return names
  } catch {
    // No Lxss key (WSL never set up) or reg.exe unavailable.
    return []
  }
}

let cachedShells: string[] | undefined

/**
 * The local shells to offer on Windows, Windows PowerShell first (the
 * default). Detected once per run: PowerShell 7, Git Bash and WSL distros
 * appear only when installed, so the picker never offers a dead entry.
 */
export function windowsShells(): string[] {
  if (!cachedShells) {
    const pwsh = findPwsh()
    const gitBash = findGitBash()
    cachedShells = [
      'powershell.exe',
      ...(pwsh ? [pwsh] : []),
      'cmd.exe',
      ...(gitBash ? [gitBash] : []),
      ...wslDistros().map((name) => WSL_PREFIX + name)
    ]
  }
  return cachedShells
}

/**
 * How to start a Windows shell-list entry. PowerShell, cmd and Git Bash get
 * the folder report (above); Git Bash runs as a login shell like Git's own
 * launcher does, so ~/.bash_profile and Git's /etc/profile set up PATH and the
 * prompt; a WSL entry starts that distro.
 */
export function windowsShellLaunch(
  shell: string,
  env: Record<string, string | undefined>
): { file: string; args: string[]; env: Record<string, string | undefined> } {
  switch (windowsShellKind(shell)) {
    case 'powershell':
      return { file: shell, args: ['-NoExit', '-Command', POWERSHELL_CWD_HOOK], env }
    case 'cmd':
      return { file: shell, args: [], env: cmdPromptEnv(env) }
    case 'gitbash':
      return { file: shell, args: ['--login', '-i'], env: bashPromptEnv(env) }
    case 'wsl':
      return { file: wslExe(), args: ['-d', shell.slice(WSL_PREFIX.length)], env }
    default:
      return { file: shell, args: [], env }
  }
}

/**
 * Wraps whatever `prompt` the user's profile defined so it also reports the
 * current folder. Passed as `-NoExit -Command <hook>`: it runs *after* the
 * profile, and as inline text rather than a .ps1 file, so execution policy
 * can't block it. It calls the original prompt first (so `$?` is still the
 * status of the user's last command, which prompt themes display), and any
 * error inside is swallowed so it can never break the prompt.
 *
 * Deliberately free of double quotes and backslashes: it travels through
 * Windows command-line quoting as a single argument.
 */
export const POWERSHELL_CWD_HOOK = [
  '$global:__GrimoirePrompt = $function:prompt;',
  'function global:prompt {',
  '$p = & $global:__GrimoirePrompt;',
  'try {',
  '$l = $ExecutionContext.SessionState.Path.CurrentLocation;',
  "if ($l.Provider.Name -eq 'FileSystem') { $p = -join ([char]27, ']9;9;', $l.ProviderPath, [char]7, $p) }",
  '} catch {}',
  '$p',
  '}'
].join(' ')

/**
 * Git Bash's equivalent, run by bash before each prompt (PROMPT_COMMAND). It
 * turns Git Bash's /c/Users/me into C:\Users\me itself — no process per
 * prompt — and only asks cygpath for paths outside a drive (e.g. /usr).
 * A ~/.bashrc that *replaces* PROMPT_COMMAND turns this off (folder tracking
 * just stops); the common "PROMPT_COMMAND=...; $PROMPT_COMMAND" keeps it.
 */
const BASH_CWD_PROMPT_COMMAND = [
  '__grimoire_d="$PWD"',
  'case "$__grimoire_d" in' +
    ' /[a-zA-Z]) __grimoire_d="${__grimoire_d:1:1}:/" ;;' +
    ' /[a-zA-Z]/*) __grimoire_d="${__grimoire_d:1:1}:${__grimoire_d:2}" ;;' +
    ' *) __grimoire_d="$(cygpath -w "$__grimoire_d" 2>/dev/null)" ;;' +
    ' esac',
  // bash sees: printf '\033]9;9;%s\033\\' "${__grimoire_d//\//\\}"
  "printf '\\033]9;9;%s\\033\\\\' \"${__grimoire_d//\\//\\\\}\""
].join('; ')

/** The environment for a Git Bash tab: PROMPT_COMMAND reports the folder first. */
function bashPromptEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PROMPT_COMMAND') ?? 'PROMPT_COMMAND'
  const current = env[key]
  if (current?.includes('__grimoire_d')) return env
  return { ...env, [key]: current ? `${BASH_CWD_PROMPT_COMMAND}; ${current}` : BASH_CWD_PROMPT_COMMAND }
}

/** cmd.exe's prompt code for "report the folder": ESC ] 9 ; 9 ; <path> ESC \ */
const CMD_CWD_PROMPT = '$e]9;9;$P$e\\'

/**
 * The environment for a cmd.exe tab: PROMPT gains the folder report in front
 * of the user's own prompt (or cmd's default, $P$G), which is unchanged.
 */
export function cmdPromptEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  // Windows variable names are case-insensitive; keep whatever casing exists.
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PROMPT') ?? 'PROMPT'
  const current = env[key] || '$P$G'
  if (current.startsWith(CMD_CWD_PROMPT)) return env
  return { ...env, [key]: CMD_CWD_PROMPT + current }
}

const OSC = '\x1b]'
// An unterminated sequence longer than this is not a folder report; drop it
// rather than buffer a runaway stream.
const MAX_PENDING = 4096
// "C:\…" or "\\server\share…" — never a POSIX path from an ssh session.
const WINDOWS_ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\])/

/** file://host/C:/Users/me → C:\Users\me ('' if it isn't a Windows file URL). */
function fileUrlToWindowsPath(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol !== 'file:') return ''
    return decodeURIComponent(u.pathname).replace(/^\/(?=[A-Za-z]:)/, '').replace(/\//g, '\\')
  } catch {
    return ''
  }
}

/**
 * Follows the folder a Windows shell reports in its output: OSC 9;9 (what our
 * hooks emit — Windows Terminal's convention) or OSC 7 (a file:// URL, which
 * some prompt themes emit). Output arrives in arbitrary chunks, so a sequence
 * cut off at the end of one chunk is completed by the next.
 *
 * A report is only a claim — any program can print these bytes — so whoever
 * uses `cwd` must first check it is an existing directory.
 */
export class CwdTracker {
  /** The last folder reported, or '' before the first prompt. */
  cwd = ''
  private pending = ''

  feed(chunk: string): void {
    const text = this.pending + chunk
    this.pending = ''
    let start = text.indexOf(OSC)
    while (start !== -1) {
      // An OSC ends at BEL or at ST (ESC \), whichever comes first.
      const bel = text.indexOf('\x07', start + 2)
      const st = text.indexOf('\x1b\\', start + 2)
      const end = bel !== -1 && (st === -1 || bel < st) ? bel : st
      if (end === -1) {
        if (text.length - start <= MAX_PENDING) this.pending = text.slice(start)
        return
      }
      this.onOsc(text.slice(start + 2, end))
      start = text.indexOf(OSC, end + 1)
    }
    // A lone trailing ESC may be the first half of the next chunk's OSC.
    if (text.endsWith('\x1b')) this.pending = '\x1b'
  }

  private onOsc(payload: string): void {
    let path = ''
    if (payload.startsWith('9;9;')) path = payload.slice(4).replace(/^"(.*)"$/, '$1')
    else if (payload.startsWith('7;')) path = fileUrlToWindowsPath(payload.slice(2))
    if (WINDOWS_ABSOLUTE.test(path)) this.cwd = path
  }
}
