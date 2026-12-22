# Translations

The Desktop App ships in every language with a catalog in this directory.
English is the source, in `en.json`. The other catalogs are translated by AI
agents, not by hand, with the pipeline in the Mattermost monorepo: see its
[README](https://github.com/mattermost/mattermost/blob/master/i18n/README.md)
for how a run works and is checked, and its
[AGENTS.md](https://github.com/mattermost/mattermost/blob/master/i18n/AGENTS.md)
for the brief the translating agents follow.

## What a contributor does

- **Change only `en.json`.** A feature or bug fix adds and rewords English
  strings and leaves every other catalog alone; the next translation run
  translates them. `en.json` is generated: give each message an `id` and a
  `defaultMessage` in code, through `localizeMessage` in the main process or
  react-intl in the renderer, and run `npm run i18n-extract`. CI fails if
  `en.json` is out of sync with the code.
- **Describe every string you add.** Each `en.json` entry has a `description`:
  where the string appears and what its variables refer to. Every translator,
  in every language, reads it. Write it in the message descriptor in source,
  which wins, or in `en.json`, which `npm run i18n-extract` keeps.
- **Remove a wrong translation rather than rewriting it.** Delete its key from
  that locale's catalog, in a pull request of its own. The app shows the
  English until the next run translates the string again. Don't blank the
  value instead: an empty translation fails `npm run i18n-check`.

## Languages

The set of languages, their names and their order mirror the monorepo's
webapp, in `languages.ts`. Adding or removing one is a change to the monorepo
first, then to `languages.ts`, `i18n.ts`, the catalogs here, the
[glossary](./glossary/) and `config.json`.

## Where things live

| | |
|---|---|
| `<locale>.json` | The catalogs. `en_AU.json` and `nb_NO.json` hold `en-AU` and `nb-NO`. |
| `languages.ts`, `i18n.ts` | The languages the app offers, and the catalog each one loads |
| [`glossary/`](./glossary/) | Desktop terms, their target in each language |
| `config.json` | How the monorepo's pipeline finds the catalogs here, and the checks it runs |
| `baseline.json` | For each language, the commit whose English its catalog was last brought up to date with. Written by the pipeline. |

`npm run i18n-check` checks that every catalog is valid JSON and every message
parses as ICU MessageFormat.
