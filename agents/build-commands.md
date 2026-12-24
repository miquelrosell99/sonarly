## Build and Development Commands

```bash
# Web client dependencies
pnpm install

# Run tests (web client, Vitest)
pnpm test

# Structure gates + their self-tests (Go rings, web module boundaries)
pnpm test:gates

# Design-system token + LAW static gate (also runs inside pnpm test and publish-docker thin gate)
pnpm --filter @sonarly/web token-drift

# Brand kit → generated tokens/assets freshness (no worktree writes)
pnpm --filter @sonarly/web brand:check

# Stack / architecture / latest-stable dependency audit
node ~/.agents/skills/app-development/scripts/stack.mjs audit web

# Playwright kit bridge computed-behavior spec (needs Vite dev server; CI runs it in design-bridge-e2e)
PLAYWRIGHT_BASE_URL=http://localhost:5173 pnpm --filter @sonarly/web test:e2e

# Full real-backend Playwright suite (13 scenarios, no mocked catalog/player/share data).
# full-server.mjs builds fresh web/dist, compiles the Go server, seeds a temp copy of
# seed-library.sh music into a temp DB/library on port 3100, and cleans up on SIGTERM.
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100 pnpm --filter @sonarly/web exec playwright test -c playwright.full.config.ts

# Build the web client (tsc + vite build + bundle budget)
pnpm -r build

# Go server (from server/)
go build ./...        # compile
go vet ./...          # static analysis
go test ./... -count=1  # full test suite
go run ./cmd/sonarly  # run the server (env config required)

# CLI subcommands (same binary; run inside the container or from a build):
# Bulk-backfill genres for genreless catalog songs from a curated mapping
# ({"artists": {"Name": "Genre"}, "albums": {...}}; case-insensitive, cascade
# song artist -> album artist -> album name). Dry-run by default; writes go
# through the audio.TagWriter + library.PersistSong path (same as the tag-edit
# API, minus re-organize — backfilling a genre never moves files).
# Inside the all-in-one container the binary is /app/sonarly (not on PATH):
sonarly tag-genres -db /data/db/sonarly.db -map genres.json            # dry-run
sonarly tag-genres -db /data/db/sonarly.db -map genres.json -apply    # write

# Regenerate the web contract from the OpenAPI spec
pnpm --filter @sonarly/web contract:gen

# Production Docker deployment
cp .env.example .env
# edit .env, then:
docker compose -f compose.yaml up -d

# Production image build (deploy current checkout without a release tag)
docker build -f docker/Dockerfile \
  --build-arg SONARLY_VERSION=$(git describe --tags --always) \
  -t ghcr.io/miquelrosell99/sonarly:v2.0.0-rc1 .
docker compose -f compose.yaml up -d
```

Local full-stack dev: run the Go server from `server/` (`go run ./cmd/sonarly` with `SESSION_SECRET`, `SONARLY_ADDR=:3000` (bare default is `:8080`), `SONARLY_LIBRARY_PATH`, …) and `pnpm dev` from `web/` — the Vite dev server proxies `/api` and `/rest` to `localhost:3000` (or `SONARLY_DEV_API`). See docs/developers/development.md.

## Determining the current deployment type

Before choosing a command after code changes, check what is currently running:

```bash
# List running Sonarly containers
docker compose -f compose.yaml ps

# Or check all running containers
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
```

| Running container(s) | Deployment type | Code change action |
|---|---|---|
| `compose.yaml` service(s) up | Production Docker | Rebuild the image locally, then `docker compose -f compose.yaml up -d` (see "Production redeploys and releases" below) |
| Neither | Local dev | `go run ./cmd/sonarly` + `pnpm dev` |

For production Docker, ensure `.env` exists and contains `SESSION_SECRET`. Compose reads it automatically; no inline env vars are needed. Always confirm before rebuilding or recreating a production container, since it restarts the live service.

## Database migrations (server)

1. Add the next numbered file in `server/internal/db/migrations/` (e.g. `0005_something.sql`). Plain SQL, one transaction per file.
2. Files are embedded into the binary — `go build` picks them up; there is no copy step.
3. Applied migrations are recorded in `schema_migrations`; never edit a shipped migration — fix forward.
4. Update `docs/developers/db-schema.md` when the schema reference changes.

## Production redeploys and releases

The live `compose.yaml` runs the pre-built image `ghcr.io/miquelrosell99/sonarly` and has **no `build:` section**, so `docker compose ... --build` is a no-op there. Two supported ways to deploy new code:

**Deploy the current checkout (no release):** build the image locally and recreate the container:

```bash
docker build -f docker/Dockerfile \
  --build-arg SONARLY_VERSION=$(git describe --tags --always) \
  -t ghcr.io/miquelrosell99/sonarly:v2.0.0-rc1 .
docker compose -f compose.yaml up -d
```

**Cut a release (preferred for the fleet):** releases are published by the `Release Docker image` workflow (`.github/workflows/release-docker.yml`), which triggers on `v*` tags:

