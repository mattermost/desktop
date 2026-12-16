# Notifications and downloads

Owners: @devinbinnie
Why it matters: notifications must respect each OS's Do Not Disturb and Focus
modes and route clicks to the right server and channel. Downloads write to the
user's disk; on Mac App Store builds they go through sandbox security-scoped
bookmarks that only grant access to the chosen file.
Reference: `src/main/notifications/AGENTS.md`.

## High

- `download-path-escape`: a download's save path can be influenced by the
  server or file name to write outside the chosen folder, overwrite an existing
  file without consent, or skip the save dialog where it is required.
- `download-integrity`: a failed, cancelled or partial download can be shown as
  complete, or copied or moved to its final path.
- `notification-wrong-target`: a notification click can open another server or
  channel than the one it was for, or a notification from one server can be
  shown or closed by another.

## Medium

- `dnd-or-focus-change`: changes how Do Not Disturb, Focus or Focus Assist is
  detected or respected on any platform.
- `download-flow-change`: changes download staging, temp files, the save dialog,
  Mac App Store bookmarks, or the downloads list.
- `notification-behavior`: changes when notifications are shown, grouped,
  replaced or closed, their sound, or the dock bounce and badge.
- `sync-io-on-main`: adds synchronous file I/O or a long copy on the main
  process.

## Low

- `copy-or-sound-assets`: notification text or sound assets.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on the save-path or click-routing line. In `check`, name the case to try:
a Mac App Store build with the save dialog, a cancelled download, two servers,
or Focus on.
