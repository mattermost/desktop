# Certificates, auth, permissions and secrets

Owners: @devinbinnie, @edgarbellot
Why it matters: certificate trust, pre-auth secrets, basic auth, client
certificates, web permissions and per-server secrets must stay scoped to the
server origin that owns them. Session attributes are device signals sent to the
server for access control. A decision that carries over to another origin, or a
secret that leaks to a log or another server, is a security incident.
Reference: `src/main/security/AGENTS.md` and the navigation and authentication
instructions in `.coderabbit.yaml`.

## High

- `decision-crosses-origin`: a certificate, permission, pre-auth, basic-auth or
  client-certificate decision can apply to an origin other than the one it was
  made for, or is cached or coalesced without the server origin in its key.
- `certificate-trust-loosened`: accepts a certificate the user has not trusted,
  persists trust without consent, or stops checking the fingerprint or origin.
- `permission-auto-granted`: grants a web permission (media, screen capture,
  notifications, geolocation, fullscreen) without the existing per-origin check
  or prompt, or a failed or cancelled prompt resolves as granted.
- `secret-exposed`: a pre-auth secret, a basic-auth credential or a
  `secureStorage` value is logged, sent to a renderer that does not own it,
  stored in plain text, or sent to another server.
- `session-attributes-scope`: session attributes are sent to a URL that is not
  the owning server's API, or more device data is collected or sent.
- `new-session-attribute`: adds a session attribute or changes when attributes
  are requested or sent, which can expose new device data and must be
  documented.
- `csp-nonce-weakened`: changes how CSP nonces are generated or checked in
  `nonceManager.ts` so they become predictable or reusable.

## Medium

- `permission-flow-change`: changes how a permission prompt is shown, settled or
  persisted, including OS-level media access checks on macOS and Windows.
- `auth-prompt-change`: changes when the pre-auth, basic-auth or client
  certificate prompt opens, re-opens or is cancelled.
- `persisted-format-change`: changes the on-disk format of the certificate or
  permission stores, or migrates it.

## Low

- `refactor-same-checks`: a rename, move or refactor that keeps every check, its
  origin scoping and its order.
- `logging-only`: log wording that logs no secret, header value or token.

## Focus hints

Anchor on the line where a decision is made, cached or looked up. In `check`,
say which origin the decision is keyed on and what a second server should see.
For `secret-exposed`, anchor on the line and never repeat the value.
