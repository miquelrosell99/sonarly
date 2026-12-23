# Security policy

## Supported versions

Only the **latest release tag** on `main` (the `3.1.x` series) and commits on `main` after it receive security fixes. Older release tags and historical branches (such as `feat/go-rewrite`) have no maintenance branch — upgrade to the latest `v*` release or `:latest` image first.

## Reporting a vulnerability

Please report security issues privately rather than opening a public exploit report.

- **Published advisories:** https://github.com/miquelrosell99/sonarly/security/advisories
- **Private reporting status — gap to know about:** GitHub's *private vulnerability reporting* feature is **currently disabled** on this repository (verified via the GitHub API `private-vulnerability-reporting` endpoint returning `enabled: false`), so the "Report a vulnerability" form is not available until the maintainer enables it. No dedicated security email address is published.
- **Until then, to request a private channel:** open a minimal issue at https://github.com/miquelrosell99/sonarly/issues asking the maintainer to enable GitHub private vulnerability reporting or arrange a private contact — **without** exploit details, proof-of-concept code, tokens, or sensitive host paths in the issue body. The maintainer can then enable private reporting so you can submit full reproduction steps and the affected version/commit privately.

Helpful details once on a private channel: affected tag/commit or image digest, configuration (auth mode, reverse proxy/HTTPS settings), clear reproduction steps, and impact (which user or data boundary is crossed). Responses are best-effort by the maintainer; there is no fixed response-time SLA or paid bounty program.

## Scope

In scope for vulnerability reports:

- The Go server (`server/`) serving `/rest` (OpenSubsonic), `/api` (native management REST), static SPA assets, SSE events, and media streaming/transcoding endpoints.
- The React web client (`web/`) where a defect affects server-side boundaries (session handling, token handling, XSS from stored metadata or playlist/share content).
- The official all-in-one container image (`docker/Dockerfile`, `docker/entrypoint.sh`) privilege drop and filesystem handling.

Out of scope / assumptions:

- Vulnerabilities requiring the attacker to already have host root, the container's bind-mounted filesystem write access, or `SESSION_SECRET`.
- Compromised third-party Subsonic clients on the user's own machine; denial-of-service by an authenticated admin using intentional admin operations (organize/scan), except where a regular user or unauthenticated party can trigger them.
- Availability degradation expected from `SONARLY_TRANSCODE_CONCURRENCY` saturation, which intentionally returns 503 with a retry hint rather than queueing unbounded ffmpeg processes.

## Design and trust boundaries

These boundaries define what a vulnerability looks like here (facts from the code and `agents/security.md`):

- **Secrets and sessions:** `SESSION_SECRET` must be at least 32 characters or the server refuses to start. It seals Subsonic passwords (`users.subsonic_password_encrypted`, AES-GCM with key = SHA-256 of the secret) and signs session cookies. Rotating it logs everyone out and invalidates stored Subsonic client passwords. Session cookies are `httpOnly`, `sameSite: 'strict'`; `secure` follows `SESSION_COOKIE_SECURE` (default `false` for plain-HTTP self-hosting — set `true` behind HTTPS).
- **Authentication surface:** management API routes require a valid session or API key except login/logout/setup/me and share-token playlist access. OpenSubsonic errors are enveloped with HTTP 200 and codes 10/40/70 except documented binary endpoints (`stream`/`download` return plain-text 404 on out-of-scope/missing songs).
- **`user_libraries` is a hard security boundary:** enforced on every content query and stream/download path (admins bypass). Cross-library data or audio disclosure to an unauthorized non-admin user is a security bug. Share tokens stay scoped to the linked playlist's songs; missing resources return 404 rather than 403 so existence cannot be probed.
- **Filesystem boundary:** scans are read-only toward music files. File writes happen only on explicit tag writes, ingest organize, organize tool, or uploads. Path traversal outside configured library/ingest roots is a vulnerability.
- Uploads are owner- or admin-scoped: non-admins can create upload sessions only into a library they own (`owner_user_id` + `user_libraries` assignment) and can read/write/complete only sessions they created for that still-owned library (mismatches answer 404, never 403, so foreign IDs cannot be probed). Non-admin sessions always record `upload_sessions.user_id` and `identity.IsAdmin` is backed by session invalidation on role change. Upload completions accept only `.mp3/.flac/.ogg/.m4a` non-hidden paths, and non-admin uploads enforce `storage_quota_gb` under a mutex (re-PUTs and reassembly copies never double-count).
- **SQL injection resistance:** all SQL is parameterized; dynamic fragments come only from fixed whitelists, LIKE metacharacters are escaped, and the smart-playlist compiler whitelists fields with bound values.
- **Runtime privilege drop:** the container entrypoint creates/adjusts a non-root user from `PUID`/`PGID` and drops privileges via `su-exec`.
- **Unauthenticated probes:** `/health`, `/healthz`, `/ready` are unauthenticated by design for container healthchecks and load balancers and must not leak internal state.

## Deployment hygiene

- Serve behind HTTPS and set `SESSION_COOKIE_SECURE=true` when exposing Sonarly beyond a trusted LAN (`false` is the default for plain-HTTP self-hosting).
- Generate `SESSION_SECRET` once (`openssl rand -hex 32`), keep it out of git, and do not rotate it casually (it seals stored Subsonic passwords and signs sessions).
- Keep `PUID`/`PGID` aligned with your bind-mount owner rather than running workloads as host root; the entrypoint drops to that non-root UID via `su-exec`.
- Leave public self-signup (`SONARLY_SIGNUP_ENABLED`) off unless you intend to accept untrusted registrations; pair open signups with per-user library upload quotas (`storageQuotaGb`) and least-privilege host bind-mount permissions.

See [docs/configuration.md](docs/configuration.md) and [docs/developers/deployment.md](docs/developers/deployment.md) for the canonical variable and permission rules.

If you enable GitHub private vulnerability reporting later, update this file in the same change so the reporting instructions match reality.