1. Ensure the release's changes are recorded under `## [Unreleased]` in root `CHANGELOG.md` (Keep a Changelog). In a `chore(release): vX.Y.Z` commit, promote the filled `## [Unreleased]` section into `## [X.Y.Z] - YYYY-MM-DD` (real calendar date) and leave a fresh empty `## [Unreleased]` above it (no version field is bumped in `package.json`). Verify `pnpm docs:check` passes.
2. Push `main` with that release commit.
3. `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`.
4. Watch the workflow (`gh run list --workflow=release-docker.yml`); it publishes the semver tags to GHCR and `:latest` for stable tags (prereleases don't clobber `:latest`). Pushes to `main` that touch shippable source (`server/**`, `web/**`, `docker/**`, lockfile) run `publish-docker.yml`, which moves `:nightly` behind a thin gate; the scheduled `nightly-docker.yml` publishes the immutable `nightly-YYYYMMDD` snapshot.
5. Redeploy the live stack (fleet stacks location, owner 2026-11-16): the RUNNING stack is the gitignored `compose.yaml` + `.env` at the fleet stacks folder (`/etc/periphery/stacks/sonarly/`), and the data lives in the same folder via absolute `.env` binds. The compose tracks the `:nightly` channel (per-push build of main's head), so redeploy = Komodo **Redeploy** on the `sonarly` stack (auto-update pulls it too). Only if Komodo is unreachable, run compose from the stacks folder (`cd /etc/periphery/stacks/sonarly && docker compose pull && docker compose up -d`) — never from another folder, and never concurrently with Komodo `auto_update` ([deployment](../docs/developers/deployment.md#image-channels)). Rollback pins an explicit `nightly-YYYYMMDD` or older semver tag.

Database migrations run automatically on container start (ledger-tracked, idempotent DDL). Rollback = restore the pre-update DB backup + the previous image tag (see docs/developers/deployment.md).

## Concurrent sessions

More than one agent (or human) session may be working in this repo — and against the same dev environment — at the same time. Assume it. (Mirrors the fleet-wide rules developed in the Notees repo, 2026-10-08.)

**Worktrees live in `.worktrees/`** (gitignored): concurrent sessions on unrelated tasks each default to their own `git worktree add .worktrees/<slug> -b <slug> main` — own branch, own `pnpm install` (the shared store makes it cheap), own gate runs (`pnpm -r build && pnpm test` + `cd server && go build ./... && go vet ./... && go test ./... -count=1`) — so one session's half-done edits can't break another's tests. The main checkout is where slices land, not where concurrent development happens. Never a random sibling folder. A solo session or a trivial docs-only slice may stay in the main checkout and commit promptly. Dev servers are NOT isolated by worktrees: each session takes distinct ports (server :3000, Vite :5173 — Vite auto-increments; note which a session uses).

**Landing + cleanup**: slices land one at a time in the main checkout — fetch, rebase the session branch onto the freshest main, fast-forward merge, push. If main moved between your rebase and your merge — or `.git/index.lock` is present — another landing is in flight: wait, re-fetch, redo the rebase. Land promptly after the gate is green; frequent small merges keep divergence small. When the slice has landed, clean up: `git worktree remove .worktrees/<slug>` + `git branch -d <slug>` (the safe delete only succeeds once the slice is fully merged), so `git worktree list` stays truthful.

**Shared record files**: root `CHANGELOG.md` (`## [Unreleased]` — append to the matching `###` group and resolve rebase conflicts by keeping both sides' bullets), `docs/`, `agents/`, `AGENTS.md`, and the API contract (`server/api/openapi.yaml` + the regenerated `web/src/contract/schema.ts`) are touched by nearly every slice. Rules: keep edits minimal and anchored; never drop another slice's entry.

**Detect before writing, and again before any shared-state operation**: `git status --porcelain` (files you did not make are another session's in-flight work) + `git log --oneline -5` (unfamiliar recent commits) at session start; `git worktree list` (parallel work lives in `.worktrees/<slug>/`; a stale entry from a crashed session gets pruned once confirmed dead — `git worktree remove --force` + `git branch -D` — never against a live, unfamiliar sibling); a present `.git/index.lock` (wait for it, never delete it reflexively); already-bound dev ports; `docker compose -f compose.yaml ps` for the live stack.

**Handle**: keep writes inside your task's files; stage per-file (`git add <path>`), never `git add -A` / `git commit -a`; never revert, delete, reformat, or "tidy" files you didn't create; red tests or vet errors in files you didn't touch are presumed to be another session's in-progress work — report them, don't fix them; if a file changes under you, re-read it and integrate, don't overwrite; avoid stack-wide actions (image rebuilds, DB resets) without checking who else is using the environment; snapshot-commit your own verified stable states early — uncommitted work is one rebase away from gone.

Base discipline: the `agent-repo-workflow` user skill (concurrent agents, snapshot commits, verify before finishing).
