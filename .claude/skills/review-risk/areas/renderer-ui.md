# Internal UI (renderer)

Owners: @devinbinnie
Why it matters: the React UI for the top bar, settings, modals and dropdowns.
It runs in trusted internal views and talks to the main process only through
`window.desktop`. Most changes here are visible but contained.
Reference: `src/renderer/AGENTS.md`.

## High

- `renderer-loads-remote`: an internal view loads or embeds remote content, or
  passes server-supplied HTML to `dangerouslySetInnerHTML`.
- `renderer-imports-main`: imports a main-process module, or Electron or Node
  APIs, directly instead of going through `window.desktop`.

## Medium

- `settings-semantics`: changes what a setting saves or how a blank or default
  value is treated, or help text that describes it.
- `accessibility-regression`: removes or changes keyboard access, focus
  handling or the accessible name of a control.
- `new-internal-api-use`: starts using a `window.desktop` call that writes
  config, manages servers or touches the file system.
- `user-facing-copy`: changes existing English strings in a way UX has not
  agreed, beyond fixing an error.

## Low

- `styling`: SCSS, layout and visual tweaks.
- `new-strings`: new strings extracted to `i18n/en.json`.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on the handler or prop that changed. For a settings change, say what the
saved value should be for an empty field and after a restart.
