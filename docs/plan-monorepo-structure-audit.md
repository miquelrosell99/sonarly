# Monorepo structure audit — sonarly

Date: 2026-12-22. Base: `3dfb3d1` (v3.1.29), 625 commits of history.
Method: same criteria as the Notees ownership-boundaries audit (scale per
area, dependency graph, ownership/god-files, dependency hygiene, test
distribution, tooling/CI, docs, change coupling). Counting commands are
recorded inline so every number is reproducible.

Status (2026-12-22): cleanup items #1, #2, #3, #4, #5, #6 landed on `main`
with gates + `node --test` self-tests wired into CI (`pnpm test:gates`).
Verified: web `build` (bundle budget), `pnpm test` (849 passed, 11 skipped),
Go build/vet/full test suite in a `golang:1.23-alpine` + ffmpeg container, and
token-drift gate. No release tag per §5. In #3, `libraries.Handler` became
`library.AdminHandler` (the existing scan-queue handler already owns
`library.Handler`); the duplicate `DefaultOrganizePattern` const and test
helpers were unified. Corrections to S4: `tailwindcss-animate` is kept because
its `animate-in`/`fade-in-*`/`zoom-in-*` utilities are used by the Radix
overlay components (JS import count missed CSS utilities); `cmdk` was dropped
together with its only importer, the unreferenced `components/ui/command.tsx`;
`cn()` already owns `clsx`+`tailwind-merge`. Deferred: #7 (`browsing.go`
split) per its "when it next grows" condition; #8 (playback Playwright specs)
pending a reproducible seeded-stack e2e harness so specs are verified rather
than unrun.

> Sonarly is a two-stack repo, not a pnpm monorepo: a Go server
> (`server/`, single Go module) and a Vite/React web client (`web/`, the
> only pnpm workspace member). The audit lens maps accordingly: Go
> `internal/` layering, web feature boundaries, the OpenAPI contract seam,
> tooling/CI, and docs.

## 1. Measured state

| Area | Files | Lines | Notes |
|---|---|---|---|
| `server/` (Go) | 252 | 68,240 | single Go module, 14 direct requires |
| `server/internal/modules/` | 201 | 57,079 | **84% of server code** |
| `web/src/` (TS/TSX/CSS) | — | 58,900 | CSS included; ~59,643 with e2e |
| `web/src/features/` | 290 | 36,588 | 62% of web code, 26 features |
| `web/src/contract/schema.ts` | 1 | 6,796 | generated, CI drift-gated |
| Go test files | 98 | — | ~39% of Go files |
| Web test files | 109 | — | vitest; e2e Playwright specs: **1** |
| `agents/` (agent refs) | 11 | 475 | agent-facing |
| `docs/` (user docs) | ~20 | 1,383 | user-facing + 2 `plan-*.md` |

Go modules (`find server/internal/modules/<m> -name '*.go' | xargs wc -l`):

- opensubsonic 10,210 · playlists 5,750 · catalog 5,405 · library 5,202 ·
  ingest 4,284 · playback 3,998 · users 2,874 · autodj 2,265 · tags 2,181 ·
  uploads 1,924 · statistics 1,665 · libraries 1,472 · search 1,410 ·
  providers 1,232 · admin 1,315 · auth 1,215 · artistimages 809 · home 951 ·
  events 673 · interactions 688 · suggestions 501 · taggenres 449 ·
  players 534 · system 72
- Largest files: `opensubsonic/browsing.go` 1,421 · `library/persist.go`
  1,181 · `playlists/service.go` 1,037 · `audio/properties.go` 982 (the
  only real god-file candidates; browsing.go is an adapter dispatch table).

Web features (LOC): admin 4,324 · edit-entity 4,187 · now-playing 3,451 ·
playlists 3,180 · player 2,717 · shell 2,602 · entities 2,463 ·
library-view 2,020 · settings 1,547 · songs 1,404 · statistics 1,280 ·
albums 1,269 · (then artists, search, tracks, years, genres, labels,
composers, home, ingest, auth, organize, profile, setup).

Dependency graph:

- **Go**: acyclic by construction (compiler-enforced). `auth` is the
  import hub (every module imports it — fine). Adapter reaches inward:
  `opensubsonic → auth/playback/libraries/playlists` (correct direction).
  Notable density: `ingest → library` ×16 — ingest is the heaviest inward
  coupler.
