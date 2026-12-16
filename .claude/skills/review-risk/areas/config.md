# Configuration, GPO and MDM

Owners: @devinbinnie
Why it matters: every user has a `config.json` written by some older version,
and admins manage settings through Windows Group Policy and macOS MDM. A config
change that breaks an existing file resets users' servers and settings; a
policy key renamed in one place stops admins' settings from applying.
Reference: `src/common/config/AGENTS.md`, `resources/windows/gpo/README.md`,
`resources/mac/mdm/README.md`.

## High

- `config-breaks-existing`: changes the persisted config shape, a Joi rule or a
  migration (`upgradePreferences.ts`, `migrationPreferences.ts`) so an existing
  `config.json` fails validation, loses servers or settings, or is migrated
  twice.
- `policy-key-mismatch`: adds or renames a policy-managed key in
  `policyConfigLoader.ts` without the same change in the GPO templates
  (`mattermost.admx` and `en-US/mattermost.adml`) and the MDM example, or the
  reverse.
- `policy-override-lost`: a policy-managed value can now be overridden by the
  user, or stops overriding user preferences.
- `concurrent-config-write`: two writers can write the same JSON file at the
  same time through separate `JsonFileManager` instances, which can corrupt it.

## Medium

- `new-config-property`: adds a config property, with its Joi rule and, when
  required, a default in `defaultPreferences.ts`.
- `default-change`: changes a default value users get on a fresh install or
  after upgrade.
- `validator-schema-change`: changes an IPC argument schema in `Validator.ts`,
  which decides what remote pages may send.
- `gpo-template-change`: changes the GPO templates or MDM example without a
  key change.

## Low

- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on the schema, default or migration line. In `check`, say which older
config version to start from and what the user should still see after upgrade.
For a policy key, list the three places it must match.
