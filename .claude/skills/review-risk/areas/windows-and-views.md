# Windows, views, tabs, menus and Calls widget

Owners: @devinbinnie
Why it matters: this is most of the app's day-to-day behavior: each server's
`WebContentsView`, tabs, popout windows, modals, dropdown overlays, menus, tray
and the Calls widget. Most UI and layout edits are Low; the real risks are
views or modals crossing servers, weakened `webPreferences`, unauthorized
screen capture, and view-lifecycle leaks.
Reference: `src/app/AGENTS.md`, `src/app/views/AGENTS.md`.

## High

- `wrong-view-messages`: a message, modal or popout can reach a view or server
  other than the one it belongs to: for example a popout accepting messages
  from a view that is not its parent, or a server-specific modal shown on
  another server.
- `view-web-preferences`: creates or changes a `WebContentsView` or window
  whose server content loses the external preload, `contextIsolation` or
  `sandbox`, or gets the internal preload.
- `screen-capture-unbounded`: the Calls widget's screen or window sharing can
  capture a source the user did not pick.
- `view-lifecycle`: changes when views are created, shown, hidden, reloaded or
  destroyed, or how tabs map to views, which can leak views and memory or leave
  a loading screen stuck on top.

## Medium

- `calls-plugin-allowlist`: changes which plugin IDs or origins may open or
  control the Calls widget or its popouts.
- `platform-specific-path`: adds or changes OS- or platform-specific production
  behavior (such as `process.platform`, `__IS_MAC_APP_STORE__`, or Linux
  desktop/distribution branches) that needs verification on the target OS or
  distribution, or omits or weakens a platform guard.

## Low

- `window-ui-and-menus`: window bounds, overlays, dropdown positioning, modal
  ordering or focus, menu items, accelerators, labels or casing, tray icon
  plumbing, and routine Calls widget UI behavior.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the line that picks the target view, window or server. In `check`,
name the case to try: two servers, a popout and its parent, or the platform
the change targets.
