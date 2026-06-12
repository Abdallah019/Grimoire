# Grimoire — `feature/all-gaps` branch

This branch implements the gaps surfaced by the product gap-analysis (45 of the 46
findings — clickable URLs was deliberately excluded to keep the app strictly
offline). Everything here is **local-only**: zero network calls at runtime, no
telemetry, no auto-update (ADR 0003). Snippet/runbook text is always *typed* into
the terminal, never auto-executed, and multi-line text goes through the paste
guard (ADR 0002).

**Status:** on branch `feature/all-gaps`, not merged to `main`. Test it, and if
you're happy, ask me to merge.

## How to try it

```
npm run dev          # run from this branch
```

The headline things to look at: the ⚙ Settings panel (now has Language, scrollback,
hotkey, copy-on-select, Library tools, Trash/Backups/Logs, Uninstall), the sidebar
filter box + folders, the command palette (⌘/Ctrl+K), and creating a snippet/runbook
with placeholders.

---

## What changed, by area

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
- **Broadcast input** to both panes of a split (toggle on the tab).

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