- **Web** (`grep -rE "from ['\"]<dep>['\"]" web/src | wc -l`): wouter 84,
  @tanstack/react-query 51, zustand 7, cva 3, react-virtual 2, cmdk 1,
  radix-slot 1, clsx 1, tailwind-merge 1, **lucide-react 0,
  tailwindcss-animate 0**.

Change coupling (90 days, 95 commits touching modules/features — command:
`git log --since="90 days ago" --format=COMMIT:%h --name-only -- server/internal/modules web/src/features` + pair counter):

- Web churn dominates; Go modules are quiet (playlists 10, catalog 9).
- Top pairs: now-playing↔playlists 21, now-playing↔songs 16,
  albums↔tracks 15, home↔now-playing 15, playlists↔songs 15,
  albums↔playlists 15 — a dense **playback cluster**
  (now-playing/playlists/songs/albums/tracks/artists/search).
- Change frequency: now-playing 37, playlists 33, songs 22, admin 21,
  albums 20, settings 19.

## 2. Findings

- **S1 — `internal/modules` is 84% of the server with no codified layering.**
  The shape is already good (platform packages `db/config/httpserver/
  staticfs/contractcheck/buildinfo` sit outside `modules/`; `opensubsonic`
  is the outer adapter reaching inward), but nothing enforces the ring:
  nothing today prevents a domain module from importing `opensubsonic` or
  the adapter sinking deeper. Layering is convention, not gate.
- **S2 — `library` vs `libraries` singular/plural split.** `library`
  holds the persistence core (persist.go 1,181 lines, fts, queue);
  `libraries` holds admin CRUD + policy (admin.go, policy.go,
  repository.go). Two near-homonym modules split one bounded context;
  every reader pays the confusion tax, and `ingest → library` ×16 shows
  the persistence core is the server's busiest seam without an explicit
  contract.
- **S3 — `server/spikes/` is committed and orphaned.** `metadata`,
  `streaming`, `tablib` — zero non-spike importers, no build tags
  quarantine visible. Experimental code in the main tree compiles on
  every build and drifts from the modules it once explored.
- **S4 — dead and near-dead web dependencies.** `lucide-react` and
  `tailwindcss-animate` have **zero** importers (the mdi sprite + the
  design token system own icons/animation); `cmdk`, `@radix-ui/react-slot`,
  `clsx`, `tailwind-merge`, `@tanstack/react-virtual` each touch 1–2 files
  (likely a `cn()` helper and one-off pickers rather than real adoption).
- **S5 — the playback cluster has no boundary enforcement.** now-playing
  is the churn hub (37/95 commits) inside a dense six-feature coupling
  clique; features import each other freely (84 wouter files route
  everywhere; no import-lint gate exists). Sonarly already has strong
  gate culture (token-drift, bundle-budget, contract-diff in CI) — the
  module boundary is the one gate missing.
