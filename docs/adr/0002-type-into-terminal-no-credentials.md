# Snippets and runbooks type into the terminal; the app stores no credentials

Snippets and runbook steps execute by typing their text into the focused terminal's pty,
where the user presses Enter — the app never executes commands remotely and embeds no
SSH library. Connections simply open a tab running the system `ssh` command, reusing the
user's existing `~/.ssh/config` and keys. This is the opposite of Termius-style tools:
we trade background automation for full transparency (every keystroke is visible before
it runs) and for keeping the app out of the credential-vault business entirely.
