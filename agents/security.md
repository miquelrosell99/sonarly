## Security Considerations

- `SESSION_SECRET` must be at least 32 characters; the server refuses to start without it. It seals `users.subsonic_password_encrypted` (AES-GCM, key = SHA-256 of the secret) and signs session cookies — rotating it logs everyone out and breaks existing Subsonic client passwords.
- Session cookies are `httpOnly`, `sameSite: 'strict'`, and `secure` is controlled by `SESSION_COOKIE_SECURE` (default `false` so plain-HTTP self-hosted setups work; set `true` only behind HTTPS).
- Management API routes require a valid session (or API key) except for login/logout/setup/me and share-token playlist access.
- Per-user library assignment (`user_libraries`) is enforced on every content query and stream/download path — treat it as a security boundary, not a UI filter. Admins bypass; share tokens stay scoped to the linked playlist's songs.
- Uploads are owner- or admin-scoped: non-admins can create upload sessions only into a library they own (`owner_user_id` + `user_libraries` assignment) and can read/write/complete only sessions they created for that still-owned library (mismatches answer 404, never 403, so foreign IDs cannot be probed). Non-admin sessions always record `upload_sessions.user_id` and `identity.IsAdmin` is backed by session invalidation on role change. Upload completions accept only `.mp3/.flac/.ogg/.m4a` non-hidden paths, and non-admin uploads enforce `storage_quota_gb` under a mutex (re-PUTs and reassembly copies never double-count).
- The container drops privileges at runtime to the `PUID`/`PGID` owner of bind mounts (entrypoint creates/adjusts the `sonarly` user, then `su-exec`).
- Health probes (`/health`, `/healthz`, `/ready`) are unauthenticated and leak no state — safe for container HEALTHCHECK and load balancers.
- All SQL is parameterized; the smart-playlist compiler is whitelisting (field list fixed, values bound, never interpolated).
