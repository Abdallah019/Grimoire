import { execFile } from 'node:child_process'
import { app } from 'electron'
import { OPEN_FOLDER_SWITCH } from './openFolderArg'

/**
 * File Explorer's "Open in Grimoire" right-click entry (Windows only, opt-in
 * from Settings). Per-user registry keys, so no admin rights are needed:
 *
 *   HKCU\Software\Classes\Directory\shell\Grimoire              — on a folder
 *   HKCU\Software\Classes\Directory\Background\shell\Grimoire   — inside one
 *   HKCU\Software\Classes\Drive\shell\Grimoire                  — on a drive
 *
 * each running `"<Grimoire.exe>" --open-folder "%V\."`. The Windows uninstaller
 * deletes them (build/installer.nsh). Only offered in an installed app: a dev
 * build's exe is Electron itself.
 */

const KEYS = [
  'HKCU\\Software\\Classes\\Directory\\shell\\Grimoire',
  'HKCU\\Software\\Classes\\Directory\\Background\\shell\\Grimoire',
  'HKCU\\Software\\Classes\\Drive\\shell\\Grimoire'
]

export type ExplorerMenuState = 'on' | 'off' | 'unsupported'

function reg(args: string[]): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile('reg.exe', args, { windowsHide: true, timeout: 5000 }, (err, stdout) =>
      resolve({ ok: !err, stdout: String(stdout) })
    )
  })
}

function supported(): boolean {
  return process.platform === 'win32' && app.isPackaged
}

function command(): string {
  return `"${app.getPath('exe')}" ${OPEN_FOLDER_SWITCH} "%V\\."`
}

/** 'on' when every key exists and points at this Grimoire.exe. */
export async function getExplorerMenu(): Promise<ExplorerMenuState> {
  if (!supported()) return 'unsupported'
  for (const key of KEYS) {
    const { ok, stdout } = await reg(['query', `${key}\\command`, '/ve'])
    if (!ok || !stdout.includes(command())) return 'off'
  }
  return 'on'
}

/** Add or remove the entries; resolves to the resulting state. */
export async function setExplorerMenu(enabled: boolean): Promise<ExplorerMenuState> {
  if (!supported()) return 'unsupported'
  if (enabled) {
    const exe = app.getPath('exe')
    for (const key of KEYS) {
      await reg(['add', key, '/ve', '/d', 'Open in Grimoire', '/f'])
      await reg(['add', key, '/v', 'Icon', '/d', exe, '/f'])
      await reg(['add', `${key}\\command`, '/ve', '/d', command(), '/f'])
    }
  } else {
    for (const key of KEYS) await reg(['delete', key, '/f'])
  }
  return getExplorerMenu()
}
