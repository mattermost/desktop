# Configuration, GPO and MDM

Owners: @devinbinnie
Why it matters: every user has a `config.json` written by some older version,
and admins manage settings through Windows Group Policy and macOS MDM. A config
change that breaks an existing file resets users' servers and settings, and
`Validator.ts` also enforces the IPC schemas that guard remote server pages.
Reference: `src/common/config/AGENTS.md`, `resources/windows/gpo/README.md`,
`resources/mac/mdm/README.md`.

## High

- `config-breaks-existing`: changes an existing persisted config field's name,
  type or Joi rule, or a migration (`upgradePreferences.ts`,
  `migrationPreferences.ts`), so an existing `config.json` fails validation,
  loses servers or settings, or is migrated twice (adding a cleanly defaulted
  optional setting is Low).
- `validator-weakened`: removes or loosens a Joi rule in `Validator.ts` or
  `ipcValidate` for an IPC argument that a remote page can send, so the handler
  accepts values it previously rejected.
- `policy-override-lost`: a policy-managed value can now be overridden by the
  user, or stops overriding user preferences.
- `concurrent-config-write`: two writers can write the same JSON file at the
  same time through separate `JsonFileManager` instances, which can corrupt it.

## Medium

- `policy-key-mismatch`: adds or renames a policy-managed key in
  `policyConfigLoader.ts` without the same change in the GPO templates
  (`mattermost.admx` and `en-US/mattermost.adml`) and the MDM example, or the
  reverse.
- `policy-key-renamed`: renames or removes an existing GPO or MDM policy key,
  even when all three files are updated together, because existing deployments
  keep using the old key.
- `config-schema-change`: changes an existing persisted config property or
  migration where an older `config.json` or a missing Joi rule or default in
  `defaultPreferences.ts` could behave unexpectedly.
- `validator-schema-change`: adds or changes an IPC argument schema in
  `Validator.ts` without weakening validation.

## Low

- `gpo-template-copy`: wording, help strings or comments in the GPO templates
  or MDM example with no key change.
- `default-or-optional-setting`: routine default tweaks or cleanly defaulted
  optional settings that cannot break existing `config.json` files.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on the schema, default or migration line. In `check`, say which older
config version to start from and what the user should still see after upgrade.
For a policy key, list the three places it must match. For a `Validator.ts`
IPC schema change, name the channel and handler that read the validated value.
