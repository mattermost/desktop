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
  suite on each OS, but a maintainer can waive it with `E2E/Override`, and the
  suite does not cover signed installers, upgrades from older versions, Mac App
  Store builds, GPO or MDM policies, or more than one real server.
- Nothing in PR CI checks Electron fuses, entitlements, signing, or that an
  existing user's `config.json` still loads.

Most PRs are app plumbing (windows, tabs, menus, settings, modals) and are Low
or Medium. High is for the trust boundaries: `externalAPI.ts` and its handlers,
navigation guards and URL trust, certificate, permission and secret decisions,
Electron fuses, entitlements and signing, and changes that can break existing
user config. Security fixes in those areas are usually cherry-picked to every
supported release branch, so a mistake there ships widely.
