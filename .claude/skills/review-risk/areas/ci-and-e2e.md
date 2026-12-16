# CI workflows and end-to-end tests

Owners: @yasserfaraazkhan, @saturninoabril, @devinbinnie
Why it matters: these files do not ship to users, except the end-to-end hooks in
`src/main/e2e/`, which are compiled into the app. CI changes are frequent and
mostly safe; the risks are leaked secrets, a check that passes when it should
fail, and test hooks that run in production.
Reference: `e2e/AGENTS.md`, `.cursor/AGENTS.md`.

## High

- `ci-secret-exposure`: a workflow exposes a secret or token: untrusted
  `github.event` fields interpolated into `run:`, `pull_request_target` or fork
  PRs that check out or run PR code with secrets, or `permissions` widened to
  write where only read is needed.
- `test-hook-in-production`: code in `src/main/e2e/` or another test hook can
  run in a production build, for example because it is not gated on
  `NODE_ENV === 'test'` or is imported from production code.
- `false-green-gate`: a required check or status (unit tests, `E2E/Run`,
  `E2E/Override`, per-OS E2E statuses) can now report success when tests failed
  or did not run.

## Medium

- `required-check-change`: changes what a required check runs, its triggers or
  its pass and fail rules, including E2E status and override handling.
- `unpinned-action`: adds a third-party action not pinned to a full commit SHA.
- `shared-test-infra`: changes E2E fixtures, global setup, sharding, or the
  shared test server provisioning that every spec relies on.
- `cloud-agent-setup`: changes `.cursor/` scripts that provision servers or
  enter credentials.

## Low

- `spec-change`: adds or updates E2E specs or helpers without weakening what
  they check.
- `ci-reporting`: changes CI notifications, triage summaries or report wording.
- `dependency-bot-bump`: dependabot bumps of pinned actions.
- `tests-weakened`: deletes or skips tests, or loosens assertions.

## Focus hints

Anchor on the `run:`, trigger or `permissions` line. For `tests-weakened`,
anchor on the removed or loosened assertion and name what it covered in
`relatedLocation`. Never repeat a secret value.
