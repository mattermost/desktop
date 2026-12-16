# Navigation, deep links and URL trust

Owners: @devinbinnie, @edgarbellot
Why it matters: these files decide what may load inside the app, what opens in
the external browser, and which URLs count as belonging to a configured server.
A regression here lets an untrusted origin run inside an app window. Most of
the security fixes in the last year landed here and were cherry-picked to every
supported release.
Reference: `src/app/views/AGENTS.md` and the navigation instructions in
`.coderabbit.yaml`.

## High

- `untrusted-origin-loads`: a navigation guard (`will-navigate`,
  `did-start-navigation`, `setWindowOpenHandler`, `will-redirect`) or a deep
  link handler now lets an origin that is not a configured server, or a
  `mattermost-desktop://` internal page, load inside an app window instead of
  the external browser.
- `window-open-unchecked`: opens a new window or popup without the existing
  origin and popup checks, or lets a plugin popup navigate off its server.
- `url-trust-loosened`: changes a URL comparison or parser in `url.ts`
  (`parseURL`, `isTrustedURL`, `isInternalURL`, `isUrlType` or the subpath
  comparisons) so that more URLs are treated as internal or trusted, including
  on a parse error.
- `external-open-unsafe`: a URL reaches `shell.openExternal` without the
  protocol allowlist in `allowProtocolDialog.ts`, or the allowlist grows by
  default.
- `local-network-bypass`: weakens the local network access checks in
  `localNetworkAccess.ts`, or a request path skips them.
- `deep-link-argument`: command-line or `mattermost://` deep link arguments
  parsed in `ParseArgs.ts` reach navigation, config or file paths without the
  existing validation.

## Medium

- `navigation-behavior-change`: changes which URLs open internally or
  externally, or how deep links are routed, without loosening a trust check:
  for example a new internal route, subpath handling or redirect handling.
- `url-parsing-change`: changes URL normalization or parsing in `url.ts` that
  other modules depend on.
- `protocol-dialog-change`: changes the protocol allowlist prompt or how its
  decisions persist.

## Low

- `error-path-change`: non-security fallback or error-path tweaks when opening
  a link or navigating fails.
- `refactor-same-checks`: a rename, move or refactor that keeps every check
  and its order.
- `logging-only`: log wording, without logging full URLs that carry tokens.

## Focus hints

Anchor on the guard or comparison that changed. In `check`, give a concrete URL
the reviewer should try (another origin, a subpath of a configured server, a
`mattermost-desktop://` page, a malformed URL) and say where it should end up.
