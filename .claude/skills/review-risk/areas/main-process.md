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
  handler, pre-auth header injection in `webRequest`, or
  `setPermissionRequestHandler`.
- `unvalidated-ipc-handler`: registers or changes an `ipcMain` handler for a
  channel sent from `externalAPI.ts` that reads caller-supplied arguments
  without `ipcValidate`.
- `web-preferences-weakened`: disables `contextIsolation` or `sandbox`, enables
  `nodeIntegration`, or turns off `webSecurity` for any web contents.
- `single-instance-broken`: changes the single-instance lock or the
  `second-instance` and `open-url` handling so a second launch or a deep link
  can start a second app instance or skip validation.

## Medium

- `startup-order-change`: reorders startup in `initialize.ts` or `app.ts`
  (config load, `app.whenReady`, window creation, handler registration), or
  adds work that can block or throw before the main window shows.
- `new-ipc-channel`: adds an IPC channel or handler used only by internal views
  through `internalAPI.js`, or changes a payload shape both sides rely on.
- `platform-specific-path`: adds code that only works on one platform without a
  `process.platform` or `__IS_MAC_APP_STORE__` guard, or changes such a guard.
- `quit-and-relaunch`: changes quit, relaunch, auto-launch (`AutoLauncher.ts`)
  or crash handling (`CriticalErrorHandler.ts`).
- `singleton-wiring`: adds an import that creates a circular dependency between
  singletons, such as `webContentsManager.ts` importing `TabManager` or
  `PopoutManager`, or changes when a singleton initializes.

## Low

- `refactor-same-behavior`: a rename, move or refactor that keeps behavior and
  registration order.
- `menu-or-theme-tweak`: context menu entries, theme or locale plumbing with no
  change to IPC or startup.

## Focus hints

Anchor on the handler registration or the hook. For a startup change, say which
platform and packaging (DMG, Mac App Store, MSI, Linux) to launch and what to
check on first run and on upgrade.
