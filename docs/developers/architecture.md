# Architecture

Sonarly is a self-hosted music server. A single Go process serves three things:

1. **OpenSubsonic API** (`/rest/`) — compatible with Subsonic/OpenSubsonic clients (Feishin, Symphonium, DSub, Ultrasonic, …), implemented as an adapter over the same services the native API uses.
2. **Native management REST API** (`/api/`) — used by the React web UI. Contract: [`server/api/openapi.yaml`](../../server/api/openapi.yaml).
3. **Static web UI** (`/*`) — the built React app, served by `internal/staticfs` with an SPA fallback (production).

A DB-backed job queue with a single worker runs scanning, ingest, organize, and artist-image jobs. A pure-Go polling watcher detects library changes and queues coalesced resyncs; interval schedulers trigger periodic work.

## Contents

- [Repository layout](#repository-layout)
- [Server modules](#server-modules-serverinternalmodules)
- [Request pipeline](#request-pipeline)
- [Database](#database)
- [Background work](#background-work)
- [Data flow](#data-flow)
- [Web app](#web-app)
- [Libraries and scoping](#libraries-and-scoping)
- [OpenSubsonic compatibility](#opensubsonic-compatibility)

## Repository layout

```
server/                 # Go server (the only server)
├── cmd/sonarly/        # entrypoint: config → db → modules → http server
├── internal/
│   ├── config/         # env config (SESSION_SECRET, SONARLY_*); validated at boot
│   ├── db/             # connection pragmas + embedded migration runner (ledger)
│   ├── httpserver/     # chi router, middleware, error contract {"error": "..."}
│   ├── staticfs/       # SPA static serving with index.html fallback
│   ├── buildinfo/      # version string (ldflags-injected)
│   └── modules/        # one package per domain (below)
└── api/openapi.yaml    # native REST contract, coverage-tested against the router

web/                    # React web client
└── src/
    ├── features/       # domain-first pages/components (albums, playlists, admin, …)
    ├── components/     # shared UI primitives (PlayerBar, Sidebar, ui/*, …)
    ├── contract/       # generated OpenAPI types (schema.ts; types-only, not yet imported)
    ├── types/          # domain types (entities, preferences, smart-playlist rules)
    ├── hooks/          # react-query hooks and interaction logic
    ├── stores/         # Zustand client-state stores (player, library, theme)
    └── lib/            # api client, utilities

docker/                 # Dockerfile (all-in-one image), entrypoint.sh, compose example
docs/                   # user-facing documentation
```

Import rings (`pnpm test:gates` in CI): platform packages (`internal/config`, `db`, `httpserver`, `staticfs`, `audio`, `buildinfo`) never import `modules/`, and domain modules never import `modules/opensubsonic`. Web features are grouped into `playback`, `curation`, and `system` contexts whose cross-context imports are ratcheted by `scripts/gates/check-web-module-boundaries.mjs`.

## Server modules (`server/internal/modules/`)

The server is a modular monolith: each domain owns its package, its repository functions (parameterized SQL), and its HTTP handlers. Cross-module imports go through the owning module, never its internal files.

| Module | Responsibility |
|---|---|
| `system` | health probes (`/health`, `/healthz`, `/ready`) |
| `auth` | sessions (SQLite store, signed cookie), login throttle, API keys, secret box for Subsonic passwords |
| `users` | user CRUD, admin gates, profiles, preferences (allowlisted keys), avatars |
| `catalog` | songs/albums/artists/genres/years read APIs, scoped by `user_libraries`; serves `GET /api/cover-art/{id}` (grant-checked for anonymous share viewers) |
| `library` | scanner (filesystem↔DB reconciliation), job queue with typed payloads, single-goroutine worker, polling watcher, schedulers; library CRUD/admin + `user_libraries` assignment and scope policy |
| `ingest` | drop-folder import, validation, organize, duplicates, review quarantine |
| `uploads` | chunked upload sessions with streaming reassembly + stale-session GC |
| `tags` | tag-edit and cover-art write handlers (`tags/coverart.go`); tag reading in pure Go (`internal/audio`) and writing via python3+mutagen; embedded cover art cached in SQLite `cover_arts` |
| `playlists` | static + smart playlists, one access policy, shares, share tokens; the whitelisting smart-playlist SQL compiler |
| `search` | FTS5 prefix search, synced inside the write transactions |
| `statistics`/`home`/`autodj` | listening stats, home aggregation, auto-dj scoring |
| `playback` | streaming (direct + ffmpeg transcode), scrobble, bookmarks |
| `players`/`events` | now-playing tracking, SSE job-event feed |
| `interactions` | favorites/ratings over the same junction rows the adapter writes |
| `opensubsonic` | the full `/rest` adapter: envelope, auth hook, DTOs, ~40 endpoints |
| `admin` | dashboard: system tasks (+history), status, missing files, ingest runs |
| `suggestions`/`providers` | autocomplete whitelist (`suggestions`), MusicBrainz/LRCLIB proxies (rate-limited, `providers`) |
| `artistimages` | artist image/metadata sync job and admin routes |

## Request pipeline

- `cmd/sonarly/main.go` wires config → db (pragmas + migrations) → modules → chi router → graceful shutdown via `signal.NotifyContext`. A boot push enqueues the initial scan.
- Middleware: request logging (slog), session resolution, per-route admin/scoping guards.
- Native routes live in each module; errors serialize as JSON `{"error": "..."}` with a proper status code.
- The `/rest` adapter runs its own envelope/auth layer but delegates to the same services — one policy and one data path for playlists, streams, and user data.
- Static serving: existing files from `SONARLY_WEB_DIST` on disk (`staticfs` serves the directory, not an embedded binary FS) with cache headers; unmatched extensionless non-API GET routes fall back to `index.html`; `/api/*` and `/rest/*` are never intercepted.

```mermaid
flowchart TD
  B["Web browser"] --> API["Native /api (session cookie or X-API-Key)"]
  C["Subsonic client"] --> SUB["OpenSubsonic /rest adapter (token+salt or apiKey)"]
  API --> SVC["Domain module services + policy (user_libraries scope)"]
  SUB --> SVC
  SVC --> DB[("SQLite (WAL, single writer)")]
  SVC --> Q["scan_jobs queue"]
  Q --> W["Single-goroutine worker"]
  W --> FS[("Music and ingest folders on disk")]
  W --> DB
```

## Database

- SQLite via `modernc.org/sqlite` (pure Go, no CGO): WAL, foreign keys, `busy_timeout`, `synchronous=NORMAL`, a single writer connection.
- Migrations: embedded numbered SQL files in `server/internal/db/migrations/`, each in its own transaction, recorded in the `schema_migrations` ledger, forward-only. See [db-schema.md](db-schema.md) for the schema.

## Background work

- The job queue (`scan_jobs` with typed JSON payloads) coalesces pending jobs by type+target; a single-goroutine worker executes jobs with transactional per-song persistence and context-cancelled shutdown. Jobs survive restarts; stale `running` rows are failed at worker boot.
- Schedulers (all `0`-disablable): periodic full scans (`SONARLY_SCAN_INTERVAL_MINUTES`), ingest sweeps, artist image sync, review-folder cleanup.
- The watcher polls the filesystem (`SONARLY_WATCH_POLL_INTERVAL`, default 5 s) and queues coalesced resyncs — pure Go, so it works on network filesystems without inotify.

## Data flow

- Audio metadata is read in pure Go (`internal/audio`: vendored `dhowden/tag` fork + own properties reader) — no CGO, no external process.
- Metadata is *written* with a Python Mutagen subprocess (`tags` module) — an explicit user action, never part of scanning.
- Scanning upserts songs and fills album-level fields only when empty, so user edits survive rescans. Files removed from disk are deactivated, not deleted.
- Library organization renames files into a configurable pattern (default `{albumArtist}/({year}) {album}/{disc:00}{track:00} - {title}`), stored per library.
- Audio files and companion cover images live on the filesystem in the library folders; embedded/cached cover art is stored as BLOBs in the SQLite `cover_arts` table. Avatars, artist images, and upload staging live on the filesystem under `SONARLY_DATA_DIR`; catalog metadata, sessions, and user state live in SQLite.

## Web app

- React 19 + Vite 8 + TypeScript 7 + Tailwind CSS 4, React Aria Components via one owned kit (`web/src/components/ui/kit/`), wouter router, TanStack Query for server state, Zustand for client state.
- Feature-first pages under `src/features/<name>/`; shared primitives under `src/components/`.
- API access through `src/lib/api.ts` (the canonical HTTP client; auth errors are handled centrally by dispatching `sonarly:unauthorized` on 401). `src/contract/schema.ts` holds OpenAPI-generated types only — runtime code does not import it yet (planned type-consolidation source).
- Every route is lazy-loaded (per-route chunks); long lists render through virtualized lists/grids.
- Design tokens and visual principles: [design-language.md](design-language.md).

## Libraries and scoping

Libraries are admin-managed folders in the `libraries` table; the first is seeded from `SONARLY_LIBRARY_PATH`. Assignment to users is a security boundary: `user_libraries` is enforced on every content query and stream/download path (admins bypass; share-token grants stay scoped to playlist content). Optionally `SONARLY_USER_LIBRARIES_PATH` enables app-managed personal libraries at `<root>/<user-uuid>` for every user including admins (`owner_user_id` tracks ownership and auto-heal lifecycle; `user_libraries` holds the owner grant and non-admin ACL). Auto-heal creates/heals per-user subfolders, rows, and owner grants at startup, first-run setup / user creation, and every 10 minutes without ever creating a missing top-level root, and account deletion preserves folders on disk while detaching access. The picker endpoint `GET /api/libraries` lists non-personal libraries (all for admins, assigned for non-admins) plus the caller's own personal library and never another user's personal library, whereas `/api/admin/libraries` stays full and `GetScope` content scope is unchanged.

## OpenSubsonic compatibility

`/rest/` endpoints always return a `subsonic-response` envelope, even on errors (HTTP 200 with `status:"failed"` + `error{code,message}`) — many clients abort sync on HTTP 4xx/5xx bodies. Standard codes: 10 missing auth/param, 40 bad credentials, 70 data not found / out of scope. The full behavioral contract — auth precedence, format negotiation, XML mapping, 62 per-endpoint quirks — is recorded in [`server/internal/modules/opensubsonic/QUIRKS.md`](../../server/internal/modules/opensubsonic/QUIRKS.md) (living engineering contract).
