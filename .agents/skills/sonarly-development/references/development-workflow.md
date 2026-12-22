# Development workflow

Canonical: `agents/build-commands.md` + `agents/quick-reference.md`.
Toolchain: Node 22 + pnpm **9.0.0** (pinned, corepack), Go 1.23.

## Commands (verbatim)

```sh
pnpm install                  # web deps
pnpm test                     # Vitest
pnpm -r build                 # tsc + vite build + bundle budget (last step)
cd server && go build ./...   # compile
go vet ./...                  # static analysis
go test ./... -count=1        # full Go suite
go run ./cmd/sonarly          # run server (env required)
pnpm --filter @sonarly/web contract:gen          # regen web/src/contract/schema.ts
pnpm test:gates                # Go ring + web module boundary gates + self-tests
pnpm changelog:build           # rebuild docs/changelog month pages + index from fragments
pnpm docs:check                # changelog fragment sync + Markdown link/anchor gate
npx @redocly/cli lint openapi.yaml               # spec lint (config server/api/redocly.yaml)
```

Full-stack dev: server on :3000
(`SESSION_SECRET=$(openssl rand -hex 32) SONARLY_LIBRARY_PATH=… go run ./cmd/sonarly`),
Vite on :5173 proxying `/api` + `/rest` → :3000.

CI (`.github/workflows/ci.yml`): triggers on PRs to main, a nightly cron
(`23 3 * * *`) covering main's head, and manual dispatch — no per-push CI on
main. Job body: pnpm install `--frozen-lockfile` → `pnpm -r build` →
`pnpm test` → regenerate the contract schema and `diff` against the committed
`schema.ts` (drift fails).

## CI-equivalent gate (run before claiming done)

```sh
pnpm install && pnpm -r build && pnpm test
cd server && go build ./... && go vet ./... && go test ./... -count=1
```

## Release flow (user-facing changes)

1. Record the change as a fragment in `docs/changelog/entries/YYYY-MM/YYYY-MM-DD-NNNN-<slug>.md`
   (one `- **type(scope): ...**` bullet; rules in `docs/changelog/README.md#adding-an-entry`)
   and run `pnpm changelog:build` — never edit root `CHANGELOG.md` (it is a
   pointer) or generated month pages by hand. Verify with `pnpm docs:check`.
2. Push `main` with fragments and regenerated pages staged together. When
   cutting a release tag, `main` is already compiled and green — no
   `[Unreleased]` rename or release-commit heading edit is needed.
3. `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z` — the
   `release-docker.yml` workflow publishes `ghcr.io/miquelrosell99/sonarly`
   at `:vX.Y.Z`, `:X.Y.Z`, `:X.Y` and — for stable semver tags only —
   `:latest` (build-arg `SONARLY_VERSION=${{ github.ref_name }}`;
   prerelease tags never clobber `:latest`). Pushes to `main` that touch
   `server/**` / `web/**` run `publish-docker.yml` for `:nightly`; scheduled
   `nightly-docker.yml` publishes dated snapshots from main's head.
4. Live stack tracks `:nightly` via Komodo `auto_update` (or `docker compose
   pull && docker compose up -d` from the fleet stacks folder) — see the
   `sonarly-operations` skill.

## Standing rules

- Ship workflow (AGENTS.md): never leave complete verified work uncommitted;
  commit → push `main`; hold back only when told not to ship or the action is
  hard to undo.
- Same-pass doc updates: a changelog fragment (`pnpm changelog:build` +
  `pnpm docs:check`), the feature page in `docs/features/` (or `docs/cli.md` /
  `docs/api.md` / `docs/configuration.md` / `docs/developers/*` runbook) the
  change affects, `docs/feature-status.md` when status/limits shift,
  `agents/*` (the reference the change affects), and this skill's references.
- Never re-tag; a broken release is fixed by the next patch version.

## Concurrent sessions

More than one agent (or human) session may work in this repo — and against
the same dev environment — concurrently. Assume it by default.

- **Worktrees live in `.worktrees/`** (gitignored): `git worktree add
  .worktrees/<slug> -b <slug> main`. Concurrent sessions on unrelated tasks
  each default to their own worktree — own branch, own `pnpm install`
  (shared store makes it cheap), own gate runs (`pnpm -r build && pnpm test`
  + the Go suites) — so one session's half-done slice cannot break another's
  tests; the main checkout is where slices land, not where concurrent
  development happens. Dev servers are NOT isolated: each session takes
  distinct ports (server :3000, Vite :5173 — Vite auto-increments). A solo
  session or a trivial docs-only slice may stay in the main checkout. Never
  a random sibling folder.
- **Landing + cleanup**: slices land one at a time in the main checkout —
  fetch, rebase the session branch onto the freshest main, fast-forward
  merge, push; if main moved or `.git/index.lock` is present another landing
  is in flight — wait, re-fetch, redo the rebase. Then clean up: `git
  worktree remove .worktrees/<slug>` + `git branch -d <slug>` (the safe
  delete only succeeds once the slice is fully merged).
- **Shared record files**: changelog fragments (`docs/changelog/entries/` —
  new file per slice; rebuild generated pages with `pnpm changelog:build`),
  `docs/`, `agents/`, `AGENTS.md`, and the API contract
  (`server/api/openapi.yaml` + the regenerated `web/src/contract/schema.ts`)
  are touched by nearly every slice and conflict at merge time by
  construction — keep edits minimal and anchored; resolve conflicts by
  keeping both blocks, never dropping another slice's entry.
- **Parallel sessions**: detect before writing — `git status --porcelain` +
  `git log --oneline -5` at session start, `git worktree list` (a stale
  entry from a crashed session gets pruned once confirmed dead — never a
  live sibling), a present `.git/index.lock`, already-bound dev ports,
  `docker compose -f compose.yaml ps` for the live stack. Handle: per-file
  staging only (never `git add -A` / `git commit -a`); red tests in files
  you didn't touch are another session's in-flight work (report, don't
  fix); avoid stack-wide actions without checking; re-read files that change
  under you; snapshot-commit your own verified states early — uncommitted
  work is one rebase away from gone. Base discipline: the
  `agent-repo-workflow` user skill.
