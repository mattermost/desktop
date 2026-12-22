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

## Low

- `diagnostics-step-change`: adds or changes a diagnostics step whose output is
  only saved or shown locally and logs no secrets or private content (logging
  sensitive data is High under `sensitive-data-logged`).
- `logging-and-sampling`: log wording, log levels, rotation tweaks, or
  performance monitor sampling adjustments that add no sensitive data.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the log or report call. In `check`, name the value that could end up
in the output and where it comes from. Never repeat a secret value.
