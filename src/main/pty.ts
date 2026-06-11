import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import * as pty from 'node-pty'
import type { WebContents } from 'electron'
import { IPC } from '../shared/ipc'
import type { PtyCreateOptions } from '../shared/types'

function defaultShell(): string {
  if (process.platform === 'win32') return 'powershell.exe'
  return process.env.SHELL || '/bin/bash'
}

export class PtyManager {
  private readonly ptys = new Map<string, pty.IPty>()
  private readonly titleTimers = new Map<string, NodeJS.Timeout>()
  private readonly bySender = new Map<WebContents, Set<string>>()

  create(opts: PtyCreateOptions, sender: WebContents): string {
    if (opts.sshHost !== undefined) {
      const host = opts.sshHost.trim()
      // Connection files are importable; a host starting with "-" would be
      // parsed by ssh as an option (-oProxyCommand=…) instead of a destination.
      if (!host || host.startsWith('-')) throw new Error('Invalid ssh host')
      opts = { ...opts, sshHost: host }
    }
    // ADR 0002: connections run the system `ssh` binary; no SSH library, no credentials.
    // "--" makes ssh treat the value strictly as a destination, never an option.
    const file = opts.sshHost ? 'ssh' : defaultShell()
    const args = opts.sshHost ? ['--', opts.sshHost] : []
    const proc = pty.spawn(file, args, {
      name: 'xterm-256color',
      cols: opts.cols,
      rows: opts.rows,
      cwd: homedir(),
      env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
    })
    const id = randomUUID()
    this.ptys.set(id, proc)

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
      if (!sender.isDestroyed()) sender.send(IPC.PtyData, id, data)
    })
    proc.onExit(({ exitCode }) => {
      this.clearTitleTimer(id)
      this.ptys.delete(id)
      forgetSenderPty()
      if (!sender.isDestroyed()) sender.send(IPC.PtyExit, id, exitCode)
    })

    // Poll the foreground process name so tabs can show "vim", "npm", "ssh"…
    // even when the shell never emits OSC title sequences.
    let lastTitle = ''
    const timer = setInterval(() => {
      if (sender.isDestroyed()) {
        this.kill(id)
        return
      }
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
    return id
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

  kill(id: string): void {
    const proc = this.ptys.get(id)
    if (!proc) return
    this.clearTitleTimer(id)
    this.ptys.delete(id)
    try {
      proc.kill()
    } catch {
      // process may already be gone
    }
  }

  killAll(): void {
    for (const id of [...this.ptys.keys()]) this.kill(id)
  }
}