- **S6 — e2e is a single spec.** One Playwright spec for the whole app;
  the web vitest suite (the ui-ux plan's status line reports 844 tests) + Go suite carry the weight, but the live-flow
  layer is nearly absent (the ui-ux plan's "20 live probes" were manual).
- **S7 — minor drift:** `web/src/pages/` contains exactly one file,
  `DesignBridgeFixture.tsx` (a fixture, not a page); context-menu hooks
  proliferate (playlist/album/songs context-menu hooks + tests share one
  pattern); `browsing.go` at 1,421 lines is approaching adapter
  god-file territory.

## 3. What is already good (keep)

- **Contract seam with CI drift gate**: `server/api/openapi.yaml` →
  `web/src/contract/schema.ts`, regenerated by `contract:gen` and diff-verified
  in CI — the strongest structural asset in the repo; Notees has nothing
  equivalent.
- Gate culture: token-drift, bundle-budget (`build` runs
  `bundle-budget.mjs`), contract diff, Go vet implied by CI.
- Go test discipline (39% of files are tests; every large module tests).
- Small dependency surface: 14 Go requires, 29 web deps — the dependency
  hygiene issue is removal, not restraint.
- Clean docs/agent split (`docs/` user-facing, `agents/` agent-facing,
  `.audits/` for design audits), worktree + concurrent-session conventions,
  disciplined CHANGELOG/release train.

## 4. Proposal — organization and schema

### 4.1 Rings (codify, don't restructure)

```
server/internal/
├── platform/      ← today: db, config, httpserver, staticfs,
│                      contractcheck, buildinfo (rename move optional;
│                      the ring matters, not the folder)
├── modules/       domain modules — may import platform + siblings,
│    │             NEVER opensubsonic
│    └── library (persistence core: persist/fts/queue + the admin/policy
│                  surface folded in from `libraries` — one owner,
│                  `library/admin.go`)
└── modules/opensubsonic   adapter — may import inward only
                           (already true; make it a gate)

web/src/
├── contract/ (generated, drift-gated) · lib/ · stores/ · hooks/
├── features/ grouped by boundary gate into:
│    playback   now-playing, player, songs, tracks, albums, artists,
│              years, genres, composers, labels, home, statistics,
│              search, entities
│    curation   playlists, organize, edit-entity, ingest(profile side)
│    system     shell, settings, admin, auth, setup, profile
│    hub rule   shell is the shared chrome (any → shell free;
│              shell → contexts baseline-listed)
└── (pages/ retired — the one fixture moves to test fixtures)
```

Enforcement, Notees-slice-5 style (dependency-free node script + CI job,
self-tests included — copy `check-web-module-boundaries.mjs` and adapt;
for Go, a small script parsing import edges against the ring table, or
`go-arch-lint` if adding a tool dep is acceptable):

1. Go ring gate: domain modules must not import `opensubsonic`; platform
   must not import `modules`.
2. Web module-boundary gate: measured-baseline ratchet over the current
   cross-feature edges (same design as Notees: within-module free, into-
   shell free, other edges need a listed baseline pair).
3. Dead-dep sweep: drop `lucide-react` + `tailwindcss-animate`; decide
   mdi-sprite as the sole icon system; canonicalize `cn()` (one util
   owning clsx+tailwind-merge) or drop the wrappers.

### 4.2 Cleanup list

| # | Work | Risk | Value |
|---|------|------|-------|
| 1 | Dead-dep removal (lucide-react, tailwindcss-animate; audit the 1–2-file deps) | very low | medium |
| 2 | Delete or build-tag-quarantine `server/spikes/` | low | low–medium |
| 3 | Fold `libraries` into `library` (admin.go/policy.go/repository.go move; imports follow) | low | medium |
| 4 | Go ring gate (script + CI) | low | high |
| 5 | Web module-boundary gate (baseline ratchet from §1 coupling data) | low | high |
| 6 | Move `DesignBridgeFixture.tsx` out of `pages/`; retire `pages/` | very low | low |
| 7 | Split `opensubsonic/browsing.go` by resource family when it next grows | medium | medium |
| 8 | e2e: grow Playwright past 1 spec along the playback cluster (the measured churn hub) | medium | medium |

### 4.3 Explicitly deferred

- No repo split, no new packages/workspaces — the two-stack single-repo
  shape is right at this size.
- No NestJS-style module framework for the web; the gate + baseline is
  enough.
- `hooks/` context-menu family consolidation — worth a look only after
  the boundary gate shows whether the duplication crosses contexts.

## 5. Verification criteria (when implemented)

- Ring gate: introducing `import ".../opensubsonic/..."` in a domain
  module fails CI; the live tree scans clean at introduction.
- Web gate: `node scripts/gates/check-web-module-boundaries.mjs` clean;
  self-tests ≥3 (map sanity, new-edge flag, baseline-edge pass) mirroring
  the Notees gate.
- Dep removal: `grep -rE "from ['\"]lucide-react"` over `web/src` empty;
  build + 844 web tests + Go suite green.
- Fold: `go build ./... && go test ./...` green; `grep -r "modules/libraries"
  server` empty.
- Each shipped slice: CHANGELOG entry under `[Unreleased]` per the
  existing convention; no release tag until the owner cuts one.

## 6. Differences from the Notees baseline (for the record)

- Notees deletes shipped plans; sonarly keeps `docs/plan-*.md` with a
  status line (see `plan-ui-ux-audit.md`). This document follows the
  sonarly convention.
- Sonarly's plan home is `docs/` (dot-folders stay clean); Notees uses
  `.plans/`.
- No worktree was used for this audit — it is a read-only scan plus this
  document; implementation slices should follow the worktree law.
