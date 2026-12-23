# CI workflows and repository automation

Owners: @devinbinnie, @NARSimoes
Why it matters: CI workflows and repository automation do not ship to users and
are Low except for workflow security issues (leaked secrets or unpinned
third-party actions).
Reference: `.cursor/AGENTS.md`.

## High

- `ci-secret-exposure`: a workflow exposes a secret or token: untrusted
  `github.event` fields interpolated into `run:`, `pull_request_target` or fork
  PRs that check out or run PR code with secrets, or `permissions` widened to
  write where only read is needed.

## Medium

- `unpinned-action`: adds a third-party action not pinned to a full commit SHA.

## Low

- `ci-test-and-tooling`: CI test workflows, triggers, status or override logic,
  `.cursor/` setup, `.coderabbit.yaml`, CI reporting, and dependabot bumps of
  pinned actions.

## Focus hints

Anchor on the `run:`, `uses:`, trigger or `permissions` line for workflow
security findings. Never repeat a secret value.
