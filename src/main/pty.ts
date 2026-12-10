import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import * as pty from 'node-pty'
import type { WebContents } from 'electron'
import { IPC } from '../shared/ipc'
import { SSH_NOT_FOUND_ERROR } from '../shared/types'
import { currentSettings } from './settings'
import type { PtyCreateOptions, PtyCreated } from '../shared/types'
import {
  CwdTracker,
  findWindowsSsh,
  windowsShellKind,
  windowsShellLaunch,
  windowsShellTitle,
  windowsShells
} from './windowsShell'
import type { WindowsShellKind } from './windowsShell'

/** The OS's default shell: Windows PowerShell, or the user's $SHELL. */
function systemShell(): string {
  if (process.platform === 'win32') return 'powershell.exe'
  return process.env.SHELL || '/bin/bash'
}

/** The shell for a tab that didn't ask for one: Settings' choice, else the OS's. */
function defaultShell(): string {
  return listShells()[0]
}

/**
 * Whether we can run ConPTY in **passthrough** mode, using the standalone
 * conpty.dll node-pty bundles instead of the one built into Windows.
 *
 * This is the difference between a usable and an unusable terminal for
 * full-screen TUIs. Windows' own ConPTY does not forward what the program
 * printed: it paints the program's output into a console screen buffer of its
 * own and re-serializes that buffer as absolute cursor moves (`ESC[43;1H`…).
 * Everything that scrolls past the top of that buffer is simply dropped, and
 * requests to switch to the alternate screen never arrive at all — so a chat
 * UI ends up as a mix of stale rows from before it started and freshly painted
 * ones at the bottom, with no scrollback behind it. The bundled dll (from the
 * Windows Terminal project, far newer than Windows 10's) passes the program's
 * own escape sequences straight through, which is what every Unix pty does and
 * what makes the app behave the same as it does on macOS.
 *
 * Gated on the dll actually being on disk: node-pty's addon loads it from a
 * path relative to itself and *throws* when it is missing, which would leave
 * the user with no terminal at all. Absent it we fall back to Windows' ConPTY,
 * which is degraded but works — see `scripts/stageConpty.cjs` (which puts the
 * dll there) and `windowsPtyInfo` (the matching xterm-side workarounds).
 */
let conptyPassthrough: boolean | undefined

export function conptyPassthroughAvailable(): boolean {
  if (process.platform !== 'win32') return false
  if (conptyPassthrough !== undefined) return conptyPassthrough
  conptyPassthrough = false
  try {
    // Resolve through node-pty itself: in a packaged app it lives in
    // app.asar.unpacked, so guessing the path from __dirname would miss.
    const require_ = createRequire(__filename)
    const ptyRoot = dirname(require_.resolve('node-pty/package.json'))
    // Mirrors node-pty's own lookup order (lib/utils.ts loadNativeModule) and
    // the addon's `<addon dir>/conpty/conpty.dll` (src/win/conpty.cc).
    for (const dir of ['build/Release', 'build/Debug', `prebuilds/win32-${process.arch}`]) {
      if (!existsSync(join(ptyRoot, dir, 'conpty.node'))) continue
      conptyPassthrough = existsSync(join(ptyRoot, dir, 'conpty', 'conpty.dll'))
      break
    }
  } catch {
    // node-pty not resolvable from here; keep the built-in ConPTY.
  }
  return conptyPassthrough
}

/**
 * The shells the user may launch, default first. On macOS/Linux this is the
 * OS-sanctioned list from /etc/shells (the same allowlist `chsh` honors); the
 * user's $SHELL is forced to the front even if /etc/shells omits it. On
 * Windows it is Windows PowerShell and cmd plus whichever of PowerShell 7, Git
 * Bash and WSL distros are installed (windowsShell.ts). This list is BOTH what
 * the new-tab picker offers and what `create` validates against, so the
 * renderer can never ask main to spawn an arbitrary binary.
 */
