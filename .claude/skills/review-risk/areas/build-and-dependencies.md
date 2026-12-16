# Build config and dependencies

Owners: @devinbinnie
Why it matters: Electron upgrades change Chromium, Node and the security
defaults underneath every view. Native modules and `patch-package` patches can
build on one platform and crash on another.
Reference: the "Webpack", "Native Node modules" and "Patches" sections of
`AGENTS.md`.

## High

- `native-module-wiring`: adds a native Node module without declaring it as a
  webpack external in `webpack.config.main.js` and listing it in
  `electron-builder.ts` (`files` and `asarUnpack`).
- `install-script-added`: adds a dependency or `postinstall` step that downloads
  or runs code at install time on developer machines and CI.

## Medium

- `electron-upgrade`: upgrades Electron, which can change permission names,
  navigation events and web preferences.
- `new-dependency`: adds a runtime dependency, or upgrades one by a major
  version.
- `patch-change`: adds or changes a `patch-package` patch, or upgrades a patched
  dependency so the patch filename no longer matches its version.
- `webpack-define-change`: adds or changes a `DefinePlugin` constant, which must
  also be in the jest `globals` in `package.json`.
- `toolchain-change`: changes the Node version, TypeScript or Babel config, or
  webpack entry points.

## Low

- `dev-dependency-bump`: minor or patch bumps of dev dependencies.
- `lockfile-only`: lockfile changes that follow a `package.json` change in the
  same PR.
- `script-alias`: npm script renames or additions for local development.

## Focus hints

Anchor on the version or config line. For an Electron upgrade, name the
upstream breaking changes that touch this app (permissions, navigation,
`webPreferences`, fuses) and which platform builds to check.
