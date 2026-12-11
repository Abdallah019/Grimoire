# Grimoire

A cross-platform desktop terminal (macOS / Windows / Linux) whose differentiator is a
built-in **library** of saved, parameterized commands and guided procedures:

- **Snippet** — a single saved command with `{{placeholder}}` slots. Run it from the
  command palette; the form pre-fills each placeholder with its last-used value, so an
  unchanged rerun is Enter → Enter → Enter.
- **Runbook** — an ordered checklist of steps (each a command and/or a note).
  Placeholders are filled once at the start; you advance step by step — the app types,
  you decide when a step is done.
- **Connection** — a saved host. Opening it starts a tab running the system `ssh`
  (your `~/.ssh/config` and keys; the app stores no credentials).

The vocabulary is defined in [CONTEXT.md](CONTEXT.md). The three binding design
decisions live in [docs/adr/](docs/adr/) — read them before changing anything they
cover (stack, execution model, security model).

## Installing

Grimoire ships as a normal per-platform installer:

| Platform | Installer | Installs to |
|---|---|---|
| **Windows** | `Grimoire Setup 0.28.2.exe` (NSIS) | `%LOCALAPPDATA%\Programs\Grimoire` |
| **macOS** | `Grimoire-0.28.2.dmg` | `/Applications/Grimoire.app` |

The installer is **built once on a build machine** (which has the source + a
compiler toolchain). The machines you actually run Grimoire on receive **only the
installer file** — no source, no Node.js, no build tools.

### End users — installing the app

**Windows:** copy the `.exe` over and double-click it. SmartScreen may warn that
the publisher is unrecognized (the build is unsigned) — choose **More info → Run
anyway**. Uninstall via **Settings → Apps → Grimoire**; this also removes
`%APPDATA%\Grimoire` (your library + settings).

**macOS:** open the `.dmg` and drag **Grimoire** into **Applications**. On first
launch Gatekeeper blocks the ad-hoc-signed build — **right-click the app → Open**,
confirm once, and it opens normally thereafter.

### Build machine — producing the installers

`node-pty` is a native module compiled against Electron during `npm install`, so
**build the Windows installer on Windows and the macOS installer on macOS** —
cross-building is not reliable and yields a terminal that won't start.

- **Windows:** install Node.js 20+ with the *Tools for Native Modules* option
  (Python + Visual Studio C++ Build Tools), then `npm install && npm run dist` →
  `dist\Grimoire Setup 0.28.2.exe`. `scripts/stageConpty.cjs` puts node-pty's
  bundled `conpty.dll` next to the addon that loads it — that dll is what runs
  ConPTY in passthrough mode, so full-screen programs aren't repainted (and
  truncated) by Windows' own console layer. It runs after `npm install` (for
  `npm run dev`) and as electron-builder's `afterExtract` hook, i.e. *after*
  packaging's native rebuild, which could otherwise delete it. It ships
  unpacked from the asar via the existing `node-pty` `asarUnpack` rule.
- **macOS:** install Node.js 20+ and Xcode Command Line Tools
  (`xcode-select --install`), then `npm install && npm run dist` →
  `dist/Grimoire-0.28.2.dmg`. The `afterSign` step ad-hoc re-signs the bundle
  (required on Apple Silicon after the Electron fuses step); it is skipped on
  non-macOS builds.

To build the Windows `.exe` without keeping a Windows machine, a `windows-latest`
GitHub Actions runner can produce it as a downloadable artifact — ask if you want
the workflow added.

## Development

```sh
npm install        # also rebuilds node-pty against Electron
npm run dev        # dev app with HMR
npm run typecheck  # both tsconfig projects
npm test           # unit tests (tests/*.test.ts, Node's built-in runner — no extra deps)
npm run build      # production build into out/
npm run dist       # package installers into dist/ (dmg/nsis/AppImage)
```

## Architecture

Electron three-layer split (see ADR 0001):

```
src/
├── shared/            types + IPC channel contract (the source of truth)
├── main/              pty manager (node-pty), JSON stores, window, hardening
├── preload/           contextBridge bridge: window.api (sandbox + contextIsolation)
└── renderer/src/
    ├── components/
    │   ├── terminal/  TerminalPane (xterm.js), Tabs, SplitLayout
    │   ├── library/   CommandPalette, PlaceholderForm, LibrarySidebar,
    │   │              RunbookPanel, ItemEditor, HistoryPicker
    │   └── settings/  SettingsModal
    ├── hooks/         useLibrary, useSettings (shared module stores)
    └── lib/           workspace reducer, themes, keys, search scoring
```

Key invariants:

- **ADR 0002** — snippets/runbooks *type into* the focused terminal; no newline is ever
  appended, and multi-line text goes through the paste-guard dialog. The app never
  executes remotely and never stores credentials.
- **ADR 0003** — "secure" means offline-only: zero network calls at runtime, no
  telemetry, no auto-update. All data is plain JSON on disk.

