# Sonarly documentation

Sonarly is a self-hosted music server for your own collection: one Go container serving an OpenSubsonic `/rest` API for Subsonic clients, a management `/api` REST surface, and a React web player over your filesystem music library.

## Getting started

| Document | What it covers |
|---|---|
| [getting-started.md](getting-started.md) | Docker compose, `docker run`, source builds, first-boot wizard, data paths, and running without Docker |
| [feature-status.md](feature-status.md) | Short **Today** vs **Designed** status table across every feature area |
| [configuration.md](configuration.md) | Every environment variable: name, default, what it does, when to change it |

## Core concepts

| Document | What it covers |
|---|---|
| [philosophy.md](philosophy.md) | Filesystem-authoritative library, read-only scans, library-first browsing, OpenSubsonic compatibility, boring tech |

## Features

| Document | What it covers |
|---|---|
| [features/adding-music.md](features/adding-music.md) | Drop folders, ingest quarantine, browser uploads, and read-only library scanning |
| [features/browsing-and-search.md](features/browsing-and-search.md) | Catalog views, column settings, and full-text prefix search |
| [features/web-interface.md](features/web-interface.md) | Layout shell, themes/accents, keyboard access, loading/empty/error states, performance |
| [features/player.md](features/player.md) | Queue, sample-exact Web Audio gapless playback with `<audio>` fallback, sleep timer, bookmarks limits, scrobbling, and Auto DJ |
| [features/playlists.md](features/playlists.md) | Static playlists, sharing modes, guest share links |
| [features/smart-playlists.md](features/smart-playlists.md) | Smart playlist rule fields, operators, sorting/limits, resolve modes, compiler and API |
| [features/favorites-and-ratings.md](features/favorites-and-ratings.md) | Per-user stars and half-star ratings |
| [features/statistics.md](features/statistics.md) | Listening time, play counts, and top-list breakdowns |
| [features/libraries-and-access.md](features/libraries-and-access.md) | Multi-folder libraries, user assignment boundaries, per-user private libraries |
| [features/administration.md](features/administration.md) | `/admin` media settings, ingest runs, organize preview, duplicate strategies, system tasks |
| [features/subsonic-clients.md](features/subsonic-clients.md) | Connecting Subsonic/OpenSubsonic clients and known gaps |

## Machine surfaces and reference

| Document | What it covers |
|---|---|
| [cli.md](cli.md) | `sonarly tag-genres` operator subcommand: flags, mapping format, exit codes |
| [api.md](api.md) | Management REST API (`/api`, contract `server/api/openapi.yaml`) and OpenSubsonic API (`/rest`) |
| [troubleshooting.md](troubleshooting.md) | Problem → cause → fix runbook and merged frequently asked questions |

## Developers and operators

Runbooks live in [developers/](developers/):

| Document | What it covers |
|---|---|
| [developers/development.md](developers/development.md) | Local dev setup, commands, tests, migrations, contract regeneration |
| [developers/architecture.md](developers/architecture.md) | Module map, import rings, request pipeline, job queue |
| [developers/deployment.md](developers/deployment.md) | Docker deployment in depth: install, upgrade, backup, rollback, permissions, health checks |
| [developers/db-schema.md](developers/db-schema.md) | SQLite schema, tables, and conventions |
| [developers/design-language.md](developers/design-language.md) | Signal Archive UI tokens, typography, and visual principles |

## Changelog

Notable changes are recorded in root [CHANGELOG.md](../CHANGELOG.md) following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) (an `[Unreleased]` section plus dated version sections; historical entries appear as a date-ordered archive below). Contribution rules are in [CONTRIBUTING.md](../CONTRIBUTING.md); security reporting and boundaries in [SECURITY.md](../SECURITY.md). Agent-facing conventions live in [AGENTS.md](../AGENTS.md) and [agents/](../agents/), and maintainer-oriented internals under [docs/developers/](developers/).
