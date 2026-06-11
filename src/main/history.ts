import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CAP = 500

/**
 * Best-effort read of the user's shell history (local files only, ADR 0003).
 * Returns deduped commands, most recent first, capped at CAP.
 */
export async function readShellHistory(): Promise<string[]> {
  const home = homedir()
  const candidates =
    process.platform === 'win32'
      ? [
          join(
            process.env.APPDATA ?? join(home, 'AppData', 'Roaming'),
            'Microsoft',
            'Windows',
            'PowerShell',
            'PSReadLine',
            'ConsoleHost_history.txt'
          )
        ]
      : [
          join(home, '.zsh_history'),
          join(home, '.bash_history'),
          join(home, '.local', 'share', 'fish', 'fish_history')
        ]

  const seen = new Set<string>()
  const out: string[] = []

  for (const file of candidates) {
    let raw: string
    try {
      raw = await readFile(file, 'utf8')
    } catch {
      continue
    }
    const isFish = file.endsWith('fish_history')
    const lines = raw.split('\n')
    // Most recent entries are at the end of the file — walk backwards.
    for (let i = lines.length - 1; i >= 0 && out.length < CAP; i--) {
      let line = lines[i]
      if (!line) continue
      if (isFish) {
        const m = line.match(/^- cmd: (.*)$/)
        if (!m) continue
        line = m[1]
      } else {
        // zsh extended format: ": 1700000000:0;command"
        const m = line.match(/^: \d+:\d+;(.*)$/)
        if (m) line = m[1]
      }
      line = line.trim()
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
