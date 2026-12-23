# Configuration

Sonarly is configured entirely through environment variables, validated at boot — the server refuses to start with an invalid configuration and says why. The values below are the ones the server itself understands (from `server/internal/config/config.go`); the compose-level variables follow.

All `SONARLY_*` durations that accept `0` disable that trigger entirely.

## Server variables

| Variable | Default | What it does | When to change |
|---|---|---|---|
| `SESSION_SECRET` | *(required)* | Secret used to seal stored Subsonic passwords (AES-256-GCM) and to sign session cookies. Must be at least 32 characters; the server refuses to start without it. | Set once at install (`openssl rand -hex 32`). **Do not rotate casually**: it logs everyone out and breaks stored Subsonic client passwords — clients must re-authenticate. |
| `SONARLY_LIBRARY_PATH` | *(required)* | Root folder of the music library. On first boot a default library is seeded from this path. | Set to your music folder. Point it at the bind mount (`/media/music` in the container). |
| `SONARLY_USER_LIBRARIES_PATH` | *(unset — disabled in the bare binary; compose sets `/media/users`)* | Container root folder for per-user personal libraries. When non-empty, Sonarly auto-creates `<root>/<user-uuid>` for every user account (admins included, created at setup/user-create or backfilled by reconcile) with an owner grant in `user_libraries`, and auto-heals missing folders/rows/grants at startup and every 10 minutes. Must be a separate mount root that already exists and is writable — it never creates the root itself and refuses to start if it overlaps another library root or holds deeper nested library paths. User libraries are never the default library. | Set to the container bind-mount target (e.g. `/media/users`). The library dropdown (`/api/libraries`) never shows another user's personal library even for admins; admins still bypass content `user_libraries` scope and see all libraries on the admin management page (`/api/admin/libraries`). |
| `SONARLY_ADDR` | `:8080` | Listen address and port. The image and compose set `:3000`. | Only if you run the binary directly and want a different port. |
| `SONARLY_DB_PATH` | `./data/sonarly.db` | SQLite database file. The image and compose set `/data/db/sonarly.db`. Independent of `SONARLY_DATA_DIR`: moving `SONARLY_DATA_DIR` alone does not move the DB. | With a custom volume layout; set it explicitly alongside `SONARLY_DATA_DIR` so both stay on the same volume. |
| `SONARLY_DATA_DIR` | `./data` | Server-owned state: avatars, artist images, upload staging. The image and compose set `/data/db` (container path). | With a custom volume layout (also set `SONARLY_DB_PATH`). In `.env`, `SONARLY_DATA_DIR` is overloaded as the **host** bind source — see the compose table below. |
| `SONARLY_INGEST_PATH` | *(empty)* | Drop folder for ingest. Empty disables the ingest drop folder (uploads are unaffected). The image sets `/data/ingest`. | If you want the drop-folder import workflow, set it (see [adding music](features/adding-music.md#adding-music)). |
| `SONARLY_WEB_DIST` | `./web-dist` | Folder with the built web client. If the folder does not exist the server runs API-only. The image sets `/app/web-dist`. | Only to serve a custom web build. |
| `SESSION_COOKIE_SECURE` | `false` | Marks the session cookie `Secure` (HTTPS-only). | Set `true` only when serving Sonarly behind HTTPS. Default `false` keeps plain-HTTP self-hosted setups working. |
| `SONARLY_WATCH_POLL_INTERVAL` | `5` | Seconds between filesystem polls for library change detection. `0` disables the watcher (periodic scans still run). | Raise it on slow disks or network shares; see [troubleshooting.md](troubleshooting.md#library-stays-empty-after-adding-files). |
| `SONARLY_SCAN_INTERVAL_MINUTES` | `60` | Minutes between automatic full-library scans. `0` disables periodic scans. | Raise for huge libraries on slow storage; rely on the watcher instead. |
| `SONARLY_INGEST_INTERVAL_MINUTES` | `60` | Minutes between ingest folder sweeps. `0` disables them. | Lower to import drop-folder files sooner. |
| `SONARLY_ARTIST_IMAGE_INTERVAL_MINUTES` | `1440` | Minutes between artist image/metadata syncs. `0` disables the sync. | Raise if the sync is noisy; it can also be run on demand from System tasks. |
| `SONARLY_REVIEW_CLEANUP_INTERVAL_MINUTES` | `1440` | Minutes between review-folder retention sweeps. `0` disables cleanup. | Rarely changed. |
| `SONARLY_REVIEW_RETENTION_DAYS` | `30` | Default retention (days) for files parked in the ingest review folder. Overridable from Settings (media) per deployment, clamped 1–365. | Shorten if review piles up; lengthen if you need more time to fix files. |
| `SONARLY_TRANSCODE_CONCURRENCY` | `2` | Maximum concurrent ffmpeg transcodes server-wide. | Raise on a fast host with many transcode-hungry clients; see [transcoding FAQ](troubleshooting.md#how-does-transcoding-work). |
| `SONARLY_FFMPEG_PATH` | `ffmpeg` | ffmpeg binary used for transcoding; resolved via `PATH` unless overridden. | If ffmpeg lives outside `PATH` in a custom runtime. |
| `SONARLY_SIGNUP_ENABLED` | unset (`false`) | Allows visitors to create their own accounts: the login screen gains a "Create one" link to `/signup`, and `POST /api/signup` creates a regular (non-admin) user (automatically granted its own personal library if `SONARLY_USER_LIBRARIES_PATH` is set; otherwise no library assignment until an admin scopes one). When unset or `false`, the route answers 404 and the link is hidden. | Enable only for servers meant to be open to new users. |

## Compose-level variables

Set in `.env` next to `compose.yaml` (see `.env.example` and `docker/compose.yaml.example`). `docker/compose.yaml.example` forwards all tuning and feature toggles from the server table above (`SONARLY_SCAN_INTERVAL_MINUTES`, `SONARLY_WATCH_POLL_INTERVAL`, `SONARLY_ARTIST_IMAGE_INTERVAL_MINUTES`, `SONARLY_INGEST_INTERVAL_MINUTES`, `SONARLY_REVIEW_CLEANUP_INTERVAL_MINUTES`, `SONARLY_REVIEW_RETENTION_DAYS`, `SONARLY_TRANSCODE_CONCURRENCY`, `SONARLY_SIGNUP_ENABLED`, `SESSION_COOKIE_SECURE`) into the container environment with `${VAR:-default}` fallbacks, so setting them in `.env` works without editing compose. Other server variables keep compose-pinned container values (`SONARLY_ADDR=:3000`, `SONARLY_DB_PATH`, `SONARLY_LIBRARY_PATH=/media/music`, and container `SONARLY_INGEST_PATH=/data/ingest`).

**Two variables change meaning between `.env` and `compose.yaml`:** `SONARLY_DATA_DIR` and `SONARLY_INGEST_PATH` are **host bind sources** in `.env` / `volumes:` but **container paths** in `environment:`. In `.env` set their host-path values (or leave the defaults below). To disable per-user private libraries in compose, set `- SONARLY_USER_LIBRARIES_PATH=` (empty) directly in `compose.yaml`'s `environment:` block — setting an empty value in `.env` falls back to `/media/users` through `${SONARLY_USER_LIBRARIES_PATH:-/media/users}`.

| Variable | Default | What it does | When to change |
|---|---|---|---|
| `SONARLY_PORT` | `4533` | Host port mapped to container port `3000`. | If 4533 is taken. |
| `SONARLY_DATA_DIR` (host bind source) | `./config/sonarly/data` | Host folder mounted at `/data/db` (SQLite DB + server state). Distinct from the container `SONARLY_DATA_DIR=/data/db` that compose sets in `environment:`. | To keep the live DB on another volume or outside the repo checkout (use an absolute host path on fleet hosts). |
| `MUSIC_LIBRARY_PATH` | `./config/sonarly/library` | Host path of the main music library, mounted at `/media/music`. `LIBRARY_MUSIC` is the deprecated alias and is still used when `MUSIC_LIBRARY_PATH` is unset. | Point at your collection. |
| `USER_LIBRARIES_PATH` | `./config/sonarly/user-libraries` | Host folder for per-user private libraries, mounted at `/media/users` (matching `SONARLY_USER_LIBRARIES_PATH`). | Point at a folder on storage writable by `PUID`. |
| `LIBRARY_MUSIC` | *(legacy)* | Deprecated alias for `MUSIC_LIBRARY_PATH`. | Keep only in existing `.env` files; prefer `MUSIC_LIBRARY_PATH`. |
| `SONARLY_INGEST_PATH` | `./config/sonarly/ingest` | Host path of the ingest/review folder, mounted at `/data/ingest`. | If you want the drop folder somewhere else. |
| `PUID` / `PGID` | `1000` / `1000` | UID/GID the container process runs as (the entrypoint creates a matching user and drops privileges). | Match the owner of your bind mounts (see [deployment permissions](developers/deployment.md#permissions-puidpgid)). |
| `SONARLY_VERSION` | `0.0.0-dev` | Build argument injected into the binary; reported as the OpenSubsonic `serverVersion`. | CI sets it from the git tag; set it when building release images from source. |

## Development-only variables

These are read by Vite (`web/vite.config.ts`) during `pnpm dev`, never by the container or production server:

| Variable | Default | What it does |
|---|---|---|
| `SONARLY_DEV_API` | `http://localhost:3000` | Target URL for the Vite dev proxy of `/api` and `/rest`. Set it if your local Go server listens on a different port (`SONARLY_ADDR`). |
| `SONARLY_DEV_ALLOWED_HOSTS` | *(unset — localhost only)* | Comma-separated hostnames the Vite dev server is allowed to respond to (`.env.example`). Use `true` to allow all hosts (not recommended outside trusted networks). Only relevant to `pnpm dev`, never the container. |
