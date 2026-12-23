# Review risk

This folder is the risk policy for pull requests in `mattermost/desktop`. An
assessor rates every PR **Low**, **Medium** or **High** against it, so reviewers
spend less time on low-risk PRs and know exactly where to look on risky ones. It
decides how deep a review goes, not whether code is correct; every PR still
needs a human approval.

## How it works

The assessor is the `review-risk` app on Corellia, Mattermost's agent control
plane. Depending on the deployment it assesses every push to an open, non-draft
PR, or only PRs given the `AI/review risk` label. For each head commit it:

1. loads this policy from the head of the **default branch** (`master`), never
   from the PR, so a PR cannot relax the rules it is judged by, and PRs on
   release branches use the current policy;
2. maps the changed files to areas with `areas.yaml`;
3. starts a Cursor agent that follows the app's shared contract, rates each
   area against its rubric and submits findings anchored on changed lines;
4. validates the submission and computes the PR's tier in code. Any failure
   rates the PR High;
5. when a challenger is configured, starts a second agent on another model that
   upholds or dismisses each Medium and High finding, and re-rates the PR
   without the dismissed ones. If it fails, the first rating stands.

The shared contract (tier meanings, how area ratings combine, the escalators,
doubt, anchors, the finding cap and the assessment fields) is the same for every
repository and lives in the app, in
`apps/review-risk/src/workflows/assess/policy/contract.ts` in
mattermost/corellia, not in this folder.

You can get a rough rating before opening a PR: ask an agent to follow
`.claude/skills/review-risk/SKILL.md`, or use `/review-risk` in a tool that
loads skills from `.claude/skills/`.

## Files

| File | What it holds |
| --- | --- |
| `areas.yaml` | The area index (`version: 2`): id, name, owners, rubric, floor and path globs, the `default_rubric` file, the `calibration` file and the `ignore` list of generated files |
| `general.md` | The rubric for the area `general`: files no area maps (`default_rubric`) |
| `CALIBRATION.md` | Prose on what CI already guarantees; both agents read it for every area. At most 8 KB |
| `areas/<id>.md` | One rubric per area |
| `SKILL.md` | A local-run guide for people and coding agents. The assessor does not read it |
| `README.md` | This file, for people. The assessor does not read it |

Any change in this folder rates the PR High and needs a review from the
review-risk maintainers in `CODEOWNERS`. A change takes effect for assessments
that start after it merges to `master`.

## Areas

| Area | Floor | Covers |
| --- | --- | --- |
| `external-api` | Medium | `externalAPI.ts` and the published `@mattermost/desktop-api` types |
| `navigation-and-links` | Medium | Navigation guards, plugin popups, deep links, URL trust, protocol allowlist, local network access |
| `auth-and-permissions` | Medium | Certificates, pre-auth and basic auth, web permissions, secure storage, CSP nonces, session attributes |
| `main-process` | Low | Startup, app-wide hooks and IPC registration |
| `windows-and-views` | Low | Server views, tabs, popouts, modals, menus, tray and the Calls widget |
| `servers` | Low | Server list, remote config and server URL handling |
| `config` | Low | `config.json`, migrations, IPC schemas in `Validator.ts`, GPO and MDM |
| `notifications-and-downloads` | Low | OS notifications, Do Not Disturb and downloads |
| `diagnostics-and-telemetry` | Low | Logs, diagnostics, Sentry and performance sampling |
| `renderer-ui` | Low | The React UI for internal views |
| `packaging-and-release` | Low | Fuses, entitlements, installers, `electron-builder` scripts, update check and release workflows |
| `build-and-dependencies` | Low | `package.json`, webpack, Electron upgrades and patches |
| `ci` | Low | CI workflows, repository automation and `.coderabbit.yaml` |
| `e2e` | Low | Playwright E2E suite, Jest setup and the test hooks in `src/main/e2e/` |
| `docs-and-translations` | Low | Markdown and the `i18n/` catalogs and pipeline |

The three Medium floors list production files only, so a test-only change in
those folders is not raised by the floor. Tests and test infrastructure are
always Low, except an ungated test hook that runs in a production build.

## `areas.yaml`

- Paths are repository-relative. `*` matches within one path segment, `**`
  matches any number of segments, and both match names that start with a dot.
  Negated globs (`!…`) are not allowed. Every glob must match at least one file.
- A file can match several areas; each one is assessed.
- Unknown keys make the whole file invalid, and an invalid policy on `master`
  rates every PR High until it is fixed there.
- Keep `ignore` in sync with `path_filters` in `.coderabbit.yaml`.

## Adding or changing an area

1. Write `areas/<id>.md` from an existing rubric. Encode rules the team already
   agrees on, and link existing docs instead of copying them.
2. Add the area to `areas.yaml` with its owners, rubric, floor and paths.
3. Add a `CODEOWNERS` line for the rubric file if its owners differ from the
   policy folder's default owners.
4. Check the change: the YAML parses, every glob matches a file
   (`git ls-files ':(glob)<glob>'`), and the rubric's rules follow the format
   below.

Changing a rubric changes how PRs are rated. Never reuse a rule id for a
different rule, and prefer adding a rule over rewording one so earlier
findings stay meaningful.

## Rubric format

Every rubric, `general.md` included, lists its rules under headings named
exactly `## High`, `## Medium` and `## Low`; a rule's tier is the heading it
sits under. Each rule is one list item that starts with a lowercase kebab-case
rule id in backticks, unique within the rubric, then a colon and the rule. A
`## Focus hints` section after the tiers tells the assessor where to anchor
findings and what to ask the reviewer to verify.
