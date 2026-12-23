# Notifications and downloads

Owners: @devinbinnie
Why it matters: downloads write to the user's disk, and on Mac App Store builds
they go through sandbox security-scoped bookmarks that only grant access to the
chosen file. Notification clicks must route to the right server and channel.
Reference: `src/main/notifications/AGENTS.md`.

## High

- `download-path-escape`: a download's save path can be influenced by the
  server or file name to write outside the chosen folder, overwrite an existing
  file without consent, or skip the save dialog where it is required.
- `mas-bookmark-access`: changes Mac App Store security-scoped bookmark
  handling (`app.startAccessingSecurityScopedResource` or its cleanup
  callback), which can crash MAS builds or leak sandbox file access.
- `notification-wrong-target`: a notification click can open another server or
  channel than the one it was for, or a notification from one server can be
  shown or closed by another.

## Medium

- `download-integrity`: a failed, cancelled or partial download can be shown as
  complete, or copied or moved to its final path.
- `download-flow-change`: changes download staging, temp files or the save
  dialog.
- `sync-io-on-main`: adds synchronous file I/O or a long copy on the main
  process.

## Low

- `notification-and-dnd-ux`: notification grouping, sound, badge, dock bounce,
  Do Not Disturb or Focus detection, or downloads list display.
- `copy-or-sound-assets`: notification text or sound assets.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the save-path or click-routing line. In `check`, name the case to try:
a Mac App Store build with the save dialog, a cancelled download, or two
servers.
