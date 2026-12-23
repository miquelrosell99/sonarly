## Architecture

Sonarly is a self-hosted music server. A single Go process (`server/cmd/sonarly`) serves:

1. **OpenSubsonic API** (`/rest/`) — compatible with Subsonic clients; an adapter over the same services the native API uses (one policy, one data path).
2. **Management REST API** (`/api/`) — used by the React web UI for library management. Contract: `server/api/openapi.yaml`.
3. **Static web UI** (`/*`) — the built React app, served by `internal/staticfs` with an index.html fallback.

Background work runs on a DB-backed job queue (`scan_jobs` with typed JSON payloads): a single-goroutine worker executes scans/ingest/organize/artist-image jobs; a pure-Go polling watcher detects library changes and queues coalesced resyncs; interval schedulers trigger periodic work. All of it is context-driven for clean shutdown.

### Module map (`server/internal/modules/`)

Import rings (enforced by `scripts/gates/check-go-rings.mjs`, `pnpm test:gates`): platform packages (`internal/config`, `internal/db`, `internal/httpserver`, `internal/staticfs`, `internal/audio`, `internal/buildinfo`, …) never import `internal/modules/*`; domain modules never import `modules/opensubsonic`; `opensubsonic` is the outer adapter reaching inward. Web features are grouped into `playback`, `curation`, and `system` contexts enforced by `scripts/gates/check-web-module-boundaries.mjs` (cross-context edges beyond the measured `ALLOWED_CROSS` baseline fail; imports into the `shell` chrome feature are free).

| Module | Responsibility |
|---|---|
| `system` | health probes (`/health`, `/healthz`, `/ready`) |
| `auth` | sessions (SQLite store), login throttle, API keys, Subsonic secret box |
| `users` | user CRUD, admin gates, profiles, preferences, avatars |
| `catalog` | songs/albums/artists/genres/years read APIs, scoped by `user_libraries` |
| `library` | scanner, job queue, worker, polling watcher, schedulers; library CRUD/admin handlers (`AdminHandler`), `user_libraries` assignment, per-user library auto-provisioning (`UserLibraryManager`), and the `user_libraries` scope policy (`Scope`, `GetScope`, `Is*InScope`) |
| `ingest` | drop-folder import, validation, organize, duplicates, review quarantine |
| `uploads` | chunked upload sessions (admin or personal-library owner), streaming reassembly, music-only check, per-user upload quota, stale-session GC |
| `tags` | metadata read (pure Go) / write (python3+mutagen) |
| `playlists` | static + smart playlists, ONE access policy, shares/share tokens, SQL compiler |
| `search` | FTS5 prefix search, synced inside write transactions |
| `statistics` / `home` / `autodj` | listening stats, home aggregation, auto-dj scoring |
| `playback` | streaming (direct + ffmpeg transcode), scrobble, bookmarks |
| `players` / `events` | now-playing tracking, SSE job-event feed |
| `interactions` | favorites/ratings (same junction rows the adapter writes) |
| `opensubsonic` | the full `/rest` adapter |
| `admin` | system-tasks, status, missing files, ingest runs |
| `suggestions` / `providers` / `artistimages` | autocomplete, MusicBrainz/LRCLIB proxies, artist image sync |

### Libraries

Libraries are admin-managed folders stored in the `libraries` table (`internal/modules/library`). On first start, a default library is seeded from `SONARLY_LIBRARY_PATH` so single-folder deployments keep working. Admins manage libraries at `/admin/libraries`; the scanner, watcher, schedulers, and OpenSubsonic `getMusicFolders` all read from this table.

