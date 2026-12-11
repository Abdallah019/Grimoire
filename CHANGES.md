# Changelog

Every notable change to Grimoire, **newest version first**. Each version (matching
`package.json`) groups its changes by type — **Added**, **Changed**, **Fixed**,
**Removed** (use whichever apply). Kept by hand in the same commit that bumps the
version; no changelog tooling or dependency (ADR 0003).

## 0.28.2 — 2026-12-11

### Fixed
- **Right-click in Claude Code pastes once, not twice.** Claude Code pastes on
  right-click too, so Grimoire's paste and its own both landed. While
  *Right-click pastes from clipboard* is on, the click now stays with Grimoire —
  so programs with their own right-click action (such as Vim's menu) don't get it.

## 0.28.1 — 2026-12-10

### Fixed
- **macOS: a window last closed maximized always reappears.** Restoring the
  maximized state (0.25.0) relied on maximizing to show the window, which
  Windows does but macOS may not.

## 0.28.0 — 2026-12-10

### Added
- **Choose your default shell.** Settings → *Default shell for new tabs* — for
  example Git Bash or PowerShell 7 instead of Windows PowerShell. New tabs, the
  first tab at launch and "Open in Grimoire" use it, and the New Tab dialog
  starts with it selected. Tabs already open keep their shell.

## 0.27.2 — 2026-12-10

### Fixed
- **Tabs remember which shell they run.** A tab opened with the default shell
  now records which shell that was, so the top-bar label stays right and a
  restored tab reopens in the same shell — and Ctrl+K picks the right way to
  clear a Command Prompt tab even when it's your default.

## 0.27.1 — 2026-12-10

### Changed
- The New Tab dialog and the mouse gestures in the shortcuts reference are now
  translated (Arabic), like the rest of the app.

## 0.27.0 — 2026-12-10

### Added
- **"Open in Grimoire" in File Explorer.** Turn it on in Settings, then
  right-click a folder, the empty space inside one, or a drive and choose
  **Open in Grimoire**: a tab opens right there — in the running Grimoire if
  it's open, or in a new one (replacing the usual empty home-folder tab).
  Uninstalling removes the menu entry; updating keeps it. On Windows 11 it's
  under *Show more options*.

## 0.26.1 — 2026-12-10

### Changed
- Internal: automated tests (`npm test`) now guard the Windows shell support —
  folder tracking, dropped-path quoting, PowerShell history and window
  placement. Nothing changes in how the app works.

## 0.26.0 — 2026-12-10

### Added
- **Know when Claude Code (or any program) needs you.** When a terminal rings
  its bell while its tab is in the background *or Grimoire isn't the focused
  window*, you get a notification naming the tab, and the taskbar icon
  flashes. Clicking the notification brings Grimoire forward on that pane. At
  most one notification per pane every 10 seconds.

## 0.25.2 — 2026-12-10

### Fixed
- **Launching Grimoire twice in quick succession opens one window**, not two
  — including while the first-run "where should your library live?" question
  is still open.

## 0.25.1 — 2026-12-10

### Changed
- **Windows wording:** Settings → Library's folder button now says **Show in
  Explorer** on Windows (Finder on macOS).
- The "Open in VS Code" and "No open terminal" messages are now translated
  (Arabic), and the VS Code one explains when a tab's folder isn't known.

## 0.25.0 — 2026-12-10

### Added
- **Grimoire remembers its window.** It reopens at the size and position you
  left it, maximized if it was. If that position is off every screen now (a
  monitor was unplugged), it keeps the size and opens where Windows puts it.

## 0.24.0 — 2026-12-10

### Added
- **Drag files or folders onto a terminal to type their paths.** Paths are
  quoted the way that tab's shell needs — `"C:\My Files\photo.png"` for
  PowerShell and Command Prompt, `'/c/My Files/photo.png'` for Git Bash,
  `/mnt/c/…` for WSL — so names with spaces, `'`, `$` or `&` just work. Drop an
  image into Claude Code to attach it. Nothing runs until you press Enter.

## 0.23.0 — 2026-12-10

### Added
- **Windows: Git Bash tabs follow your folder too.** Splitting a Git Bash pane,
  opening a new tab from it, or clicking **Open in VS Code** now uses the folder
  you `cd`'d into — as PowerShell and Command Prompt tabs already did.

## 0.22.1 — 2026-12-10

### Fixed
- **Windows: Ctrl+K (clear) works properly.** After clearing, what you typed in
  PowerShell appeared far below the prompt, because the shell still thought the
  prompt was where it had been. Now the shell clears itself, so the prompt and
  your typing stay together at the top — in PowerShell, Git Bash, WSL, ssh and
  inside Claude Code. Command Prompt is cleared too, keeping its prompt.

## 0.22.0 — 2026-12-10

### Added
- **Settings shows which Windows console mode the terminals use**, next to the
  version: *modern* (normal) or *compatibility mode* — with a warning that
  full-screen programs like Claude Code may draw incorrectly and that
  reinstalling fixes it. A broken install can no longer go unnoticed.

## 0.21.3 — 2026-12-10

### Fixed
- **A new pane always tells its program the right size.** If the pane changed
  size while its shell was still starting, that change was lost, so a program
  like Claude Code could draw for a different width than the one on screen
  until the window was resized again.

## 0.21.2 — 2026-12-10

### Removed
- **The ＋ next to each folder in the library sidebar.** It made a subfolder,
  but sat right beside the section's own **+** (new snippet/runbook/connection),
  which was confusing. Folders are now made in one place: the 🗂 button. To put
  a folder inside another, type a path such as `Network/Switches` — the New
  folder dialog now says so.

## 0.21.1 — 2026-12-10

### Fixed
- **Windows installers keep the Claude Code fix.** A build could silently leave
  out the component that stops full-screen programs (like Claude Code) from
  coming out garbled and cut in half — the 0.18.0 fix. It's now added at the
  last step of packaging, so every installer has it.

### Changed
- Updated Electron to 42.11.18 (security and stability fixes within the same
  version line) and the build tools.

## 0.21.0 — 2026-12-10

### Added
- **See what you're running.** A small label next to the **+** button shows the
  shell in the focused pane — *Windows PowerShell*, *PowerShell 7*, *Command
  Prompt*, *Git Bash*, *Ubuntu (WSL)*, *zsh*… — or *ssh user@host* for a
  connection. It follows you as you switch tabs and panes; hover it for the
  full path.

### Changed
- The New Tab shell picker uses the same friendly names (e.g. "Windows
  PowerShell" instead of "powershell").

## 0.20.4 — 2026-12-10

### Fixed
- **Right-click paste no longer pastes twice in Claude Code** (and other
  full-screen programs). Right-click used to type the clipboard in as if it
  were fast keystrokes; it now pastes exactly like a keyboard paste, so the
  program knows it was a paste and inserts it once.

## 0.20.3 — 2026-12-10

### Fixed
- **Windows: deleting a snippet, runbook or connection no longer fails at
  random.** Like saving (fixed in 0.18.3), a delete could fail when antivirus
  or Windows Search briefly held the file open; it now waits a moment and
  retries.

## 0.20.2 — 2026-12-10

### Fixed
- **Windows: saved Connections open again.** Every connection failed at once
  with "Failed to start session: … File not found", even with ssh installed.
  Grimoire now finds ssh the same way PowerShell does (and falls back to the
  OpenSSH client built into Windows).
- **Windows: a clear message when ssh isn't installed** — the pane now says to
  add "OpenSSH Client" under Settings → Optional features, instead of a
  cryptic error.

## 0.20.1 — 2026-12-09

### Fixed
- **Windows: tabs no longer get named "xterm-256color".** A second or so after
  opening, every PowerShell and `cmd` tab was renamed to that meaningless text.
  Tabs are now named after their shell — `powershell`, `cmd`, `pwsh`, `bash`,
  `ssh`, or the WSL distro — and a title the shell or a program sets itself
  still replaces it.

## 0.20.0 — 2026-12-09

### Added
- **Windows: more shells in the New Tab picker.** Besides Windows PowerShell and
  `cmd`, it now offers **PowerShell 7**, **Git Bash** and each of your **WSL**
  distros (shown like "Ubuntu (WSL)") — only the ones actually installed.
  PowerShell 7 tabs follow your folder just like Windows PowerShell; Git Bash
  starts as a login shell, the same as Git's own Git Bash shortcut. Docker
  Desktop's internal WSL machines are left out.

## 0.19.0 — 2026-12-09

### Added
- **Windows: Grimoire now follows the folder you're in.** In PowerShell and
  `cmd` tabs, splitting a pane or opening a new tab starts in the same folder,
  and the **Open in VS Code** button opens it — both used to do nothing useful
  on Windows (new panes always started in your home folder). It works the way
  Windows Terminal does: the prompt quietly reports the folder each time it
  appears. Your PowerShell profile still loads as before; PowerShell just no
  longer prints its copyright banner when a tab opens.

### Fixed
- **Open in VS Code works with any folder name on Windows**, including names
  with spaces or symbols like `&`, by starting VS Code directly instead of
  through the command prompt.
- A tab restored into a folder that has since been deleted now opens in your
  home folder instead of failing to start.

## 0.18.6 — 2026-12-09

### Changed
- **Smaller install on Windows.** The app no longer ships about 13 MB of
  leftover compiler files from building the terminal component, which nothing
  ever loaded (they also recorded folder paths from the build machine).

## 0.18.5 — 2026-12-09

### Fixed
- **Windows: History picker shows multi-line PowerShell commands whole.** A
  command typed over several lines used to appear as separate broken pieces
  ending in a backtick; it is now one entry you can turn into a snippet.
- **Windows: Git Bash history shows up in the History picker** alongside
  PowerShell's.
- **Windows: commands typed in a `cmd` tab are captured without the prompt.**
  The session history used to record `C:\Users\you>dir` instead of `dir`.

## 0.18.4 — 2026-12-09

### Fixed
- **Windows: Settings → "Uninstall Grimoire…" now really uninstalls.** It used
  to delete your data but leave the app installed — still in the Start menu,
  on the desktop and in Windows' Apps list — because a running app can't move
  its own folder to the Recycle Bin. It now hands over to the Windows
  uninstaller, which removes the app, its shortcuts and its Apps entry.

## 0.18.3 — 2026-12-09

### Fixed
- **Windows: saves no longer fail at random.** When antivirus, Windows Search or
  a sync app briefly held a file open, saving a snippet, a setting or an export
  could fail with a permission error. Grimoire now waits a moment and retries,
  so the save goes through.

## 0.18.2 — 2026-12-09

### Fixed
- **Windows: pinning Grimoire to the taskbar works properly.** A pinned
  Grimoire used to open as a second, separate taskbar icon. The running window
  now groups with its pin and Start-menu shortcut, and the "activity in a
  background tab" notifications are shown under Grimoire's name.

## 0.18.1 — 2026-12-09

### Fixed
- **Windows: no more stray "Edit / Window" menu bar** across the top of the
  window. None of its items did anything on Windows (copy/paste and the other
  editing keys work without it), so it was just clutter above the tabs.

## 0.18.0 — 2026-07-31

### Fixed
- **Windows: full-screen tools no longer come out cut in half.** Running Claude
  Code (or anything else that draws its own screen) left a mangled mixture — rows
  left over from before it started, stranded above the newest output, the middle
  of the conversation missing, and nothing behind the scrollbar. Windows' built-in
  console layer was the cause: rather than passing on what the program printed, it
  repainted its own copy of the screen and discarded everything that scrolled past
  the top, so the missing text never reached Grimoire at all. Grimoire now drives
  the newer console layer, which passes the program's output through untouched —
  so Windows matches macOS: the whole conversation, and scrollback that really
  holds it. Where that newer layer is unavailable Grimoire falls back to the old
  behavior rather than failing to open a terminal. macOS and Linux are unaffected.

## 0.17.0 — 2026-07-31

### Fixed
- **Windows: garbled output and lost scrollback in long-running, full-screen
  tools** (Claude Code, and anything else that redraws the whole screen). Grimoire
  now tells the terminal it is talking to a Windows pty, so it stops re-wrapping
  lines Windows had already wrapped and stops pulling text back out of the
  scrollback on every resize. Text stays complete and you can scroll back through
  it again. macOS and Linux are unaffected.

## 0.16.0 — 2026-06-22

### Changed
- A tab can now hold **up to 99 terminal panes** (was 6). The split grid keeps
  panes a usable size and **scrolls** when they no longer all fit, instead of
  shrinking them into slivers. Moving focus between panes (⌘/Ctrl + Option/Alt +
  arrows) or clicking one scrolls it into view.

## 0.15.0 — 2026-06-22

### Added
- **Name the panes in a split** so you can tell them apart. When a tab is split,
  each pane shows a small name chip in its top-left corner — **double-click it to
  rename** (e.g. "logs", "db", "prod"). A named pane keeps its label visible as a
  hint; an unnamed one shows the live process title. Names are restored on the
  next launch.

## 0.14.0 — 2026-06-22

### Added
- **Clear the terminal with a shortcut** — ⌘/Ctrl + K wipes the focused
  terminal's screen and scrollback, leaving the prompt as the top line (the same
  gesture as macOS Terminal and iTerm). It only clears the display; nothing is
  sent to the shell, so no command runs.

### Changed
- The **command palette** now opens with ⌘/Ctrl + P (it was ⌘/Ctrl + K), freeing
  ⌘/Ctrl + K for the new clear shortcut. Both are rebindable in **Settings →
  Keyboard shortcuts** if you prefer the old keys.

## 0.13.0 — 2026-06-22

### Added
- **Move between split panes from the keyboard** with ⌘/Ctrl + Option/Alt +
  arrow keys — left/right within a row, up/down across rows. (The shell's own
  Option+Arrow word-jump is left untouched.)
- **Resize split panes** by dragging the divider between them — horizontally or
  vertically. Sizes reset to equal when you add or remove a pane.

## 0.12.0 — 2026-06-22

### Added
- A tab can now hold **up to 6 terminal panes**, not just two. Keep pressing
  ⌘/Ctrl + D (or the split command) to add panes; they arrange themselves into a
  balanced grid — side by side for two, then 2×2, 3×2, and so on. Each pane still
  closes on its own (hover → ×, or ⌘/Ctrl + W on the focused one).

## 0.11.1 — 2026-06-19

### Changed
- Shortened the multi-line warning to plain, simple wording: **"This will run
  automatically — It has N lines, so it runs as soon as it's typed. Check it first."**

## 0.11.0 — 2026-06-19

### Added
- Brought back the **multi-line confirmation** (removed in 0.10.0), reworded to be
  clearer about why it appears: it now says **"This command will run automatically"**
  and explains that each line runs the moment it's typed. The ⚠ dangerous flag still
  applies on top for flagged items.

## 0.10.0 — 2026-06-19

### Removed
- The **multi-line "Paste N lines?" guard**. Multi-line text (clicked from the library
  or pasted with ⌘V) now goes straight into the terminal and runs line-by-line, like a
  normal terminal. Review-before-run for risky commands now lives only in the **⚠
  dangerous** flag — mark a snippet or runbook step dangerous to get a confirm before
  it's typed. (See ADR 0002.)

## 0.9.0 — 2026-06-19

### Changed
- The **"dangerous command" confirmation** (and the "close runbook?" prompt) now use
  the app's **own dialog** instead of the native OS popup — so they're styled to match,
  translated to Arabic, and keyboard-navigable (arrows + Enter) like every other
  dialog. The safety behavior is unchanged: ⚠ commands still ask before typing.

## 0.8.0 — 2026-06-19

### Changed
- **Dialogs are fully keyboard-drivable.** In any dialog with option buttons (e.g.
  Cancel / Close, Cancel / Delete, the paste confirm), the **arrow keys** move
  between the buttons and **Enter** activates the focused one. Confirm dialogs focus
  their safe default on open, so you can decide without the mouse. (RTL mirrors the
  left/right arrows.)

## 0.7.0 — 2026-06-19

### Added
- **Nested folders** in the library sidebar — a folder can now hold other folders.
  Each folder row has a ＋ button to create a subfolder inside it, and folder counts
  include everything nested. (A folder is a `/`-separated path under the hood, so all
  existing folders keep working with no migration.)

### Changed
- The multi-line **paste guard** now confirms on **Enter** (the Paste button is
  focused): pressing Enter pastes the block into the terminal; you then press Enter to
  run it — consistent with everything else.

### Removed
- The **auto-run** setting and its "append Enter" logic. Snippets, runbook steps, and
  single-line pastes are always *typed* into the terminal and you press Enter to run
  them, restoring ADR 0002's unconditional rule.

## 0.6.0 — 2026-06-19

### Added
- **Selective library export** — tick which folders/items to export and save just
  those as one JSON bundle (Settings → Library).
- **Customizable keyboard shortcuts** — rebind commands; the built-in defaults live in
  the app and only your overrides are stored.

## 0.5.0 — 2026-06-19

### Added
- Close split panes individually.
- **Esc** closes open modals and dialogs.
- Arrow-key navigation between tabs.

## 0.4.0 and earlier

The initial build — tabs, the snippet/runbook/connection library, the command palette,
ssh connections, security (keychain-backed secrets), Arabic/RTL, session restore, and
more — predates this changelog. See **Background** below for a by-area summary, and
`git log` for the per-commit history.

---

## Background — the initial build

Grimoire is **local-only**: zero network calls at runtime, no telemetry, no
auto-update (ADR 0003). Snippet/runbook text is always *typed* into the terminal,
never auto-executed, and multi-line text goes through the paste guard (ADR 0002). The
sections below summarize the large initial feature batch (originally the
`feature/all-gaps` branch) that landed before per-version changelogging began.

### Library safety (your data is hard to lose now)
- **Automatic backups** — every save snapshots the previous version; restore from
  Settings → "Restore from backup…". Kept 14 days / 50 snapshots.
- **Trash + undo delete** — deleting moves to a trash folder (30-day keep); restore
  from Settings → "Trash…". Nothing is hard-deleted behind a single click.
- **Merge-aware import** — re-importing a bundle updates matching items instead of
  duplicating them, so Mac↔Windows sync via export/import is idempotent.
- **Change library location** after first run (Settings → "Change location…"); aborts
  safely if any file can't be copied.
- **External-change watch** — edits to the library folder (sync folder, git pull,
  hand-edit) reload automatically; saving over an externally-changed file warns first.
- **Skipped-file surfacing** — an invalid hand-edited file shows a sidebar warning
  instead of silently vanishing.
- **Per-item / per-folder export**, plus a schema/version stamp on bundles.

### Daily-driver terminal
- New tabs/splits inherit the current working directory (local shells; macOS/Linux).
- Keyboard tab switching: **⌘/Ctrl+1..9**, and **⌘/Ctrl+[ / ]** for prev/next.
- Background-tab **activity dot** + an optional bell notification.
- **Scrollback**: configurable length, and "Save scrollback…" (⌘/Ctrl+S in a pane).
- **Global summon hotkey** (configurable; default ⌘/Ctrl+Shift+\`) to show/hide.
- **Copy-on-select** and **right-click paste** (both off by default).

### Session restore
- Reopens your tabs and connections on launch (toggle in Settings; layout only — it
  re-runs `ssh`, it can't restore a dead shell's state).
- An in-progress runbook's fill values + step progress survive a quit/crash and
  reopen next launch.

### Connections
- **Per-connection color** — tints the tab and pane border so prod and dev are
  unmistakable.
- **Import from `~/.ssh/config`** (Connections section header).
- **Extra ssh options** per connection (port-forwarding `-L/-R`, `-p`, `-J`, …).
- **Ad-hoc ssh** straight from the palette ("Connect to user@host"); saved hosts may
  contain `{{placeholders}}` you fill before connecting.
- **Send-file** action builds an `scp` command and types it for review.

### Workflow upgrades
- **Capture commands from history** — including ones typed inside an ssh session
  (read from the terminal buffer); multi-select several to build a runbook at once.
- Runbooks can have a **linked connection** (open it as step 0).
- Checklist gains **Skip / Back / click-to-jump** and **Edit values** mid-run.
- **Placeholder options**: per-key label, default value, and a fixed-choice dropdown.
- **Copy filled command** to clipboard from the fill form (works with no terminal open).
- Palette **searches and shows descriptions**; **sidebar filter box** across all sections.
- **Run log** of runbook executions (Settings → "Runbook log…").

### Security & your work context
- **Secret placeholders** — mark a placeholder secret: input is masked and the value
  is stored encrypted in the **OS keychain** (Electron `safeStorage`), never in the
  plain library/values files or in export bundles. Works for both snippets and runbooks.
- **Activity log** — records snippet/runbook commands typed into terminals, by
  *template* (never the filled secret), viewable/clearable in Settings.
- **Dangerous flag** — snippets/steps marked dangerous require a confirmation before
  typing.
- **Locked flag** — protects a canonical snippet/runbook/connection from accidental
  deletion (🔒, delete button hidden).
- Last-used (non-secret) placeholder values travel in the export bundle so the second
  machine isn't cold.

### Arabic & accessibility
- **Language switch** (English / العربية) in Settings → RTL layout and translated
  primary chrome (topbar, sidebar, settings, common buttons).
- **Arabic-aware search** — folds tashkīl and alef/yāʾ/tāʾ-marbūṭa variants, so
  matching works regardless of diacritics or letter form.
- `dir="auto"` on item names/commands so Arabic content renders correctly inside the
  LTR chrome.
- Sidebar rows are keyboard-activatable; icon buttons have accessible labels.

---

## Data locations (all local)

```
<libraryRoot>/{snippets,runbooks,connections}/<id>.json   library items (chosen on first run)
<libraryRoot>/.backups/ , .trash/                          backups + trash
state/values.json        last-used placeholder values (non-secret)
state/secrets.json       secret values, encrypted via the OS keychain
state/usage.json         palette recency
state/runlog.json        runbook run log
state/activity.json      activity log (command templates)
state/settings.json      appearance / language / behavior
state/config.json        chosen library location
```

## Known limitations (honest list)

- **Full UI localization is partial.** The i18n layer + RTL are real and the primary
  chrome is translated, but many secondary strings (editor field hints, dialog bodies)
  remain English and fall back gracefully. Extending the Arabic catalog is just adding
  keys to `src/renderer/src/lib/i18n.ts`.
- **A secret typed *inline* in a command** (e.g. `mysql -psecret`) can be picked up by
  the session-history capture (localStorage), since capture reads the rendered line and
  can't know it's sensitive. The keychain still protects library files and exports —
  prefer passing secrets via env vars / stdin for the strongest guarantee.
- **cwd inheritance and the summon hotkey** are best-effort on Windows (cwd lookup uses
  `lsof`/`/proc`, absent on Windows; it falls back to the home directory).
- Secret placeholders need an OS secure backend (Keychain/DPAPI/libsecret). Without one,
  the app declines to persist the secret rather than store it in the clear.

## Verification done

Each batch passed `tsc` (both projects) + `electron-vite build` + a boot smoke-test.
A 5-lens adversarial review ran over the whole branch; it caught a critical
runbook-secret leak (secrets reaching plain files) which is fixed, plus several
medium issues (now addressed). The commit history on this branch documents each batch
and the review fixes.
