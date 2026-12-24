# Contributing to Sonarly

Thanks for your interest in improving Sonarly. This guide covers development setup, build traps, test and CI gates, commit conventions, and the documentation/changelog ritual.

Sonarly has been developed with assistance from AI coding agents. Human review, testing, and judgment are essential, and contributions from the community are welcome; all contributions pass the same gates.

## Development setup

### Requirements

- Go 1.23 (`cd server && go build ./...` downloads Go module dependencies)
- Node.js 26 (local Node 22.23+ supported) + pnpm 12.30.1 (pinned via `packageManager: pnpm@12.30.1`)
- Python 3 + Mutagen (`pip3 install mutagen`) — used by the tag writer subprocess
- `ffmpeg` — used by transcoding (tests that exercise transcode fallback expect it on `PATH`)
- Docker and Docker Compose (optional, for image work)

### Local install and run

```bash
pnpm install   # web client dependencies
```

Run the server and web dev server in two terminals:

```bash
# Terminal 1 — Go server (from the repo root)
cd server
SESSION_SECRET=$(openssl rand -hex 32) SONARLY_ADDR=:3000 SONARLY_LIBRARY_PATH=/path/to/music go run ./cmd/sonarly

# Terminal 2 — web client (from the repo root)
pnpm --filter @sonarly/web dev
```

The web UI is at http://localhost:5173 (Vite proxies `/api` and `/rest` to the Go server on port 3000 — `SONARLY_ADDR=:3000` is needed because the bare binary otherwise defaults to `:8080`, while Vite's target can be overridden with `SONARLY_DEV_API`). See [docs/developers/development.md](docs/developers/development.md) for migrations, Docker builds, and the full workflow.

### Build traps

- **Contract drift fails CI:** changing any `/api` route means editing `server/api/openapi.yaml` and running `pnpm --filter @sonarly/web contract:gen` in the same commit. `spec_test.go` and CI fail if router and spec diverge or `web/src/contract/schema.ts` is stale.
- **The bundle budget fails the build:** `pnpm -r build` finishes with `bundle-budget.mjs` (entry >250 KiB raw, lazy chunk >350 KiB, total JS >900 KiB fails). Avoid pulling new dependencies into the entry chunk.
- **Migrations are fix-forward:** never edit a shipped `server/internal/db/migrations/NNNN_*.sql`; add the next number and update [docs/developers/db-schema.md](docs/developers/db-schema.md). Migrations also run inside `sonarly tag-genres` on open.
- **Design tokens:** `node web/scripts/token-drift.mjs` fails on unregistered color literals or token drift.

## Testing and gates

The pre-merge bar is real suites, not lint (linting is not configured in this repo):

```bash
# Web (from root)
pnpm -r build                  # tsc + vite build + bundle budget
pnpm test                      # Vitest
pnpm test:gates                # Go import-ring + web feature-boundary gates and their self-tests
pnpm docs:check                # Keep a Changelog format + Markdown link/anchor gates

# Token and contract drift checks
(cd web && node scripts/token-drift.mjs)
(cd web && node scripts/contract-gen.mjs /tmp/schema.ts && diff -u src/contract/schema.ts /tmp/schema.ts)

# Server (from server/)
go build ./...
go vet ./...
go test ./... -count=1
```

There is no per-push CI on `main`: `.github/workflows/ci.yml` runs on pull requests to `main`, a nightly cron, and manual dispatch. PR CI runs build, Vitest, structure gates, docs link + changelog gates, token-drift, and contract-schema diff. CI does not run Playwright e2e; `pnpm --filter @sonarly/web test:e2e` needs a running web server (`PLAYWRIGHT_BASE_URL` overridable).

## Project structure

- `server/` — Go modular monolith: platform packages under `server/internal/` and domain packages under `server/internal/modules/` (`opensubsonic` is the outer adapter). Import rings are CI-gated.
- `web/` — React + Vite + TypeScript web client (`src/features/` grouped into `playback`, `curation`, `system` boundary contexts).
- `docker/` — all-in-one Dockerfile, entrypoint, and compose example.
- `docs/` — person-facing documentation only: `features/` (one page per feature), `developers/` (runbooks), `getting-started.md`, `configuration.md`, `api.md`, `cli.md`, and `feature-status.md` (the changelog lives at root `CHANGELOG.md`). In-flight plans never live directly under `docs/`; internal audits stay in `.audits/` and are never Markdown-linked from docs.

