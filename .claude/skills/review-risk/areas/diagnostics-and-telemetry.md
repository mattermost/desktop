# Diagnostics, logging and telemetry

Owners: @devinbinnie
Why it matters: logs are attached to support tickets, diagnostics output is
shared by users, and Sentry sends crash data off the device. Anything written
here can leave the machine, so it must not carry secrets or private content.
Reference: `src/main/diagnostics/AGENTS.md`, `src/main/diagnostics/README.md`.

## High

- `sensitive-data-logged`: logs or reports a secret, auth header, cookie,
  token, full URL with a token or query string, message content, or file
  contents, or removes or weakens an obfuscator in
  `steps/internal/obfuscators.ts`.
- `telemetry-scope-grows`: sends new data to Sentry or another service, sends it
  when the user has turned metrics off, or changes the persisted install ID so
  it can identify a user.

## Medium

- `diagnostics-step-change`: adds or changes a diagnostics step, especially one
  that reads config, sessions or the network.
- `log-level-or-rotation`: changes log levels, log file location, rotation or
  which modules log at debug.
- `performance-sampling`: changes what the performance monitor samples or how
  often, which can cost CPU on every view.

## Low

- `log-wording`: log message wording that adds no data.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on the log or report call. In `check`, name the value that could end up
in the output and where it comes from. Never repeat a secret value.