export function listShells(): string[] {
  const installed = installedShells()
  // Settings' default shell goes first — but only if it's still installed.
  const preferred = currentSettings().defaultShell
  if (preferred && installed.includes(preferred)) {
    return [preferred, ...installed.filter((s) => s !== preferred)]
  }
  return installed
}

/** Every shell that can be launched here, the OS default first. */
function installedShells(): string[] {
  const def = systemShell()
  if (process.platform === 'win32') {
    return [...new Set([def, ...windowsShells()])]
  }
  try {
    const fromEtc = readFileSync('/etc/shells', 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
    return [...new Set([def, ...fromEtc])]
  } catch {
    return [def]
  }
}

/**
 * Args for the local default shell. Launch it as a LOGIN shell on macOS/Linux,
 * exactly as Terminal.app, iTerm2, and VS Code do. Without `-l`, the shell skips
 * /etc/zprofile (and ~/.zprofile / ~/.bash_profile), so macOS's path_helper never
 * runs and PATH omits /usr/local/bin, /opt/homebrew/bin, nvm/volta, etc. — making
 * `node`, `npm`, and friends "command not found" even though a normal terminal
 * (which uses a login shell) finds them. Electron launched from the GUI inherits
 * a minimal PATH, so the login profiles are what repopulate it.
 *
 * Windows shells each have their own launch (windowsShellLaunch): PowerShell
 * and cmd get the prompt hook that reports their folder, Git Bash runs as a
 * login shell, and WSL entries start their distro.
 */
const UNIX_LOGIN_SHELL_ARGS = ['-l']

/**
 * `dir` if it is an existing directory, else undefined. A restored tab may
 * point at a folder deleted since, and on Windows a pty asked to start in a
 * missing folder fails outright instead of falling back.
 */
function existingDir(dir: string | undefined): string | undefined {
  if (!dir) return undefined
  try {
    return statSync(dir).isDirectory() ? dir : undefined
  } catch {
    return undefined
  }
}

/**
 * Split an ssh-options string into argv, honoring single/double quotes even
 * when adjacent to text (e.g. -oProxyCommand="a b" → one token). Quotes are
 * consumed; whitespace outside quotes separates tokens.
 */
function tokenizeArgs(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return []
  const out: string[] = []
  let cur = ''
  let started = false
  let quote: '"' | "'" | null = null
  for (const ch of raw) {
    if (quote) {
      if (ch === quote) quote = null
      else cur += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      started = true
    } else if (/\s/.test(ch)) {
      if (started) out.push(cur)
      cur = ''
      started = false
    } else {
      cur += ch
      started = true
    }
  }
  if (started) out.push(cur)
  return out
}

export class PtyManager {
  private readonly ptys = new Map<string, pty.IPty>()
  private readonly titleTimers = new Map<string, NodeJS.Timeout>()
  private readonly bySender = new Map<WebContents, Set<string>>()
  /** pid → pty id, for cwd lookup */
  private readonly pidToId = new Map<number, string>()
  /** Track whether a pty is an ssh session (cwd lookup is meaningless for remote). */
  private readonly sshIds = new Set<string>()
  /** Windows: the folder each local PowerShell/cmd pty last reported. */
  private readonly cwdTrackers = new Map<string, CwdTracker>()

  create(opts: PtyCreateOptions, sender: WebContents): PtyCreated {
    if (opts.sshHost !== undefined) {
      const host = opts.sshHost.trim()
      // Connection files are importable; a host starting with "-" would be
      // parsed by ssh as an option (-oProxyCommand=…) instead of a destination.
      if (!host || host.startsWith('-')) throw new Error('Invalid ssh host')
      opts = { ...opts, sshHost: host }
    }
    // ADR 0002: connections run the system `ssh` binary; no SSH library, no credentials.
    // Extra options (port-forwards, -p, -J…) come first; "--" then makes ssh treat
    // the value strictly as a destination, never an option.
    // A requested shell must be on the allowlist; otherwise fall back to the
    // default so a tampered renderer can't run an arbitrary command.
    const localShell =
      opts.shell && listShells().includes(opts.shell) ? opts.shell : defaultShell()
    const windowsKind: WindowsShellKind =
      process.platform === 'win32' && !opts.sshHost ? windowsShellKind(localShell) : 'other'
    const baseEnv = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
    const sshFile = opts.sshHost && process.platform === 'win32' ? findWindowsSsh() : 'ssh'
    if (opts.sshHost && !sshFile) throw new Error(SSH_NOT_FOUND_ERROR)
    const { file, args, env } = opts.sshHost
      ? { file: sshFile ?? 'ssh', args: [...tokenizeArgs(opts.sshOptions), '--', opts.sshHost], env: baseEnv }
      : process.platform === 'win32'
        ? windowsShellLaunch(localShell, baseEnv)
        : { file: localShell, args: [...UNIX_LOGIN_SHELL_ARGS], env: baseEnv }
    const spawnOptions = {
      name: 'xterm-256color',
      cols: opts.cols,
      rows: opts.rows,
      cwd: existingDir(opts.cwd) ?? homedir(),
      env
    }
    // `useConptyDll` is still flagged experimental upstream, and a dll that is
    // present but unloadable throws here — a dead pane is a worse outcome than
    // Windows' degraded ConPTY, so fall back rather than propagate.
    let proc: pty.IPty
    if (conptyPassthroughAvailable()) {
      try {
        proc = pty.spawn(file, args, { ...spawnOptions, useConptyDll: true })
      } catch {
        conptyPassthrough = false
        proc = pty.spawn(file, args, spawnOptions)
      }
    } else {
      proc = pty.spawn(file, args, spawnOptions)
    }
    const id = randomUUID()
    this.ptys.set(id, proc)
    if (opts.sshHost) this.sshIds.add(id)
    if (proc.pid) this.pidToId.set(proc.pid, id)
    // PowerShell, cmd and Git Bash carry the folder-reporting hook; WSL doesn't.
    const cwdTracker =
      windowsKind === 'powershell' || windowsKind === 'cmd' || windowsKind === 'gitbash'
        ? new CwdTracker()
        : undefined
    if (cwdTracker) this.cwdTrackers.set(id, cwdTracker)

    // Closing the window must reap its shells: on macOS the app outlives the
    // window, and will-quit alone would leave ptys + pollers running forever.
    let senderPtys = this.bySender.get(sender)
    if (!senderPtys) {
      senderPtys = new Set()
      this.bySender.set(sender, senderPtys)
      sender.once('destroyed', () => {
        const ids = this.bySender.get(sender)
        this.bySender.delete(sender)
        for (const ptyId of ids ?? []) this.kill(ptyId)
      })
    }
    senderPtys.add(id)
    const forgetSenderPty = (): void => {
      this.bySender.get(sender)?.delete(id)
    }

    proc.onData((data) => {
      cwdTracker?.feed(data)
      if (!sender.isDestroyed()) sender.send(IPC.PtyData, id, data)
    })
    proc.onExit(({ exitCode }) => {
      this.clearTitleTimer(id)
      this.ptys.delete(id)
      if (proc.pid) this.pidToId.delete(proc.pid)
      this.sshIds.delete(id)
      this.cwdTrackers.delete(id)
      forgetSenderPty()
      if (!sender.isDestroyed()) sender.send(IPC.PtyExit, id, exitCode)
    })

    // Poll the foreground process name so tabs can show "vim", "npm", "ssh"…
    // even when the shell never emits OSC title sequences. Not on Windows:
    // node-pty can't see a Windows pty's foreground process (its `process` is
    // only the terminal name, "xterm-256color"), so there the tab is named
    // after the shell once instead — any title the shell or a program sets
    // itself (OSC 0/2) still replaces it.
    const pollTitles = process.platform !== 'win32'
    if (!pollTitles) {
      const title = opts.sshHost ? 'ssh' : windowsShellTitle(localShell)
      // Deferred past this call's return, so the renderer is already
      // subscribed to titles for this pty when it arrives.
      setImmediate(() => {
        if (!sender.isDestroyed()) sender.send(IPC.PtyTitle, id, title)
      })
    }
    let lastTitle = ''
    const timer = setInterval(() => {
      if (sender.isDestroyed()) {
        this.kill(id)
        return
      }
      if (!pollTitles) return
      try {
        const title = proc.process
        if (title && title !== lastTitle) {
          lastTitle = title
          sender.send(IPC.PtyTitle, id, title)
        }
      } catch {
        // process may be mid-exit
      }
    }, 1500)
    this.titleTimers.set(id, timer)
    // Report the shell actually launched, so a tab opened with "the default"
    // keeps naming (and, when restored, relaunching) that shell even if the
    // default changes later.
    return { id, shell: opts.sshHost ? undefined : localShell }
  }

  private clearTitleTimer(id: string): void {
    const timer = this.titleTimers.get(id)
    if (timer) clearInterval(timer)
    this.titleTimers.delete(id)
  }

  write(id: string, data: string): void {
    this.ptys.get(id)?.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    // node-pty throws on non-positive dimensions (can occur mid-layout in the renderer).
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) return
    this.ptys.get(id)?.resize(cols, rows)
  }

  /** Make ConPTY drop its copy of the screen (node-pty: a no-op off Windows). */
  clear(id: string): void {
    try {
      this.ptys.get(id)?.clear()
    } catch {
      // pty may be mid-exit
    }
  }

  kill(id: string): void {
    const proc = this.ptys.get(id)
    if (!proc) return
    this.clearTitleTimer(id)
    this.ptys.delete(id)
    if (proc.pid) this.pidToId.delete(proc.pid)
    this.sshIds.delete(id)
    this.cwdTrackers.delete(id)
    try {
      proc.kill()
    } catch {
      // process may already be gone
    }
  }

  /**
   * Best-effort: return the current working directory of the shell running under
   * this pty id. Returns '' when unknown (ssh session, lookup failure).
   * macOS/Linux: uses lsof to read the cwd of the pty's child pid.
   * Windows: the folder the shell last reported via its prompt hook (PowerShell
   * and cmd only), provided it still exists as a directory.
   */
  getCwd(id: string): Promise<string> {
    // ssh panes: cwd is on the remote machine — meaningless locally.
    if (this.sshIds.has(id)) return Promise.resolve('')
    const proc = this.ptys.get(id)
    if (!proc || !proc.pid) return Promise.resolve('')
    const pid = proc.pid

    return new Promise((resolve) => {
      if (process.platform === 'win32') {
        // Any program can print a folder report, so only trust a real directory.
        const reported = this.cwdTrackers.get(id)?.cwd
        if (!reported) {
          resolve('')
          return
        }
        stat(reported)
          .then((s) => resolve(s.isDirectory() ? reported : ''))
          .catch(() => resolve(''))
        return
      }
      if (process.platform === 'darwin') {
        // lsof -a -p <pid> -d cwd -Fn  → line "n<path>"
        execFile(
          'lsof',
          ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'],
          { timeout: 2000 },
          (err, stdout) => {
            if (err || !stdout) { resolve(''); return }
            const line = stdout.split('\n').find((l) => l.startsWith('n'))
            resolve(line ? line.slice(1).trim() : '')
          }
        )
      } else {
        // Linux: /proc/<pid>/cwd is a symlink to the cwd
        import('node:fs/promises')
          .then((fsP) => fsP.readlink(`/proc/${pid}/cwd`))
          .then((cwd) => resolve(cwd))
          .catch(() => resolve(''))
      }
    })
  }

  killAll(): void {
    for (const id of [...this.ptys.keys()]) this.kill(id)
  }
}
