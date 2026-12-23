# Libraries, users, and access boundaries

Multi-folder libraries, who can see which folders, and optional automatic per-user private libraries. Day-to-day ingest into those folders is covered by [adding music](adding-music.md), library admin settings by [administration](administration.md), and how external apps respect the same boundary by [Subsonic clients](subsonic-clients.md).

## Users and library assignment

Admins create and manage accounts. Each user is assigned one or more libraries, and assignment is a real boundary: every browse, search, stream, and download is limited to the assigned libraries. When user libraries are not enabled, assign at least one library or the user sees nothing. Admins bypass library assignment and see all libraries.

In **Add User** and **Edit User** dialogs, **Personal library quota (GB)** caps how much music a non-admin user can upload into their personal library. `0` or blank (the default) disables the quota; setting a positive GB value shows a muted estimate next to the input (`≈ N songs at 320 kbps MP3`, assuming ~4 minutes per track = 9.6 MB per song and 1 GB = 10⁹ bytes). The user table also shows a **Library quota** column. Quotas apply to non-admin uploads, not admin uploads.

## Account self-service

Every signed-in user can manage their own password, API keys, and streaming transcode preferences without an admin. In the web UI these live in **Settings → Profile** (password and API keys) and **Settings → Playback → Streaming quality** (transcode format and bitrate).

### Password and sessions

- Changing your password requires your current password (verified with bcrypt before any database write) and a new password of at least 8 characters.
- One rotation updates **both** the web login hash (`password_hash`, bcrypt) and the AES-256-GCM-encrypted Subsonic password (`subsonic_password_encrypted`) from the same new password. Subsonic clients using token authentication (`t = md5(password + salt)`) must switch to the new password immediately; the next sync with the old password fails. Clients authenticating with an API key (`X-API-Key` or Subsonic `apiKey`) are unaffected.
- **Session semantics:** rotating your password invalidates every *other* session on that account (other browsers and devices are signed out), while your current session stays signed in. Existing API keys are **not** revoked by a password change — revoke a leaked key separately under API keys. Rotating `SESSION_SECRET` on the host is still separate and breaks all stored Subsonic passwords until users re-set their passwords (see [Subsonic clients](subsonic-clients.md)).

### API keys

API keys let scripts and clients call `/api/*` (or `/rest/*`) with an `X-API-Key` header instead of a session cookie.

