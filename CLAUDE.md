# How Claude should work on Grimoire

Rules for the AI assistant working in this repo. Read alongside
[README.md](README.md) (architecture), [CONTEXT.md](CONTEXT.md) (vocabulary), and
[docs/adr/](docs/adr/) (binding decisions — never violate these).

---

## 1. Always bump the version

Every change **to the app** (code or behavior) bumps `version` in `package.json`,
using semver `X.Y.Z`:

| Change | Bump | Example |
|---|---|---|
| Small — fix, copy tweak, minor UI | **patch** | `0.4.0` → `0.4.1` |
| Notable — new feature, dialog, IPC channel, behavior | **minor** | `0.4.x` → `0.5.0` |
| Breaking change while pre-1.0 | **minor** | `0.6.x` → `0.7.0` |

- When in doubt between two levels, pick the **higher** one.
- **Stay in `0.x` until the user says otherwise.** The app is in pre-release
  development: the minor number is just an integer and keeps counting
  (`0.9 → 0.10 → 0.11 → …`), it never rolls over into `1.0`. Bumping to
  **`1.0.0` is a deliberate, user-initiated decision** marking the first public
  release — never bump the major automatically, even for a big feature or a
  breaking change. When unsure near the boundary, bump the **minor** and ask.
- The version also appears in **README.md** install filenames
  (`Grimoire-X.Y.Z.dmg`, `Grimoire Setup X.Y.Z.exe`) — update those to match so the
  docs stay correct. `package.json` is the source of truth (the app reads it via
  `app:version`).
- Bump as part of the **same commit** as the change, not a separate one — and in
  that same commit, **log the change in `CHANGES.md`** under the new version (rule 8).
- **Docs/process files are exempt** — a change touching *only* Markdown/docs
  (`README.md`, `CONTEXT.md`, `CLAUDE.md`, `docs/adr/`, `CHANGES.md`, `TODO.md`)
  does **not** bump the version, and skips the typecheck/build verify in rule 3.

## 2. Workflow: branch → verify → commit → merge → delete

For any code change:

1. **Branch first** — `feature/<name>` or `fix/<name>`. Never commit straight to
   `main` unless explicitly told.
2. Make the change **and bump the version** (rule 1).
3. **Verify** (rule 3) — must pass before committing/merging.
4. **Commit** with a descriptive message (rule 6).
5. **Merge to `main`** (fast-forward) and **delete the branch** — do this when the
   user confirms. Commit/push only when the user asks.

## 3. Verify before merging

Both must pass — run them after the change:

```sh
npm run typecheck   # both tsconfig projects
npm run build       # bundles main / preload / renderer into out/
```

For UI/behavior changes, the dev build can be run to eyeball it — it launches as a
**separate "Grimoire Dev" app** with its own data dir, so it runs safely alongside
the installed Grimoire:

```sh
npm run dev
```

Use `npm run build` to verify code compiles; use `npm run dist` only to produce the
real installers (`.dmg` / `.exe` / AppImage).

## 4. Never violate the ADRs

- **ADR 0001 — stack & layout.** Electron + xterm.js + node-pty, three layers:
  `src/shared` (types + IPC contract), `src/main`, `src/preload`, `src/renderer`.
  New main↔renderer calls go through `src/shared/ipc.ts` → preload bridge →
  `RendererApi` type. The IPC contract is the source of truth.
- **ADR 0002 — execution model.** Snippets/runbooks *type into* the focused
  terminal: never append a newline, never auto-execute, never store credentials.
  Multi-line text is typed as-is (the paste guard was removed in 0.10.0);
  review-before-run for risky commands is the **⚠ dangerous** flag, which shows
  the app's confirm dialog before typing.
- **ADR 0003 — offline only.** Zero network calls at runtime, no telemetry, no
  auto-update. All data is plain JSON on disk. Do **not** add any network
  dependency or external request.

## 5. Internationalization (English + Arabic)

- Every user-facing string goes through the i18n helper `t(key, fallback)`
  (`src/renderer/src/lib/i18n.ts`) — never hardcode display text in a component.
- English is the source/fallback; add an Arabic translation to the `AR` catalog for
  each new key. Reuse existing keys (`btn.cancel`, `btn.close`, …) where they fit.
- The app supports **RTL** (Arabic). Don't hardcode left/right assumptions that
  break in RTL.

## 6. Commits & code style

- **Commit messages:** imperative subject line; body explains the *why*. End every
  commit with:
  ```
  Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
  ```
- **Match the surrounding code** — comment density, naming, and existing patterns.
  Reuse the established modal markup (`.modal-overlay` / `.confirm-modal`), CSS
  classes, and helpers rather than inventing new ones.

## 7. Keep docs in sync

When a change affects them, update: **README.md** (architecture / install),
**CONTEXT.md** (vocabulary), and the relevant **ADR** if a binding decision changes.

## 8. Log every change in CHANGES.md

`CHANGES.md` is the human-readable changelog — one section per version, **newest
first**, so anyone can see what each version did. It is a plain Markdown file kept by
hand: **no changelog package or tooling** (that would add a dependency, against
ADR 0003).

Whenever you bump the version (rule 1), add the change to `CHANGES.md` **in the same
commit**:

- If the version section doesn't exist yet, create it: `## X.Y.Z — YYYY-MM-DD`
  (newest at the top, right under the intro).
- Put each change under a **type** heading — use whichever apply:
  | Heading | For |
  |---|---|
  | `### Added` | a new feature, dialog, setting, IPC channel |
  | `### Changed` | a change to existing behavior or UI |
  | `### Fixed` | a bug fix |
  | `### Removed` | a removed feature/setting |
  Other headings are fine when they fit better (e.g. `### Security`).
- Write entries for a **user**, not a code diff — say what changed and why it matters,
  not which files moved. Keep them short.
- Match the bump: a `patch` is usually one `### Fixed`/`### Changed` line; a `minor`
  usually has `### Added`. Docs-only changes (which don't bump the version) don't need
  an entry.
