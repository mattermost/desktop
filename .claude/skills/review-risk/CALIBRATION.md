# Calibration

What `mattermost/desktop` CI already guarantees, so a rule is not stretched over
something a failing check would catch.

- Every PR packages the app and runs ESLint, `tsc` type checking, the Jest unit
  tests, the CI utility tests and the `i18n/en.json` extraction check on Linux,
  Windows and macOS (`.github/workflows/ci.yaml`). Import order, type errors,
  missing strings in `en.json` and code that fails to compile on one platform
  fail CI.
- CodeQL scans every PR to `master`.
- Non-draft PRs to `master` get the `E2E/Run` label and run the Playwright E2E
  suite on each OS, though the suite does not cover signed installers, upgrades
  from older versions, Mac App Store builds, GPO or MDM policies, or more than
  one real server.
- Nothing in PR CI checks Electron fuses, entitlements, signing, or that an
  existing user's `config.json` still loads.

Tests and test infrastructure are always **Low**: adding, editing, skipping or
removing unit or E2E tests, changing mocks, fixtures, Jest or Playwright setup,
or changing CI test workflows, triggers or status gates never escalates an area
to Medium or High, except when removing or bypassing a `NODE_ENV === 'test'`
guard lets a test hook run in a production build (see `areas/e2e.md` and
`areas/external-api.md`).

Most PRs are routine UI or app plumbing (windows, bounds, menus, modals,
settings copy, internal IPC, diagnostics output, developer tooling, docs,
tests) and are **Low**. **Medium** is for changes where a mistake would
noticeably hurt users or operations (startup order, protocol or App ID
registration, platform-specific behavior needing target OS verification,
installer or `electron-builder` packaging changes, minor/patch Electron or new
dev dependency additions, download integrity, server config edits, policy key
renames, i18n placeholder changes). **High** is reserved for trust boundaries
(`externalAPI.ts` and its handlers, `Validator.ts` IPC rules, navigation guards
and URL/deep-link trust, certificate, permission, session-attribute and secret
decisions, cross-server notification routing, sandboxing), Electron fuses,
entitlements, signing and auto-update sources, major Electron upgrades and new
runtime dependencies, Mac App Store security-scoped bookmarks, view-lifecycle
leaks, renderer main-process imports, privacy or secret leaks, and changes that
can corrupt existing user config or data. Security fixes in those areas are
usually cherry-picked to every supported release branch, so a mistake there
ships widely.
