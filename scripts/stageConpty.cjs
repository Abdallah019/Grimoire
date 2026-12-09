const { copyFileSync, existsSync, mkdirSync } = require('node:fs')
const path = require('node:path')

/**
 * Stage node-pty's bundled conpty.dll where its native addon looks for it.
 *
 * node-pty ships a standalone ConPTY (from the Windows Terminal project) that is
 * far newer than the one built into Windows, and `useConptyDll` selects it. The
 * addon loads it by a path relative to itself — `<addon dir>/conpty/conpty.dll`
 * (src/win/conpty.cc) — and the addon dir is whichever of build/Release,
 * build/Debug or prebuilds/<platform>-<arch> `loadNativeModule` found first.
 * Building node-pty from source (what `electron-builder install-app-deps` does)
 * produces build/Release, which wins the lookup — but the dll only ships under
 * prebuilds/, so passthrough would fail with "Cannot find conpty.dll".
 *
 * Copying it next to the built addon is what makes `useConptyDll` usable. See
 * `conptyPassthroughAvailable()` in src/main/pty.ts, which refuses passthrough
 * when the dll is missing so the app degrades to Windows' own ConPTY instead of
 * failing to open a terminal.
 *
 * No-op off Windows and when the dll is already in place, so it is safe to run
 * from postinstall on every platform.
 *
 * It runs twice: from postinstall (so `npm run dev` gets passthrough), and as
 * electron-builder's `afterExtract` hook. The hook matters: while packaging,
 * electron-builder may rebuild node-pty from source, which deletes build/ — and
 * the staged dll with it — so a dll staged earlier is not guaranteed to ship (a
 * 0.21.0 build shipped without it, silently losing passthrough). afterExtract
 * runs after that rebuild step and before the app's files are copied in.
 */
function stageConpty() {
  if (process.platform !== 'win32') return

  const ptyRoot = path.join(__dirname, '..', 'node_modules', 'node-pty')
  const from = path.join(ptyRoot, 'prebuilds', `win32-${process.arch}`, 'conpty')
  const to = path.join(ptyRoot, 'build', 'Release', 'conpty')

  // Nothing to stage when node-pty is absent, ships no prebuilt dll for this
  // arch, or was loaded straight from prebuilds/ (no build/Release to shadow it).
  if (!existsSync(from) || !existsSync(path.join(ptyRoot, 'build', 'Release'))) return

  mkdirSync(to, { recursive: true })
  // OpenConsole.exe is the console host conpty.dll launches; both must travel.
  for (const file of ['conpty.dll', 'OpenConsole.exe']) {
    const src = path.join(from, file)
    if (existsSync(src)) copyFileSync(src, path.join(to, file))
  }
}

// electron-builder hook (electron-builder.yml → afterExtract); ignores its context.
module.exports = () => stageConpty()

// Run directly (postinstall): `node scripts/stageConpty.cjs`.
if (require.main === module) stageConpty()