Optional per-user personal libraries (`SONARLY_USER_LIBRARIES_PATH`, `library/user_library.go`): when set, every user — **admins included** — gets an app-managed library rooted at `<SONARLY_USER_LIBRARIES_PATH>/<user id>` (UUID folder name, `<username>'s Library` display name, `is_default = 0` locked, path locked, `owner_user_id` column with partial unique index from migration `0008`, owner grant in `user_libraries`). `users.Service` invokes `UserLibraryManager.UserCreateHook` inside the user-insert transaction in `Setup` (first admin), `CreateUser` (admin create and public signup), rolling back on hook error and running scan enqueue post-commit; role changes keep the same personal library. Picker `GET /api/libraries` (`pickerList`) lists non-personal libraries (all for admins, assigned non-personal for non-admins) plus own personal library and never another user's personal library (even via manual grants), with `canUpload` = admin or own personal library; `/api/admin/libraries` management list and `GetScope` content scope are unchanged. Auto-heal (`Reconcile` at boot — fail-fast on error — and every 10 minutes) recreates missing child folders, rows, and owner grants, never touching custom names or extra grants and never creating a missing top-level root (mount-loss guard against overlay dirs and mass deactivation); root overlap with other library roots is rejected. Account deletion sets `owner_user_id` NULL (`ON DELETE SET NULL`) and keeps the folder on disk; user libraries are excluded from default promotion on library delete.

Owner self-uploads: non-admins may call `/api/upload/sessions*` only for libraries they own (`owner_user_id` = caller AND assigned in `user_libraries`; `LibraryPicker.canUpload` reflects this); sessions persist creator `upload_sessions.user_id` and `loadSession` enforces creator + current ownership for every session route (404 on mismatch, admins bypass). File reassembly and session completion accept only music extensions `.mp3/.flac/.ogg/.m4a` with no hidden path segments; completed uploads move to `<ingestPath>/<libraryId>` and enqueue a typed `ingest` job into that library (standard ingest validation/duplicates/organize). Non-admin uploads enforce `users.storage_quota_gb` (0 = disabled, decimal `1 GB = 10^9` bytes) under `Handler.quotaMu` as current library folder bytes + active session `chunks/` bytes (reassembly copies never double-counted).

User↔library assignment is a security boundary: `user_libraries` is enforced on every content query and stream/download path (`owner_user_id` never bypasses it; admins bypass `user_libraries`; share-token grants stay scoped to playlist content). Scanner move/replaced-row detection is restricted to the same `library_id` and requires a missing source path for checksum moves, and the watcher enqueues `resync` jobs scoped to the drifting library's `library_id` (coalesced per target payload).

In Docker, configure library bind mounts with env vars like `MUSIC_LIBRARY_PATH` (mounted at `/media/music`; legacy `LIBRARY_MUSIC` still works as a fallback) and `USER_LIBRARIES_PATH` (mounted at `/media/users` for per-user libraries). Additional non-managed libraries can be mounted at other `/media/<name>` paths by editing the compose file and then creating them in the admin panel.

### OpenSubsonic compatibility

The `/rest/` endpoints must always return a `subsonic-response` envelope, even on errors. Many Subsonic clients (including Symphonium) abort sync when they receive a plain HTTP 4xx/5xx body instead of a formatted Subsonic error — errors are therefore enveloped with HTTP 200.

Symphonium syncs by calling `search3.view` with an empty query and paginating through artists, albums, and songs. `albumCount` on artist objects and `songCount`/`duration` on album objects must reflect the real database counts; returning `0` for entities that do contain tracks causes the client to skip them or report an empty library.

Error codes (Subsonic wire semantics):

| Code | Meaning | Use when |
|---|---|---|
| 10 | Missing authentication / parameter. | Required credentials or params absent. |
| 40 | Bad credentials. | Authentication invalid (still HTTP 200). |
| 70 | Data not found. | The requested entity does not exist or is out of scope. |

For example, `/rest/getCoverArt.view` returns a Subsonic `status: failed` response with `error.code: 70` when the requested cover art ID does not exist, rather than a plain HTTP 404.

The full behavioral contract is `server/internal/modules/opensubsonic/QUIRKS.md` (62 production-observed quirks; internal engineering record) — implement against its decisions, not the spec text alone.

### Data flow

- Audio metadata is read in pure Go (`internal/audio`: vendored `dhowden/tag` fork + own properties reader) — no CGO.
- Metadata is written with a Python Mutagen subprocess (`tags` module).
- Library organization renames files into a configurable pattern (default: `{albumArtist}/({year}) {album}/{disc:00}{track:00} - {title}`). The extension is always appended.
- SQLite (WAL, single writer connection) stores songs, albums, artists, playlists, users, sessions, libraries, and job state; audio files, cover art, and avatars live on the filesystem.
