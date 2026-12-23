# Docs and translations

Owners: @devinbinnie, @lieut-data
Why it matters: these files do not ship as app code, so almost every change is
Low. The exceptions are committed secrets and ICU placeholder changes in
`i18n/en.json` that break rendering across every translated locale.
Reference: `i18n/README.md`, `i18n/glossary/README.md`.

## High

- `secret-committed`: adds a credential, token, private key, signing material
  or real customer data to any file.

## Medium

- `i18n-placeholder-changed`: changes or removes a placeholder such as `{name}`,
  or the plural or select structure, of an existing message in `i18n/en.json`.

## Low

- `docs-content`: documentation text, `AGENTS.md`, `README.md`, `CHANGELOG.md`,
  images and examples.
- `translations`: new or edited translation strings that keep their
  placeholders, including catalog updates from the translation pipeline.
- `i18n-tooling-and-glossary`: `i18n/config.json`, `i18n/baseline.json`,
  `scripts/check_i18n.mjs`, `scripts/i18n_formatter.js`, and glossary terms or
  notes.

## Focus hints

Anchor `i18n-placeholder-changed` on the changed message and say which
placeholder moved. For `secret-committed`, anchor on the line and never repeat
the value.
