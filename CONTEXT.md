# Grimoire

A cross-platform desktop terminal (Windows/macOS/Linux) used as a daily driver, whose
differentiator is a built-in library of saved, parameterized commands and guided
procedures. Personal and local-only; library files are portable by design.

## Language

**Snippet**:
A single saved command with placeholders.
_Avoid_: saved command, template, workflow

**Runbook**:
An ordered list of steps for a procedure.
_Avoid_: playbook, procedure

**Step**:
One item in a runbook: a description plus an optional command; may be note-only.

**Placeholder**:
A named fillable slot in a command; remembers its last-used value and value history.
_Avoid_: variable, parameter, argument

**Connection**:
A saved host that opens a terminal tab via the system `ssh` command.
_Avoid_: server profile, session

**Library**:
The local collection of snippets, runbooks, and connections, stored as portable files.

**Folder**:
An optional named group that organizes library items within their section.
_Avoid_: category, tag, group
