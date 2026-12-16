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
- `connectivity-behavior`: changes how server info or remote config is fetched,
  retried, timed out or cached.
- `server-lifecycle`: changes adding, removing, renaming or switching servers,
  or the events emitted when they change.

## Low

- `refactor-same-behavior`: a rename, move or refactor that keeps behavior.
- `tests-only`: tests added or updated without weakening what they check.

## Focus hints

Anchor on where the URL is parsed or stored. In `check`, give the input to try:
a server with a subpath, a remote config with a different `SiteURL`, an invalid
URL, or a predefined server.
