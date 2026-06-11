# Security model: offline-only, plain local files

"Secure" for this app means: the app makes zero network calls of any kind — no
telemetry, no update pings, no auto-update, fully functional offline. All data is local;
the library is plain human-readable JSON files (no database, no cloud) so items can be
shared by copying a file. Consequence: placeholder values are stored in plain text in a
per-machine state file, and keeping secrets out of them is the user's responsibility in
v1 — keychain-backed secret-flagged placeholders are a planned v2 item.
