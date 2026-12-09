import type { TFn } from './i18n'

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