**Shells on Windows.** The new-tab picker offers Windows PowerShell (the default)
and cmd, plus **PowerShell 7**, **Git Bash** and each **WSL** distro when they are
installed — detected once per launch (`src/main/windowsShell.ts`), so it never
lists one that isn't there. Docker/Rancher Desktop's internal WSL VMs are hidden.
**Settings → Default shell for new tabs** picks which one Ctrl+T, the first tab
and "Open in Grimoire" use (on every platform); a tab keeps the shell it was
opened with, even after the default changes.

**Current folder on Windows.** macOS/Linux read a shell's working directory from
the OS; Windows can't. So, like Windows Terminal, local **PowerShell**, **cmd**
and **Git Bash** tabs start with a tiny prompt hook (`src/main/windowsShell.ts` —
for Git Bash a `PROMPT_COMMAND`) that prints the
folder as an invisible OSC 9;9 escape on every prompt, and main reads it back
from the output. That's what lets splits, new tabs and *Open in VS Code* follow
the folder you `cd` into. The hook only wraps your prompt — your profile still
loads, nothing is typed or run in the session — and a reported folder is used
only if it exists. Side effect: PowerShell starts without its copyright banner.
WSL tabs don't report their folder, so splits from them start in your home
folder; nor does Git Bash if your `~/.bashrc` *replaces* `PROMPT_COMMAND`.

**"Open in Grimoire" in File Explorer.** Settings → *Add "Open in Grimoire" to
File Explorer's right-click menu* (installed app only) adds per-user registry
entries (`src/main/explorerMenu.ts`) for folders, folder backgrounds and drives.
They run `Grimoire.exe --open-folder "<folder>\."`, which opens a tab there — or
a new tab in the running Grimoire. The uninstaller removes them
(`build/installer.nsh`), but updates leave them in place. On Windows 11 the
entry is under *Show more options*.

**Clearing on Windows.** On macOS/Linux, Ctrl/⌘+K only redraws Grimoire's
screen. On Windows the console layer and PowerShell's line editor remember
where the prompt was, so a purely local clear made typed text appear rows below
the prompt. There Ctrl+K sends the shell its own clear-screen key (Ctrl+L —
redraws the prompt at the top, keeps a half-typed line, runs nothing) and drops
the scrollback; `cmd`, which has no such key, is cleared locally and ConPTY is
told to clear its copy too.

## Data locations (userData)

```
library/{snippets,runbooks,connections}/<id>.json   portable items — share by copying
state/values.json                                   last-used placeholder values (per machine)
state/usage.json                                    recency stats for palette ordering
state/settings.json                                 theme/font settings
state/window.json                                   window size, position, maximized
```

Library files are deliberately human-readable and human-editable; invalid files are
skipped on load, never deleted.

## Keyboard

| Shortcut | Action |
|---|---|
| ⌘/Ctrl + P | Command palette (snippets, runbooks, connections) |
| ⌘/Ctrl + K | Clear the focused terminal (screen and scrollback) |
| ⌘/Ctrl + T / W | New / close tab |
| ⌘/Ctrl + D | Split pane (up to 99 per tab; the grid scrolls when full) |
| ⌘/Ctrl + ⌥/Alt + ←↑↓→ | Move between split panes |
| ⌘/Ctrl + B | Toggle library sidebar |
| ⌘/Ctrl + F | Find in scrollback |
| ⌘/Ctrl + ⇧ + S / R / C | New snippet / runbook / connection |
| ⌘/Ctrl + / | Show the keyboard-shortcuts reference |

These are defaults — the command shortcuts are **rebindable** in **Settings →
Keyboard shortcuts** (tab and pane navigation by number / arrow keys is fixed).
Overrides are stored per-machine in settings. Drag a tab to reorder it; the full
list (with mouse gestures) lives behind the ⌨ button in the top bar. Any dialog
closes with **Esc**.

In a split, **double-click a pane's name** (top-left of the pane) to label it —
handy for remembering what each terminal in a 6-pane grid is for. The name shows
as a persistent hint and is restored on the next launch.

Export is in **Settings → Library**: *Export all*, or *Export folders…* to tick
specific folders (or *Select all*) and bundle just those into one JSON file.
*Import* and *Import from `~/.ssh/config`* live there too.

Drag the **sidebar's right edge** to widen it, and the **Settings window's
bottom-right corner** to resize it — both are clamped to sane min/max and
remember their size per machine.

The window reopens where you left it — size, position and maximized state
(`state/window.json`). If that spot is no longer on any screen (say, a monitor
was unplugged), it keeps the size and lets the OS place it.

**Drop files or folders onto a terminal** to type their paths, quoted the way
that pane's shell reads them (`"C:\My Files\a.png"` in PowerShell/cmd,
`'/c/My Files/a.png'` in Git Bash, `/mnt/c/…` in WSL). It arrives as a paste,
so nothing runs until you press Enter.

The pill next to **+** in the top bar shows what the focused pane is running —
e.g. *Windows PowerShell*, *Git Bash*, *Ubuntu (WSL)* or *ssh user@host*. Hover
it for the full path.
