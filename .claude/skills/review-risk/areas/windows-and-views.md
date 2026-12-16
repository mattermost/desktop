# Windows, views, tabs, menus and Calls widget

Owners: @devinbinnie
Why it matters: this is most of the app's day-to-day behavior: each server's
`WebContentsView`, tabs, popout windows, modals, dropdown overlays, menus, tray
and the Calls widget. Recent bugs here were views or modals shown on the wrong
server or window, popouts talking to the wrong parent, and layout that broke on
one platform or window state.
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
  capture a source the user did not pick, or requests sources without the
  existing bounds on count and thumbnail size.

## Medium

- `view-lifecycle`: changes when views are created, shown, hidden, reloaded or
  destroyed, or how tabs map to views, which can leak views or leave a loading
  screen on top.
- `window-bounds`: changes window, overlay or dropdown positioning or sizing,
  including fullscreen, maximized, multi-display and left-aligned window
  controls on Linux.
- `modal-queue`: changes modal ordering, focus or which window a modal is
  attached to.
- `calls-widget-behavior`: changes the Calls widget window, its allowed plugin
  IDs, its popouts or how it joins and leaves calls.
- `menu-actions`: changes what an app, tray or popout menu item does, or its
  accelerator.
- `platform-specific-path`: adds code that only works on one platform without a
  `process.platform` or `__IS_MAC_APP_STORE__` guard.

## Low

- `label-or-casing`: menu labels or casing. OS-drawn menus use title case and
  app-drawn menus use sentence case.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on the line that picks the target view, window or server. In `check`,
name the case to try: two servers, a popout and its parent, fullscreen, a second
display, or the platform the change targets.
