# Translation glossary

Desktop-only terms: the app's windows, tabs, tray and operating-system
features. They are layered on the monorepo's
[core glossary](https://github.com/mattermost/mattermost/tree/master/i18n/glossary),
which applies here too and holds the product's shared vocabulary, such as
server, channel and message. A term in the core glossary is not repeated here.

- `en.json` — term inventory: `term -> {definition, partOfSpeech, doNotTranslate, aliases?}`.
- `<locale>.json` — one file per supported locale, named by its hyphenated
  code (`en-AU.json`, `nb-NO.json`): `term -> {target, note?}`. Key set and
  order match `en.json` exactly.

The format and rules are the core glossary's; see its
[README](https://github.com/mattermost/mattermost/blob/master/i18n/glossary/README.md).
