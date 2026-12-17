# Build config and dependencies

Owners: @devinbinnie
Why it matters: Electron upgrades change Chromium, Node and the security
defaults underneath every view. Native modules and `patch-package` patches can
build on one platform and crash on another.
Reference: the "Webpack", "Native Node modules" and "Patches" sections of
`AGENTS.md`.

## High

- `install-script-added`: adds a dependency or `postinstall` step that downloads
  or runs untrusted code at install time on developer machines and CI.
- `breaking-api-package`: breaks the published `@mattermost/desktop-api`
  package manifest in `api-types/package.json` (`name`, `main`, `types`,
  `files`, or narrower `peerDependencies`).

## Medium

- `electron-upgrade`: upgrades Electron, which can change permission names,
  navigation events and web preferences.
- `native-module-wiring`: adds or changes a native Node module's webpack
  external in `webpack.config.main.js` or its `electron-builder.ts` packaging
  (`files` and `asarUnpack`).
- `new-dependency`: adds a runtime dependency, or upgrades one by a major
  version.
- `patch-change`: adds or changes a `patch-package` patch affecting shipped
  runtime code.

## Low

- `dev-dependency-bump`: dev dependency bumps, minor or patch bumps of runtime
  dependencies, and version-only bumps in `api-types/package.json`.
- `lockfile-only`: lockfile changes that follow a `package.json` change in the
  same PR.
- `build-and-toolchain`: `tsconfig.json`, `babel.config.js`, `.nvmrc`,
  `Makefile`, `DefinePlugin` constants, webpack tweaks and npm scripts.

## Focus hints

Anchor on the version or config line. For an Electron upgrade, name the
upstream breaking changes that touch this app (permissions, navigation,
`webPreferences`, fuses) and which platform builds to check.
