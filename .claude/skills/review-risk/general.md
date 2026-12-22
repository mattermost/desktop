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
- `breaking-contract`: breaks an external contract something outside the app
  bundle relies on: the `DesktopAPI` the web app calls, a persisted config or
  GPO/MDM policy key, or a command-line flag.

## Medium

- `behavior-change`: changes existing production behavior for users or admins in
  a way that could regress core functionality.
- `platform-specific`: adds or changes OS- or platform-specific production
  behavior (such as `process.platform`, `__IS_MAC_APP_STORE__`, or Linux
  desktop/distribution branches) that needs verification on the target OS or
  distribution, or omits or weakens a platform guard.
- `concurrency`: adds or changes timers, shared mutable state, event ordering,
  caching or retries across views or windows.

## Low

- `tests`: unit or E2E test files, test helpers, fixtures, mocks, and Jest or
  Playwright setup — adding, editing, skipping or removing tests is always Low.
- `no-behavior-change`: a refactor, rename, move or type-only change that keeps
  behavior.
- `unreachable-addition`: new code that no existing code path calls yet.
- `non-production`: comments, log wording, linter or editor config, and
  developer tooling.
- `assets`: icons, images, fonts and sounds.
