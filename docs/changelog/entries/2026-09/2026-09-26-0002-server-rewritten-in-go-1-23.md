### v2.0.0-rc1 — Changed

- **Server rewritten in Go 1.23** (`net/http` + chi v5, `modernc.org/sqlite` — pure Go, WAL, single writer connection). Modular monolith under `server/internal/modules/<domain>/`: catalog, library (scanner + job queue + polling watcher + schedulers), ingest, uploads, playlists (with the whitelisting smart-playlist SQL compiler), search (FTS5), playback (direct + ffmpeg transcode), users/auth, opensubsonic adapter, and admin — one policy and one data path per domain.
- **Database migrations consolidated**: the old migration chain (001–049) is distilled into four embedded migrations (`0001_baseline` + `0002` job payloads + `0003`/`0004` FTS search), applied over the existing database in place. Migrations are forward-only, ledger-tracked (`schema_migrations`).
- **The Go binary serves everything**: web client (SPA with index.html fallback), native management REST API at `/api`, OpenSubsonic API at `/rest`, SQLite database, background jobs, SSE events.
- Web client: domain types migrated from the retired `@sonarly/shared` package into `web/src/types/`; OpenAPI-generated contract client (`src/contract/`) consumed via react-query.
- **Deployment**: single all-in-one image from `docker/Dockerfile` (web build → Go build → alpine runtime with ffmpeg, python3+mutagen, su-exec). Environment variables renamed to the `SONARLY_*` family (see docs/developers/deployment.md); `docker/entrypoint.sh` handles the PUID/PGID privilege drop.
- OpenSubsonic compatibility preserved per `.audits/opensubsonic-quirks.md` (62 observed production quirks, all implemented).
