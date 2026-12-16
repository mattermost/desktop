# App lifecycle and IPC wiring

Owners: @devinbinnie
Why it matters: `src/main/app/` starts the app, registers every global IPC
handler and installs the app-wide security hooks. A mistake here can stop the
app from starting on one platform, or open a hole for every server at once.
Reference: the "IPC channels" and "Validating renderer-supplied arguments"
sections of `AGENTS.md`, `src/main/AGENTS.md`.

## High

- `security-hook-change`: changes an app-wide security hook in
  `initialize.ts` or `app.ts`: the `certificate-error` or
  `select-client-certificate` handlers, the `mattermost-desktop` protocol
  handler, pre-auth header injection in `webRequest`,
  `setPermissionRequestHandler`, or deep-link validation in `second-instance`
  and `open-url`.
- `unvalidated-ipc-handler`: registers or changes an `ipcMain` handler for a
  channel sent from `externalAPI.ts` that reads caller-supplied arguments
  without `ipcValidate`.
- `web-preferences-weakened`: disables `contextIsolation` or `sandbox`, enables
  `nodeIntegration`, or turns off `webSecurity` for any web contents.

## Medium

- `startup-order-change`: reorders startup in `initialize.ts` or `app.ts`
  (config load, `app.whenReady`, window creation, handler registration), or
  adds work that can block or throw before the main window shows.
- `single-instance-broken`: changes the single-instance lock or
  `second-instance` handling so a second launch can start a duplicate app
  instance against the same `userData` directory.
- `platform-specific-path`: adds production code that only works on one
  platform without a `process.platform` or `__IS_MAC_APP_STORE__` guard, or
  weakens such a guard.
- `singleton-wiring`: adds an import that creates a circular dependency between
  singletons, such as `webContentsManager.ts` importing `TabManager` or
  `PopoutManager`, or breaks singleton initialization order.

## Low

- `internal-ipc-change`: adds or updates an IPC channel or handler used only by
  internal views through `internalAPI.js`.
- `lifecycle-or-plumbing`: routine quit, relaunch, auto-launch
  (`AutoLauncher.ts`), crash reporting (`CriticalErrorHandler.ts`), context
  menu, theme, locale or user-activity plumbing.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior and
  registration order.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the handler registration or the hook. For a startup change, say which
platform and packaging (DMG, Mac App Store, MSI, Linux) to launch and what to
check on first run and on upgrade.
