# Electron + xterm.js + node-pty as the terminal stack

We need a daily-driver terminal on Windows, macOS, and Linux. We chose Electron with
xterm.js (display) and node-pty (shell/PTY plumbing) — the stack proven by VS Code's
integrated terminal and Tabby — accepting the bundle-size and RAM cost. Tauri was
rejected because terminal rendering on Linux's WebKitGTK webview is inconsistent, which
is disqualifying for a daily terminal; a from-scratch native emulator was rejected as
months of work before the library features even start.