## Commit conventions

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
type(scope): description
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore` (and `perf`, `ci`, `build` where accurate).

Examples:

- `feat(player): add shuffle queue button`
- `fix(api): handle missing cover art gracefully`
- `docs(readme): update install instructions`

## Documentation and changelog ritual

- **Docs in the same pass:** behavior, model, API/CLI, or UX changes update their canonical page in the same commit. A rule lives in one home (`docs/features/<feature>.md` for features, `docs/configuration.md` for env vars, `docs/api.md`/`docs/cli.md` for machine surfaces); other pages link rather than duplicate. Keep `docs/feature-status.md` Today/Designed rows in sync.
- **Person-facing `docs/` only:** internal proposals go in `docs/.plans/YYYY-MM-DD-HHMM-<slug>/` (gitignored or deleted once shipped — never Markdown-linked from docs or changelogs), and shipped plans are removed once recorded in `CHANGELOG.md` and durable docs.
- **Keep a Changelog in root `CHANGELOG.md`:** use the `changelog` skill to add one concise top-level bullet in the same commit as the change under `## [Unreleased]` inside `### Added` / `### Changed` / `### Deprecated` / `### Removed` / `### Fixed` / `### Security` (omit empty groups). Describe user-visible impact in plain language; never create per-change `Verification:`/`Files:` sections, fragment files, or `docs/changelog/` pages. On rebase conflicts in `[Unreleased]`, keep both sides' bullets; never edit or drop past entries.
- **Gate before pushing changelog edits:** `pnpm docs:check` (or `node scripts/changelog.mjs && node scripts/check_docs_links.mjs` — dependency-free, no install needed) must pass locally and in CI. Never link to `.plans/` or `.audits/` from Markdown files — `scripts/check_docs_links.mjs` rejects them. Use descriptive link labels for the target page, never retired filenames like `usage.md`/`ux.md`. Keep native ` ```mermaid ` blocks parse-verified and true to shipped code.
- **Cutting a release:** in a `chore(release): vX.Y.Z` commit on green `main`, move the filled `## [Unreleased]` entries under `## [X.Y.Z] - YYYY-MM-DD` (today's date) and leave a fresh empty `## [Unreleased]` at the top, then `git push origin main` and create/push an annotated `git tag -a vX.Y.Z -m "vX.Y.Z"`. `release-docker.yml` publishes GHCR tags `:vX.Y.Z`, `:X.Y.Z`, `:X.Y`, and `:latest` (stable tags only).

## Pull request process and branch strategy

1. Branch from `main` (or use a `.worktrees/<slug>` git worktree when other sessions are active — see [AGENTS.md](AGENTS.md)). Do not commit directly onto `main` in a PR branch.
2. Make focused changes with Conventional Commit messages; never use `git add -A` in a shared checkout.
3. Add or update tests for behavioral changes. A test names the regression it catches — no render-smoke or tautology tests.
4. Update feature docs and add your entry under `## [Unreleased]` in root `CHANGELOG.md`. Never revert or drop another slice's changelog entry or edits.
5. Run the gates above and open a PR against `main` with motivation and verification evidence. Human review is required before merging.

## Code style

- Go: `gofmt` and `go vet` clean; follow module conventions in [docs/developers/development.md](docs/developers/development.md) and the `sonarly-server-conventions` project skill.
- TypeScript strict mode; prefer explicit types over `any`. Use design tokens and Tailwind theme roles rather than ad-hoc color literals.

## Reporting issues and security

Open a GitHub issue with problem description, reproduction steps, expected vs actual behavior, Sonarly version or commit hash, and relevant logs/screenshots. For security vulnerabilities read [SECURITY.md](SECURITY.md) first (private vulnerability reporting status and scope boundaries are documented there).
