# Sonarly

A self-hosted music server for your own collection: it indexes the music folder you already have, serves it through the OpenSubsonic API so any Subsonic client works, and ships a dark, art-first web player for browsing and playback.

Your files stay on your disk in your folder structure — Sonarly indexes, never appropriates, and scans are read-only toward your files.

[![Go](https://img.shields.io/badge/Go-1.23-00ADD8?logo=go&logoColor=white)](https://go.dev/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)](https://sqlite.org/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![OpenSubsonic](https://img.shields.io/badge/OpenSubsonic-1.16.1-FF6B6B)](https://opensubsonic.netlify.app/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)

![Sonarly — Now Playing view (dark theme)](docs/img/screenshots/dark/now-playing.jpg)

| Home | Albums | Playlists |
|---|---|---|
| ![Home — featured albums and most played](docs/img/screenshots/dark/home.jpg) | ![Albums — the catalog as cards](docs/img/screenshots/dark/albums.jpg) | ![Playlists — static and smart](docs/img/screenshots/dark/playlists.jpg) |

Screenshots show the dark theme. Light-theme variants and the rest of the screens (tracks, album detail, statistics, admin, smart playlist editor, setup wizard) live in [docs/img/screenshots/](docs/img/screenshots/) and are re-captured automatically by [`scripts/screenshots/`](scripts/screenshots/).

## How it fits together

```mermaid
flowchart LR
  subgraph S["Sonarly (one Go process, one container)"]
    SPA["Web SPA (embedded staticfs)"]
    API["Native REST /api"]
    SUB["OpenSubsonic /rest"]
    DB[("SQLite (WAL)")]
    JOB["Scanner, ingest and job queue"]
  end
  B["Web browser"] --> SPA
  B --> API
  C["Subsonic clients"] --> SUB
  SPA --> API
  API --> DB
  SUB --> DB
  JOB --> DB
  JOB --> M[("Music and ingest folders")]
  API --> M
  SUB --> M
```

## Features

- **[Filesystem-authoritative library](docs/features/adding-music.md)** — point it at your existing music folder; there is no import step and no proprietary store. Scans are read-only; tag writes are explicit actions only.
- **[OpenSubsonic-compatible API](docs/features/subsonic-clients.md)** at `/rest` — Feishin, Symphonium, and other Subsonic clients connect out of the box.
- **[Web player](docs/features/player.md)** — gapless playback, queue with Auto DJ, sleep timer, synced lyrics, Media Session/OS media keys, and player chrome tinted from the current album art.
- **Library management** — automatic scanning (watcher + periodic), ingest drop folder with a review quarantine for unparseable files, chunked uploads, [auto-organization and duplicate strategies](docs/features/administration.md), and tag editing (Mutagen-backed).
- **[Smart playlists](docs/features/smart-playlists.md)** — rule-based playlists that re-resolve as the library changes, with [sharing modes](docs/features/playlists.md) including tokenized guest links.
- **[Multi-user with real boundaries](docs/features/libraries-and-access.md)** — per-user library assignment enforced on every browse, search, and stream; per-user favorites, ratings, history, and statistics.
- **Boring tech, one container** — a single Go binary with embedded SQLite, served as one Docker image with the web client baked in.

## Quick start

```bash
git clone https://github.com/miquelrosell99/sonarly.git
cd sonarly

cp .env.example .env
# Edit .env: SESSION_SECRET=$(openssl rand -hex 32) and MUSIC_LIBRARY_PATH=/path/to/music
cp docker/compose.yaml.example compose.yaml

docker compose up -d
```

Open `http://localhost:4533` — the first visit runs the setup wizard to create the admin account, and the first scan starts automatically. For the `docker run` variant, source builds, and where data lives, see [docs/getting-started.md](docs/getting-started.md).

Requirements: Docker Engine 20.10+ with Compose (or Go 1.23, Node 22 + pnpm 9, Python 3 + Mutagen, and ffmpeg when running from source).

## Project status

**Stable 3.1.x** — the Go modular-monolith server is the production server (the Go rewrite cut over from the original TypeScript server in 2.0.0). Latest releases are tagged `v*` on `main`. Always back up the database and your music before updates ([backup and rollback](docs/developers/deployment.md#backup-and-rollback)). Known limits per feature are listed in [docs/feature-status.md](docs/feature-status.md) and each feature page's "Not there yet" section.

## Documentation map

| Area | Links |
|---|---|
| Front door | [docs/README.md](docs/README.md) — grouped index of every guide |
| Install and first run | [docs/getting-started.md](docs/getting-started.md), [docs/configuration.md](docs/configuration.md), [docs/troubleshooting.md](docs/troubleshooting.md) |
| Features | [docs/feature-status.md](docs/feature-status.md) (Today vs Designed) and [docs/features/](docs/features/) (one page per feature, including [smart playlists](docs/features/smart-playlists.md)) |
| Machine surfaces | [docs/api.md](docs/api.md) (`/api` and `/rest`), [docs/cli.md](docs/cli.md) (`tag-genres`) |
| Deployment and schema | [docs/developers/deployment.md](docs/developers/deployment.md), [docs/developers/db-schema.md](docs/developers/db-schema.md), [docs/developers/design-language.md](docs/developers/design-language.md) |
| Development | [docs/developers/development.md](docs/developers/development.md), [docs/developers/architecture.md](docs/developers/architecture.md), [docs/philosophy.md](docs/philosophy.md) |
| Changelog | [docs/changelog/README.md](docs/changelog/README.md) (root [CHANGELOG.md](CHANGELOG.md) is a pointer) |
| Community | [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [AGENTS.md](AGENTS.md) |

## Repository layout

- `server/` — Go server (single module): `internal/modules/` domain packages, `opensubsonic/` adapter, SQLite migrations under `internal/db/migrations/`.
- `web/` — React 18 + Vite 6 + TypeScript client (`src/features/` grouped by module-boundary contexts).
- `docker/` — all-in-one Dockerfile, entrypoint, and `compose.yaml.example`.
- `scripts/` — dependency-free repo gates (module boundaries, docs links, fragment changelog) and screenshot capture.
- `docs/` — person-facing documentation and fragment changelog; `agents/` and `AGENTS.md` — agent/maintainer conventions.

## Tech stack

- **Server**: Go 1.23, `net/http` + chi v5, SQLite via `modernc.org/sqlite` (pure Go, WAL), ffmpeg for transcoding, python3 + Mutagen for tag writes.
- **Web client**: React 18 + Vite 6 + Tailwind CSS 3, wouter, TanStack Query, Zustand, route-level code splitting.
- **Deployment**: single all-in-one image ([docker/Dockerfile](docker/Dockerfile)) built from the repo root.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests/gates, Conventional Commits, and the fragment-changelog ritual. Security policy and design boundaries: [SECURITY.md](SECURITY.md).

[GNU Affero General Public License v3.0](LICENSE). Additional notices in [NOTICE](NOTICE).

Developed with assistance from AI coding agents; human review and validation are required before merging changes.
