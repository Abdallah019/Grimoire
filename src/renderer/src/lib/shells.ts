import type { TFn } from './i18n'

/** POSIX shell quoting: bare when safe, else single quotes ('it'\''s'). */
function posixQuote(path: string): string {
  return /^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replace(/'/g, `'\\''`)}'`
}

/**
 * A dropped file's path, written the way the pane's shell reads it (the shell
 * is a shell-list entry; undefined = the default). Quoted only when needed.
 * On Windows, Git Bash gets /c/… and WSL /mnt/c/…; PowerShell and cmd keep the
 * Windows path in double quotes (Windows paths can't contain "), except that
 * PowerShell needs single quotes when the path has $ or ` in it, which it
 * would otherwise expand. macOS/Linux use POSIX quoting.
 */
export function shellPath(path: string, shell: string | undefined, platform: string): string {
  if (platform !== 'win32') return posixQuote(path)
  const s = shell ?? ''
  const wsl = s.startsWith('wsl:')
  if (wsl || /[\\/]git[\\/]bin[\\/]bash\.exe$/i.test(s)) {
    const drive = path.match(/^([A-Za-z]):\\(.*)$/)
    const posix = drive
      ? `${wsl ? '/mnt/' : '/'}${drive[1].toLowerCase()}/${drive[2].replace(/\\/g, '/')}`
      : path.replace(/\\/g, '/')
    return posixQuote(posix)
  }
  if (!/[\s&()[\]{}^=;!'+,`~$%@#]/.test(path)) return path
  const isCmd = /(^|[\\/])cmd\.exe$/i.test(s)
  if (!isCmd && /[$`]/.test(path)) return `'${path.replace(/'/g, "''")}'`
  return `"${path}"`
}

/**
 * Friendly name for a shell-list entry from main (a path, a bare Windows exe
 * name, or "wsl:<distro>"). Windows shells get the names Windows Terminal
 * uses for them; elsewhere it's the program name (zsh, bash, fish).
 */
export function shellLabel(shell: string, t: TFn): string {
  if (shell.startsWith('wsl:')) return `${shell.slice(4)} (WSL)`
  if (/[\\/]git[\\/]bin[\\/]bash\.exe$/i.test(shell)) return 'Git Bash'
  const base = (shell.split(/[\\/]/).pop() || shell).replace(/\.exe$/i, '')
  switch (base.toLowerCase()) {
    case 'powershell':
      return 'Windows PowerShell'
    case 'pwsh':
      return 'PowerShell 7'
    case 'cmd':
      return t('shell.cmd', 'Command Prompt')
    default:
      return base
  }
}
