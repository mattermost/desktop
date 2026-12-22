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
- `electron-major-upgrade`: upgrades Electron by a major version, which can
  introduce breaking Chromium, Node, permission, navigation or `webPreferences`
  changes.
- `new-dependency`: adds a runtime dependency built into the shipped app, or
  upgrades one by a major version.

## Medium

- `electron-upgrade`: upgrades Electron by a minor or patch version.
- `webpack-and-packaging-config`: changes webpack bundling in
  `webpack.config.*.js` (entry points, externals, loaders, target or output) or
  native Node module wiring across `webpack.config.main.js` and
  `electron-builder.ts` (`files` and `asarUnpack`).
- `new-dev-dependency`: adds a new dev dependency.
- `patch-change`: adds or changes a `patch-package` patch affecting shipped
  runtime code.

## Low

- `dev-dependency-bump`: version bumps of existing dev dependencies, minor or
  patch bumps of runtime dependencies, and version-only bumps in
  `api-types/package.json`.
- `lockfile-only`: lockfile changes that follow a `package.json` change in the
  same PR.
- `build-and-toolchain`: `tsconfig.json`, `babel.config.js`, `.nvmrc`,
  `Makefile`, `DefinePlugin` constants, and non-packaging npm scripts (changes
  to `electron-builder` scripts are assessed under `packaging-and-release`).

## Focus hints

Anchor on the version or config line. For an Electron upgrade, name the
upstream breaking changes that touch this app (permissions, navigation,
`webPreferences`, fuses) and which platform builds to check.