- **List and create:** give a key a short name (1–100 characters, trimmed). The server generates a random `snk_…` token and returns the plaintext **once** in the create response (and in a one-time copy box in the web UI). Only its SHA-256 hex digest is stored in `api_keys.key_hash` — the list never contains plaintext tokens or hashes, and you cannot reveal a key again after dismissing the box. Pre-existing keys created before self-service metadata show an empty name.
- **Last used:** `last_used_at` records the most recent successful `X-API-Key` authentication through the API middleware (ISO 8601, or `null`/"Never" if unused). Writes are throttled to at most once per 60 seconds per key, so `last_used_at` can lag real usage by up to a minute and hot stream requests do not pay for a database write every time.
- **Revoke:** deleting a key revokes it immediately (`WHERE id = ? AND user_id = ?` — you can only revoke your own keys, and an unknown or someone else's key id returns `404`). Clients using a revoked key get `401`.
- **Session-only credential management:** minting API keys, revoking them, and changing your password require a **session cookie**, never `X-API-Key` (`403 Session authentication required`). A leaked API key therefore cannot mint replacement keys or take over the account password, even though it can otherwise call ordinary `/api` endpoints. Listing keys (`GET /api/me/api-keys`) is allowed with either credential and only ever returns your own metadata.

### Streaming quality (transcode format and bitrate)

Under **Settings → Playback → Streaming quality** you can set your own transcode format (`mp3`, `aac`, or `opus`, or server default) and maximum bitrate (`64`–`320` kbps, or blank for server default). These are the same `users.transcode_format` and `users.max_bitrate_kbps` columns an admin can edit in the user admin dialog — either surface overwrites the shared columns, and clearing to default (`null`) restores NULL. Your bitrate is a hard ceiling on streams: if you (or a Subsonic client) request a lower bitrate, the lower bitrate is used; a higher request is clamped down to your cap (`min(requested, userCap)`).

Still admin-only: creating, deleting, or promoting/demoting accounts (roles and admin flag); assigning or revoking library access (`user_libraries`); personal-library upload quotas; and resetting another user's password or playback settings. Users never change their own `isAdmin` or `storageQuotaGb` through self-service endpoints.

Cover art images (including resized thumbnails) are protected by the same library assignments: cached thumbnails are only served after the caller passes `user_libraries` scope or a playlist share-token check. The server stores disposable resized JPEG thumbnails in `<DataDir>/cache/covers/` (capped at 256 MiB and 4,096 files, least-recently-used evicted first, automatically invalidated when cover bytes change). Deleting files from that folder is always safe — missing thumbnails simply regenerate on the next request — and an unwritable cache folder never blocks cover art.

## Per-user private libraries

Set `SONARLY_USER_LIBRARIES_PATH` to a dedicated bind-mounted folder to give every user account — **including admins** — an automatic personal library. The container binary leaves it unset (disabled); `docker/compose.yaml.example` enables it by default with container path `/media/users` and host bind source `USER_LIBRARIES_PATH` (default `./config/sonarly/user-libraries`):

- Sonarly creates `<root>/<user-id>` on disk and registers it under the display name `<username>'s Library` with `owner_user_id` set, `is_default` locked off, and an owner grant in `user_libraries` (shown with a lock icon in the library selector; UUID folder names survive username changes). It is granted only to that user; content access still follows `user_libraries` scope for non-admins while admins bypass content scope.
- **Library dropdown vs admin management vs content scope:** the picker endpoints/UI (`GET /api/libraries` and `LibrarySelector` in the sidebar/top bar, plus upload destination choices) list shared/non-personal libraries (all non-personal libraries for admins, assigned non-personal libraries for non-admins) **plus your own personal library** — and **never list another user's personal library**, even for admins or if an admin manually grants it to someone in `user_libraries`. If a previously stored selection (for example in `localStorage`) points to a library no longer in the picker, the UI resets it to `null` ("All libraries"). This is separate from **content scope**: `GetScope` is unchanged, so admins still have global content scope and can reach another user's personal-library content in browsing/search/streams and Subsonic `getMusicFolders`, while non-admins only reach `user_libraries` assignments (and `library_id IS NULL` songs stay admin-only). The admin management page (**Admin → Libraries**, `GET /api/admin/libraries`) still lists **all** libraries including every user's personal library.
- Folders, library rows, and the owner's access grant are **auto-created and auto-healed** at startup, on user creation (first-run setup, admin create for either role, and public signup), and every 10 minutes; pre-existing admin accounts without one get it backfilled automatically at next boot. Promoting or demoting an account keeps its existing personal library (same row, folder, and `owner_user_id`). Custom display names and extra admin-granted shares are left alone. Sonarly never creates a missing top-level root (a missing mount must not be masked on the container filesystem) and refuses to start if that root overlaps another library root.
- User libraries never become the default library (`is_default` is locked off and their paths are locked in the admin UI). Owners can browse, search, favorite, playlist, and stream their private library immediately; tag edits and manual scan triggers remain admin operations. Owners can add private tracks to playlists, including shared playlists — sharing a playlist shares its tracks with recipients.
- **Self-uploads:** owners open **User menu → Upload** to upload music into their personal library from the web UI (the dialog targets only uploadable libraries and defaults to the currently active library when the user can upload there, otherwise falling back to their personal library). Uploads run through the same chunked upload → ingest → organize pipeline as admin uploads, landing inside the user's UUID folder. Only **MP3, FLAC, OGG, and M4A** audio files are accepted (non-music files and hidden folders are rejected in the dialog and on the server); duplicate handling uses the selected strategy. Files missing required tags (title/artist/album) follow normal ingest review rules. If an admin set a library quota, exceeding it fails the upload with `storage quota exceeded`. Owners cannot upload into shared libraries just because they can listen to them — only libraries they own.
- Deleting a user **keeps the folder and audio files on disk**, removes their access, and detaches `owner_user_id` (the library becomes an unassigned regular library an admin can reassign or delete). A newly created user later gets a **new UUID folder**; files are never moved or deleted automatically. To stop auto-provisioning, clear `SONARLY_USER_LIBRARIES_PATH` (in compose, set `- SONARLY_USER_LIBRARIES_PATH=` directly in `compose.yaml` `environment:`, since an empty `.env` value falls back to `/media/users`) — while the feature is enabled, deleting a user's managed library row in the admin UI only resets it (auto-heal recreates it on the next pass).

## Libraries

The default library is seeded from `SONARLY_LIBRARY_PATH` on first boot. Additional libraries are folders added in the admin panel (mount more host folders under `/media/...` and register them); each has its own organize pattern and its own ingest subfolder.

![Admin — libraries](../img/screenshots/dark/admin-libraries.jpg)

## Not there yet

- Regular users cannot assign libraries to themselves — assignment is an admin action (or automatic provisioning via `SONARLY_USER_LIBRARIES_PATH`).
- Owners of per-user private libraries can self-upload into their own library, browse, favorite, and play its tracks, but tag edits and manual scan triggers for them remain admin operations.
