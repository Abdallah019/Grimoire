# TODO

A scratchpad for things to do later — features to add, bugs to fix, and ideas
worth not forgetting. Move items to the bottom (Done) or delete them once handled.

## 🐛 Bugs

<!-- Format: - [ ] Short title — what's wrong / where to look (file:line) -->


## ✨ Features / Ideas

<!-- Format: - [ ] Short title — what it should do / why -->

(nothing pending — see Done below)


## 🧹 Tech debt / Cleanup

<!-- Refactors, things that work but should be tidied up -->


## 💭 Maybe / Someday

<!-- Half-formed ideas, not committed to yet -->


---

## ✅ Done

<!-- Completed items, newest first -->

- [x] More than 2 panes per tab — a tab now holds up to 6 panes (`MAX_PANES` in
      `lib/workspace.ts`). `SplitLayout.tsx` grids them into ceil(√n) columns
      (flex-wrap + per-pane flex-basis from a `--pane-cols` CSS var).
- [x] Rename tab — double-click a tab title to edit inline; Enter/blur saves,
      Escape cancels. `customTitle` on `TabState` overrides the live session title.
- [x] Reorder tabs — drag a tab to move it; `move-tab` action in the workspace
      reducer, HTML5 drag/drop in `Tabs.tsx`.
- [x] Auto-run on click/paste — shipped as an **opt-in** setting (`autoRun`,
      default OFF) to keep ADR 0002's "you press Enter" guarantee for everyone.
      When ON, snippet clicks and single-line pastes get a trailing Enter.
      Multi-line pastes still go through the paste guard. ADR 0002 amended.
- [x] Shortcuts reference — new `ShortcutsModal`; open from the ⌨ topbar button
      or `mod`+/ . Lists every keyboard shortcut + mouse gesture, platform-aware.
- [x] Open in VS Code — `</>` topbar button opens the focused local pane's
      folder in VS Code (new `shell:openInEditor` IPC). ssh tabs aren't supported
      (no local folder); shows a notice if VS Code isn't installed.
- [x] Create empty folder — 🗂 button per section creates a folder up front;
      it persists empty (per machine) until you assign items to it, and an empty
      folder can be deleted with its 🗑 button.
