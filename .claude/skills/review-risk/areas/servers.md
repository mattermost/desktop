# Server management and connectivity

Owners: @devinbinnie
Why it matters: `ServerManager` owns the list of configured servers, and these
files fetch remote config and validate server URLs. URLs built from a server's
remote config (such as `SiteURL`) decide which origin the app trusts, so a bad
value can point the app at the wrong origin.
Reference: `src/common/AGENTS.md`.

## High

- `remote-url-trusted`: a URL from a server response or remote config is used
  to build a trusted server URL, route or request without `parseURL`
  validation, or replaces a configured server URL without the user's action.
- `server-list-loss`: a change can drop, reorder or overwrite configured
  servers (including predefined servers from GPO, MDM or build config) when
  saving, migrating or updating them.
- `request-credentials`: a request in `requests.ts` or `serverAPI.ts` now sends
  cookies, pre-auth headers or tokens to a URL that is not the owning server.

## Medium

- `server-url-handling`: changes how server URLs are normalized, compared,
  edited or updated, including subpaths.

## Low

- `server-plumbing`: routine server renaming, switching, event emission, or
  server-info fetch, retry, timeout and caching tweaks that cannot lose
  configured servers or change URL or credential scoping.
- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: unit tests and test helpers — adding, editing, skipping or
  removing tests is always Low.

## Focus hints

Anchor on where the URL is parsed or stored. In `check`, give the input to try:
a server with a subpath, a remote config with a different `SiteURL`, an invalid
URL, or a predefined server.
