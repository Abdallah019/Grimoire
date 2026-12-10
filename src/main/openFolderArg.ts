import { resolve } from 'node:path'

/**
 * The command-line switch File Explorer's "Open in Grimoire" passes
 * (explorerMenu.ts): `Grimoire.exe --open-folder "<folder>\."`. The trailing
 * `\.` keeps a drive root like "C:\" from ending the argument in `\"`, which
 * Windows' argument parsing would read as an escaped quote.
 */
export const OPEN_FOLDER_SWITCH = '--open-folder'

/**
 * The folder asked for on a command line, normalized ("C:\Users\me\." →
 * "C:\Users\me"), or '' when none. Accepts the value as the next argument or
 * as `--open-folder=<dir>`. Pure — the caller checks that it exists.
 */
export function openFolderFromArgv(argv: readonly string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    let value: string | undefined
    if (arg === OPEN_FOLDER_SWITCH) value = argv[i + 1]
    else if (arg.startsWith(`${OPEN_FOLDER_SWITCH}=`)) value = arg.slice(OPEN_FOLDER_SWITCH.length + 1)
    if (value === undefined) continue
    const trimmed = value.trim().replace(/^"(.*)"$/, '$1')
    // Must be absolute: a relative value would resolve against whatever
    // directory Grimoire happened to start in.
    if (!/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(trimmed)) return ''
    return resolve(trimmed)
  }
  return ''
}
