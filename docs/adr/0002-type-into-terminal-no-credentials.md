# Snippets and runbooks type into the terminal; the app stores no credentials

Snippets and runbook steps execute by typing their text into the focused terminal's pty,
where the user presses Enter — the app never executes commands remotely and embeds no
SSH library. Connections simply open a tab running the system `ssh` command, reusing the
user's existing `~/.ssh/config` and keys. This is the opposite of Termius-style tools:
we trade background automation for full transparency (every keystroke is visible before
it runs) and for keeping the app out of the credential-vault business entirely.

## Amendment (added, then reverted in 0.7.0): opt-in auto-run

An earlier version added a per-machine `autoRun` setting (default off) that appended a
trailing Enter so commands typed from the library or pasted would run on arrival. It
was **removed in 0.7.0**: the setting is gone and the rule above is unconditional again
— snippets, runbook steps, and pastes are always typed into the terminal, and the user
presses Enter to run them. A single, predictable behavior was judged simpler and safer
than an opt-out of the review-before-run guarantee.

## Amendment (0.10.0): no multi-line paste guard

Earlier versions intercepted multi-line text (pasted, or typed from the library) and
showed a "Paste N lines?" confirmation, because each embedded newline runs a line
immediately. That guard was **removed in 0.10.0**. Multi-line text is now typed or
pasted straight in and runs line-by-line, like a normal terminal.

Review-before-run for risky commands now lives solely in the **⚠ dangerous** flag: a
snippet or runbook step marked dangerous shows the app's confirm dialog before it is
typed. Raw ⌘V clipboard pastes have no such flag and arrive immediately (standard
terminal behavior — they still get the shell's bracketed-paste handling where
supported). The app still never auto-appends a newline and stores no credentials.

## Amendment (0.11.0): multi-line guard restored, reworded

The 0.10.0 removal above was reversed in 0.11.0 — multi-line text again shows a
confirmation before it reaches the terminal, because the auto-run risk it warns about
is real. The wording changed to be direct about *why*: instead of "Paste N lines?", the
dialog now says **"This command will run automatically"** and explains that each line
runs the moment it's typed. The ⚠ dangerous flag still applies on top for flagged
items. The app still never auto-appends a trailing newline and stores no credentials.
