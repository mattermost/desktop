# End-to-end tests and test harness

Owners: @yasserfaraazkhan, @saturninoabril
Why it matters: tests and test infrastructure do not ship to users and are
always Low. The only exception here is an ungated test hook in `src/main/e2e/`
that executes in production builds.
Reference: `e2e/AGENTS.md`.

## Medium

- `test-hook-in-production`: removes or bypasses the `NODE_ENV === 'test'`
  guard in `src/main/e2e/` so test stubs or test IPC handlers execute in a
  production build.

## Low

- `tests-and-e2e`: any change to E2E specs, helpers, fixtures, sharding,
  `src/jest/` setup, or `NODE_ENV === 'test'`-gated hooks in `src/main/e2e/`,
  including adding, editing, skipping or removing tests.

## Focus hints

Anchor on the removed or weakened `NODE_ENV === 'test'` guard for
`test-hook-in-production`.
