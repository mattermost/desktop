# General rubric

Used for the area `general`: files that no area in `areas.yaml` matches, such
as shared utilities in `src/common/utils/`, shared types in `src/types/`, unit
tests outside an area's folders, and assets.

## High

- `security-boundary`: changes origin checks, IPC argument validation,
  `webPreferences`, permission or certificate decisions, secret handling, or
  input sanitization.
- `data-loss`: can delete, overwrite or corrupt user data on disk (config,
  downloads, secure storage, app state) without a migration path.
- `breaking-contract`: breaks a contract something outside the change relies
  on: the `DesktopAPI` the web app calls, a config or policy key, a
  command-line flag, or an IPC payload shared by main and renderer.

## Medium

- `behavior-change`: changes what existing production code does for users or
  admins.
- `platform-specific`: adds code that only works on one platform without a
  `process.platform` or `__IS_MAC_APP_STORE__` guard, or changes such a guard.
- `concurrency`: adds or changes timers, shared mutable state, event ordering,
  caching or retries across views or windows.
- `hot-path-cost`: adds work that runs per message, per notification, per
  navigation, or on a timer across all views.
- `error-handling`: changes how errors are handled, so a failure may be
  swallowed, retried differently or shown to users differently.

## Low

- `no-behavior-change`: a refactor, rename or move that keeps behavior.
- `unreachable-addition`: new code that no existing code path calls yet.
- `non-production`: comments, log wording, developer tooling, test helpers, or
  tests added or updated without weakening what they check.
- `assets`: icons, images, fonts and sounds.
