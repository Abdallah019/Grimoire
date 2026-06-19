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
— snippets, runbook steps, and single-line pastes are always typed into the terminal,
and the user presses Enter to run them. Multi-line text still routes through the paste
guard; confirming there (button or Enter key) pastes the block, after which the user
presses Enter to run it. A single, predictable behavior was judged simpler and safer
than an opt-out of the review-before-run guarantee.
