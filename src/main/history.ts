import { open, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CAP = 500
const TAIL_BYTES = 5_000_000

/** Read at most the last TAIL_BYTES of a file — recent entries live at the end. */
async function readTail(path: string): Promise<string> {
  const size = (await stat(path)).size
  if (size <= TAIL_BYTES) return readFile(path, 'utf8')
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.alloc(TAIL_BYTES)
    await handle.read(buffer, 0, TAIL_BYTES, size - TAIL_BYTES)
    const text = buffer.toString('utf8')
    // Drop the (likely partial) first line.
    return text.slice(text.indexOf('\n') + 1)
  } finally {
    await handle.close()
  }
}

const ZSH_HEADER = /^: \d+:\d+;(.*)$/

/**
 * Group raw history lines into commands. zsh's extended format writes one
 * header line per entry (": ts:dur;cmd") with multi-line commands continued
 * on following lines (each fragment ending in a backslash) — those fragments
 * must be folded into their entry, not treated as commands themselves.
 */
function parseEntries(raw: string, format: 'zsh-or-bash' | 'fish'): string[] {
  const entries: string[] = []
  let current: string | null = null
  for (const line of raw.split('\n')) {
    if (format === 'fish') {
      const m = line.match(/^- cmd: (.*)$/)
      if (m) entries.push(m[1])
      continue
    }
    const header = line.match(ZSH_HEADER)
    if (header) {
      if (current !== null) entries.push(current)
      current = header[1]
    } else if (current !== null && current.endsWith('\\')) {
      current = `${current.slice(0, -1)} ${line}`
    } else {
      if (current !== null) entries.push(current)
      current = null
      // plain bash history: every line is its own entry
      if (line) entries.push(line)
    }
  }
  if (current !== null) entries.push(current)
  return entries
}

/**
 * PSReadLine writes one command per line (CRLF on Windows). A multi-line
 * command is saved with a backtick ending every line but its last — the same
 * rule PSReadLine itself uses to read the file back. Fold those lines into one
 * entry so the picker offers the whole command, not its fragments.
 */
function parsePowerShellEntries(raw: string): string[] {
  const entries: string[] = []
  let current: string | null = null
  for (const line of raw.split(/\r?\n/)) {
    const continues = line.endsWith('`')
    const text = continues ? line.slice(0, -1) : line
    current = current === null ? text : `${current}\n${text}`
    if (!continues) {
      if (current) entries.push(current)
      current = null
    }
  }
  if (current) entries.push(current)
  return entries
}

/**
 * Best-effort read of the user's shell history (local files only, ADR 0003).
 * Returns deduped commands, most recent first, capped at CAP.
 */
export async function readShellHistory(): Promise<string[]> {
  const home = homedir()
  const candidates: Array<{ path: string; format: 'zsh-or-bash' | 'fish' | 'powershell' }> =
    process.platform === 'win32'
      ? [
          // Windows PowerShell and PowerShell 7 share this PSReadLine file.
          {
            path: join(
              process.env.APPDATA ?? join(home, 'AppData', 'Roaming'),
              'Microsoft',
              'Windows',
              'PowerShell',
              'PSReadLine',
              'ConsoleHost_history.txt'
            ),
            format: 'powershell'
          },
          // Git Bash keeps a plain bash history in the Windows home folder.
          { path: join(home, '.bash_history'), format: 'zsh-or-bash' }
        ]
      : [
          { path: join(home, '.zsh_history'), format: 'zsh-or-bash' },
          { path: join(home, '.bash_history'), format: 'zsh-or-bash' },
          { path: join(home, '.local', 'share', 'fish', 'fish_history'), format: 'fish' }
        ]

  const seen = new Set<string>()
  const out: string[] = []

  for (const { path, format } of candidates) {
    let raw: string
    try {
      raw = await readTail(path)
    } catch {
      continue
    }
    const entries = format === 'powershell' ? parsePowerShellEntries(raw) : parseEntries(raw, format)
    // Most recent entries are at the end of the file — walk backwards.
    for (let i = entries.length - 1; i >= 0 && out.length < CAP; i--) {
      const line = entries[i].trim()
      if (line.length < 3 || line.length > 500) continue
      if (line.includes('�')) continue // zsh metafied bytes mangled by utf8 decode
      if (seen.has(line)) continue
      seen.add(line)
      out.push(line)
    }
    if (out.length >= CAP) break
  }
  return out
}
