# CI workflows and end-to-end tests

Owners: @yasserfaraazkhan, @saturninoabril, @devinbinnie
Why it matters: tests, test infrastructure and CI test workflows do not ship to
users and are always Low. The only exceptions here are CI workflow security
(leaked secrets, unpinned third-party actions) and ungated test hooks in
`src/main/e2e/` that execute in production builds.
Reference: `e2e/AGENTS.md`, `.cursor/AGENTS.md`.

## High

- `ci-secret-exposure`: a workflow exposes a secret or token: untrusted
  `github.event` fields interpolated into `run:`, `pull_request_target` or fork
  PRs that check out or run PR code with secrets, or `permissions` widened to
  write where only read is needed.

## Medium

- `unpinned-action`: adds a third-party action not pinned to a full commit SHA.
- `test-hook-in-production`: removes or bypasses the `NODE_ENV === 'test'`
  guard in `src/main/e2e/` so test stubs or test IPC handlers execute in a
  production build.

## Low

- `tests-and-e2e`: any change to E2E specs, helpers, fixtures, sharding,
  `src/jest/` setup, or `NODE_ENV === 'test'`-gated hooks in `src/main/e2e/`,
  including adding, editing, skipping or removing tests.
- `ci-test-and-tooling`: CI test workflows, triggers, status or override logic,
  `.cursor/` setup, `.coderabbit.yaml`, CI reporting, and dependabot bumps of
  pinned actions.

## Focus hints

Anchor on the `run:`, `uses:`, trigger or `permissions` line for workflow
security findings, or on the removed `NODE_ENV === 'test'` guard for
`test-hook-in-production`. Never repeat a secret value.
