# External Desktop API

Owners: @devinbinnie, @edgarbellot
Why it matters: `externalAPI.ts` (`window.desktopAPI`) runs in every remote
Mattermost server page. Any script on that server, plugins included, can call
every member, so it is the app's main trust boundary. `api-types/` is published
to npm as `@mattermost/desktop-api` and older web app versions still call it.
Reference: `src/app/preload/AGENTS.md`, the "Validating renderer-supplied
arguments" section of `AGENTS.md`, and the `externalAPI.ts` instructions in
`.coderabbit.yaml`.

## High

- `unvalidated-handler`: adds or changes a `desktopAPI` method whose
  `ipcMain` handler reads caller-supplied arguments without `ipcValidate` from
  `common/Validator`, or with a schema that leaves a field the handler reads
  unchecked.
- `privileged-exposure`: exposes `ipcRenderer`, an Electron or Node object, a
  generic "send any channel" helper, or an internal-only capability (config
  writes, server management, file system access, secure storage) through
  `contextBridge`.
- `cross-server-effect`: a new or changed method lets one server's page read
  another server's data, act on another server's view, the app's internal
  views, or the OS beyond the method's stated purpose (opening URLs or files,
  navigating, creating or focusing windows).
- `sender-check-removed`: removes or weakens an `event.sender` check that
  limits a handler to one kind of view (Calls widget, popout parent).
- `unsafe-return-value`: returns or forwards the IPC event, an Electron or Node
  object, a secret, or another server's data to the page, or a listener that
  does not go through `createListener`.
- `breaking-desktop-api`: removes a `DesktopAPI` member, narrows a parameter
  type or changes a return type in `api-types/index.ts`, so web app versions
  that still call it break.
- `test-hook-exposed`: test-only exposure such as `testHelper` is reachable
  without the `process.env.NODE_ENV === 'test'` guard.

## Medium

- `new-api-method`: adds a `desktopAPI` method or listener whose handler is
  validated and scoped to the calling server.
- `page-to-main-data`: code outside `desktopAPI` (window or document listeners,
  `ipcRenderer.on` blocks) starts sending page-controlled data to the main
  process.
- `api-types-drift`: changes a `desktopAPI` method without the matching change
  to `api-types/index.ts`, or bumps the `@mattermost/desktop-api` version.
- `api-behavior-change`: changes what an existing method does, its timing, or
  when it fires, in a way the web app can observe.

## Low

- `types-or-docs-only`: comments, JSDoc or type-only changes in
  `api-types/index.ts` that keep every member's shape.

## Focus hints

Anchor on the `desktopAPI` member or the `contextBridge` call. In `check`, name
the IPC channel and say where its `ipcMain` handler is and what to verify there:
the `ipcValidate` schema, the sender check and what the handler does with the
arguments. Any change to this area should get a security review before merge.
