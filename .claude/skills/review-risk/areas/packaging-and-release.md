# Packaging, signing, updates and release

Owners: @devinbinnie
Why it matters: these files decide what ships to users: Electron fuses,
code-signing entitlements, installers (MSI, DMG, Mac App Store, deb, rpm,
AppImage, Flatpak), release tagging and the update check. A wrong fuse or
entitlement weakens every install; a broken installer or update check strands
users on an old version.
Reference: the "electron-builder" and "Key scripts" sections of `AGENTS.md`.

## High

- `fuse-change`: adds, removes or flips an Electron fuse in `afterpack.js`, or
  changes which platforms it applies to.
- `entitlement-added`: adds a macOS entitlement in `resources/mac/*.plist`, or
  removes sandboxing from the Mac App Store (`*.mas.*`) entitlements.
- `signing-or-notarization`: changes code signing, notarization or hardened
  runtime settings, or where signing secrets are used.
- `release-secrets-exposed`: a release or build workflow makes signing or upload
  secrets reachable from `pull_request_target`, fork PRs or untrusted
  `github.event` fields.
- `update-source-change`: changes the update check URL, how `latest.json` is
  generated, or how a newer version is chosen, so users could be pointed at the
  wrong build or never told about a new one.

## Medium

- `installer-behavior`: changes what an installer or package does on install or
  upgrade: shortcuts, auto-start entries, the executable name, the desktop
  file, MSI properties or install scope.
- `packaged-files`: changes which files are packed or unpacked from the asar,
  or the app ID or product name.
- `builder-script-change`: changes `package.json` scripts or flags that invoke
  `electron-builder`.
- `build-config-defaults`: changes `buildConfig.ts` defaults (default servers,
  update notifications, managed resources, allowed protocols) used for white
  labelling.

## Low

- `release-automation-and-notes`: release scripts (`release.sh`, version
  patching, artifact copying), nightly or PR build workflow plumbing with no
  signing, secret or update-source changes, and release markdown or post text.
- `refactor-same-behavior`: a rename, move or refactor that keeps the output.

## Focus hints

Anchor on the fuse, entitlement or builder key. In `check`, say which artifact
to build and install (MSI per-user or per-machine, DMG, Mac App Store, a Linux
package) and what to verify on a fresh install and on upgrade.
