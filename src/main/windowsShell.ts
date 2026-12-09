import { win32 } from 'node:path'

/**
 * Windows shell integration — just enough for Grimoire to know which folder a
 * local PowerShell or cmd tab is in, so splits, new tabs and "Open in VS Code"
 * can follow it. macOS/Linux ask the OS (lsof, /proc); Windows has no API for
 * another process's working directory. So, exactly like Windows Terminal, the
 * shell announces its folder on every prompt with the OSC 9;9 escape sequence,
 * and main reads it back out of the pty's output (see CwdTracker).
 *
 * Nothing is typed into the session and no command is run on the user's
 * behalf (ADR 0002): the hook only changes what the prompt prints.
 */

export type WindowsShellKind = 'powershell' | 'cmd' | 'other'

/** Which kind of Windows shell a path launches. */
export function windowsShellKind(shell: string): WindowsShellKind {
  const base = win32.basename(shell).toLowerCase()
  if (base === 'powershell.exe' || base === 'pwsh.exe') return 'powershell'
  if (base === 'cmd.exe') return 'cmd'
  return 'other'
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
