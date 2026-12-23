# Sonarly

**A self-hosted music server for your own collection: one Go container that indexes your existing music folder read-only, serves it over OpenSubsonic to any Subsonic client, and ships a web player.**

Your files stay on your disk in your folder structure. Sonarly indexes, never appropriates, and runs scanning, SQLite, and serving of the built React client inside a single process.

[![CI](https://github.com/miquelrosell99/sonarly/actions/workflows/ci.yml/badge.svg)](https://github.com/miquelrosell99/sonarly/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/screenshots/dark/now-playing.jpg">
  <source media="(prefers-color-scheme: light)" srcset="docs/img/screenshots/light/now-playing.jpg">
  <img alt="Sonarly Now Playing view" src="docs/img/screenshots/dark/now-playing.jpg">
</picture>

| Home | Albums | Playlists |
|---|---|---|
| ![Home — featured albums and most played](docs/img/screenshots/dark/home.jpg) | ![Albums — the catalog as cards](docs/img/screenshots/dark/albums.jpg) | ![Playlists — static and smart](docs/img/screenshots/dark/playlists.jpg) |

Light-theme variants and the rest of the screens live in [docs/img/screenshots/](docs/img/screenshots/) and are captured against a throwaway local container by [`scripts/screenshots/run.sh`](scripts/screenshots/run.sh).

## Contents

- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Features](#features)
- [Clients and integrations](#clients-and-integrations)
- [Documentation](#documentation)
- [Project status](#project-status)
- [Repository layout](#repository-layout)
- [Contributing, security, and license](#contributing-security-and-license)

## Quick start

Requires Docker Engine 20.10+ with the Compose plugin, plus a host folder of music.

```bash
git clone https://github.com/miquelrosell99/sonarly.git
cd sonarly

cp .env.example .env
# Edit .env: set SESSION_SECRET=$(openssl rand -hex 32) and MUSIC_LIBRARY_PATH=/path/to/music
cp docker/compose.yaml.example compose.yaml

docker compose up -d
```

Open **http://localhost:4533** (change host port with `SONARLY_PORT`). The first visit runs the setup wizard to create the admin account and starts the initial scan. Verify the server is up and ready with:

```bash
curl -fsS http://localhost:4533/healthz   # expected: {"status":"ok"}
curl -fsS http://localhost:4533/ready     # expected: {"status":"ready"} (DB reachable)
```

Plain `docker compose up -d` pulls `ghcr.io/miquelrosell99/sonarly:latest` (the latest stable tag). To build the image from source instead, run `docker compose up -d --build`. For `docker run`, source builds, and data layout, see [docs/getting-started.md](docs/getting-started.md).

From source you need Go 1.23, Node 22 + pnpm 9, Python 3 + Mutagen, and ffmpeg (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## How it works

One Go binary serves three surfaces over the same domain modules and SQLite database: the React SPA (served from the image's `/app/web-dist` via `staticfs`), a native management REST API at `/api`, and an OpenSubsonic adapter at `/rest`. Background jobs and a polling watcher reconcile the filesystem catalog into SQLite without modifying audio files.

```mermaid
flowchart LR
  B["Web browser"] --> SPA["React SPA (staticfs)"]
  B --> API["Native REST /api"]
  C["Subsonic clients"] --> SUB["OpenSubsonic /rest"]
  SPA --> API
  subgraph S["Sonarly (one Go process, one container)"]
    API --> MOD["Domain modules + job queue"]
    SUB --> MOD
    MOD --> DB[("SQLite (WAL)")]
    MOD --> SCAN["Scanner / ingest / tags"]
  end
  MOD --> FS[("Music, ingest, and user folders")]
  SCAN --> FS
```

## Features

- **[Filesystem-authoritative library](docs/features/adding-music.md)** — point it at your existing music folder; scans are read-only and tag writes or renames are explicit actions only. Includes ingest drop folders, `review/` quarantine, and chunked uploads.
- **[OpenSubsonic-compatible API](docs/features/subsonic-clients.md)** at `/rest` — Feishin, Symphonium, and other Subsonic clients connect with token auth.
- **[Web player](docs/features/player.md)** — sample-exact Web Audio clock gapless playback (progressive `<audio>` fallback for codecs the browser cannot decode), queue with Auto DJ, sleep timer, synced lyrics, Media Session/OS media keys, and album-art tinted chrome.
- **Library management** — polling watcher plus periodic and manual scans, [auto-organization and duplicate strategies](docs/features/administration.md), and explicit tag editing via Mutagen.
- **[Smart playlists](docs/features/smart-playlists.md)** — rule-based playlists resolved by a SQL compiler, with [sharing modes](docs/features/playlists.md) including tokenized guest links.
- **[Multi-user with real boundaries](docs/features/libraries-and-access.md)** — per-user library assignment enforced on browse, search, and stream; automatic private per-user libraries with optional upload quotas; per-user favorites, ratings, history, and [statistics](docs/features/statistics.md).
- **Boring tech, one container** — a single static Go binary with pure-Go SQLite, served as one Docker image with the web client baked in.

See [docs/feature-status.md](docs/feature-status.md) for Today vs Designed labels and each feature page's "Not there yet" limits.

## Clients and integrations

| Surface | How to connect / run | Docs |
|---|---|---|
| Web client | Built into the image and served by the Go process at `/` | [Web interface](docs/features/web-interface.md) |
| Subsonic / OpenSubsonic apps (Feishin, Symphonium, Music Assistant) | Server URL `http://<host>:4533/rest`, token auth (username + password) | [Subsonic clients](docs/features/subsonic-clients.md) · [API reference](docs/api.md) |
| Operator CLI (`tag-genres`) | `docker compose exec sonarly /app/sonarly tag-genres ...` (dry-run by default) | [CLI reference](docs/cli.md) |

## Documentation

- **Users:** [Documentation index](docs/README.md) · [Getting started](docs/getting-started.md) · [Configuration](docs/configuration.md) · [Troubleshooting & FAQ](docs/troubleshooting.md) · [Feature status](docs/feature-status.md)
- **Machine surfaces:** [API reference](docs/api.md) (OpenAPI spec `server/api/openapi.yaml` + OpenSubsonic `/rest`) · [CLI reference](docs/cli.md)
- **Operators / developers:** [Deployment](docs/developers/deployment.md) · [Architecture](docs/developers/architecture.md) · [DB schema](docs/developers/db-schema.md) · [Development](docs/developers/development.md) · [Design language](docs/developers/design-language.md) · [CONTRIBUTING.md](CONTRIBUTING.md)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md) (Keep a Changelog — notable changes per release, with an `[Unreleased]` section)

## Project status

**Stable 3.1.x** — annotated `v*` tags on `main` (latest `v3.1.x` series) trigger `release-docker.yml` to publish semver tags and `:latest` to GHCR; GitHub Releases are not created, so annotated tags and root [CHANGELOG.md](CHANGELOG.md) are the release record. The Go modular-monolith server is the production server (cut over from the retired TypeScript server in 2.0.0). Always back up the database and your music before upgrades ([backup and rollback](docs/developers/deployment.md#backup-and-rollback)).

## Repository layout

- `server/` — Go server module: `internal/modules/` domain packages, `opensubsonic/` adapter, SQLite migrations in `internal/db/migrations/`, OpenAPI spec in `api/openapi.yaml`.
- `web/` — React 19 + Vite 8 + TypeScript 7 client (`src/features/` grouped into `playback`, `curation`, `system` boundary contexts).
- `docker/` — all-in-one Dockerfile, entrypoint, and compose examples.
- `scripts/` — dependency-free repo gates (module boundaries, docs links, Keep a Changelog format) and screenshot capture.
- `docs/` — person-facing documentation (the changelog lives at root `CHANGELOG.md`); `agents/` and `AGENTS.md` — agent/maintainer conventions.

## Contributing, security, and license

- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, build traps, tests/gates, Conventional Commits, and the Keep a Changelog ritual.
- **Security:** [SECURITY.md](SECURITY.md) documents private reporting status, scope, and trust boundaries.
- **AI-assisted development:** Sonarly is developed with assistance from AI coding agents under human direction; human review is required before merging, and all contributions pass the same gates.
- **License:** [GNU Affero General Public License v3.0](LICENSE), with third-party notices in [NOTICE](NOTICE).
