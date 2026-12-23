# Internal UI (renderer)

Owners: @devinbinnie
Why it matters: the React UI for the top bar, settings, modals and dropdowns.
It runs in trusted internal views and talks to the main process only through
`window.desktop`. Most changes here are visual or contained and stay Low.
Reference: `src/renderer/AGENTS.md`.

## High

- `renderer-loads-remote`: an internal view loads or embeds remote content, or
  passes server-supplied HTML to `dangerouslySetInnerHTML`.
- `renderer-imports-main`: imports a main-process module, or Electron or Node
  APIs, directly instead of going through `window.desktop`.

## Medium

- `settings-semantics`: changes what a setting persists or how an empty or
  default value is saved, in a way that could wipe or corrupt a user's setting.

## Low

- `ui-and-copy`: SCSS, layout, styling, visual tweaks, user-facing strings,
  help text, accessibility polish, and routine `window.desktop` UI wiring.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the handler or prop that changed. For a settings change, say what the
saved value should be for an empty field and after a restart.
