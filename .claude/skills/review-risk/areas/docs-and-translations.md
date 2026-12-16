# Docs and translations

Owners: @devinbinnie, @lieut-data
Why it matters: these files do not ship as app code, so most changes need only
an acknowledgement. The exceptions are a placeholder change that breaks every
locale, a change to the translation pipeline's configuration, and docs that
change steps admins follow.
Reference: `i18n/README.md`, `i18n/glossary/README.md`.

## High

- `secret-committed`: adds a credential, token, private key, signing material
  or real customer data to any file.

## Medium

- `i18n-placeholder-changed`: changes or removes a placeholder such as `{name}`,
  or the plural or select structure, of an existing message in `i18n/en.json`.
- `pipeline-config`: changes `i18n/config.json`, `i18n/baseline.json`, the
  catalog check (`scripts/check_i18n.mjs`) or the formatter
  (`scripts/i18n_formatter.js`).
- `admin-procedure-docs`: changes steps admins follow for GPO, MDM, installers,
  upgrades or security settings.
- `agent-instructions`: changes `AGENTS.md` files that tell coding agents how
  to handle security-sensitive code, such as IPC validation rules.

## Low

- `docs-content`: documentation text, images and examples.
- `translations`: new or edited translation strings that keep their
  placeholders, including catalog updates from the translation pipeline.
- `glossary`: glossary terms and notes.

## Focus hints

Anchor `i18n-placeholder-changed` on the changed message and say which
placeholder moved. For `secret-committed`, anchor on the line and never repeat
the value.
