# Parked decisions

Open leftovers from completed plans whose shipped slices are recorded in root `CHANGELOG.md` and durable docs. Parked items here are candidates, not active work.

## Monorepo structure audit leftovers (shipped 2026-12-22; plan retired from `docs/`)

Source plan `docs/plan-monorepo-structure-audit.md` (in git history at the v3.1.31 tag) landed items #1–#6: dead-dep cleanup, `server/spikes/` removal, `libraries` folded into `library`, Go ring gate, web module-boundary gate, and `pages/` retirement (`DesignBridgeFixture` moved to `web/src/test/fixtures/`). Remaining items:

- **Split `server/internal/modules/opensubsonic/browsing.go` when it next grows.** Condition from the audit: `browsing.go` (1,421 lines at audit time) is an adapter dispatch table approaching god-file size — split by resource family on its next substantive change rather than speculatively (medium risk / medium value).
- **Grow Playwright e2e beyond the bridge fixture along the playback cluster.** Needs a reproducible seeded-stack e2e harness (server + seeded audio library + auth session) so live-flow playback specs can be run and verified rather than committed unrun. Measured churn hub was `now-playing` and `playlists` (finding S6 / item #8).
- **Deferred audit follow-ups (§4.3):** context-menu hook family consolidation (`playlist`/`album`/`songs` hooks sharing one pattern) — revisit only after the web module-boundary baseline ratchet shows whether the duplication crosses contexts. Audit also noted `ingest → library` as the heaviest inward Go coupling (16 import sites); no explicit ingest↔persistence contract interface was carved out.

## Feature roadmap reassessment leftovers (Slices 1–5 shipped 2026-12-23 in v3.1.36–v3.1.43)

Roadmap slices shipped: Slice 1 correctness/privacy (`v3.1.36`), Slice 3 account self-service (`v3.1.37`), Slice 4 OpenSubsonic fidelity (`v3.1.38`), Slice 2 cross-device queue/resume (`v3.1.39`), Slice 5.2 cover thumbnails/ETag/cache (`v3.1.40`), Slice 5.1 ReplayGain + 5.3 transcode `format`/`timeOffset`/`transcodeOffset` (`v3.1.41`), admin personal libraries + picker scoping (`v3.1.42`), Slice 5.4 dual-deck gapless (`v3.1.43`). The five later-backlog items below were deliberately not implemented and remain candidates:

- **Metadata activation — M.**
  - User outcome: scanned mood/sort tags become editable and filterable, participate in smart playlists and Auto DJ, and survive rescans without silent file-tag mutation.
  - Evidence/mechanism: scanner drops mood/sort tags at `server/internal/modules/library/persist.go` (PersistSong row build); Auto DJ already reads mood at `server/internal/modules/autodj/service.go` (~221-233); tag-edit whitelist at `server/internal/modules/tags/tags.go` (~81-94); smart-playlist field whitelist at `server/internal/modules/playlists/compiler.go` (~60-74). Widen safe tag-editing and smart fields, add limited grouped rule rows, persist mood/sort via the one `PersistSong` path.
  - Acceptance: scanned mood becomes editable/filterable and influences Auto DJ; explicit edits survive rescan (merge-preserve rule like `average_rating`/`replay_gain`).
- **Shared similarity with local taste signals — M.**
  - User outcome: `getSimilarSongs2` and Auto DJ produce explainable, non-random similar tracks informed by local taste.
  - Evidence/mechanism: current random same-artist/album query in `server/internal/modules/opensubsonic/browsing.go` (`getSimilarSongs2`, ~1192-1223 on audit rev); unify with Auto DJ scoring, then add playlist co-occurrence and listening-history affinity. Must keep caller `user_libraries` scope on seed and candidates.
  - Acceptance: scoped, diverse, test-seeded results with human-readable reasons.
- **MusicBrainz-aware album identity — M.**
  - User outcome: releases with MusicBrainz release/release-group IDs cluster into one album instead of splitting on name+artist drift.
  - Evidence/mechanism: album lookup in `server/internal/modules/library/persist.go` (~769-823 on audit rev); MBID fields written at ~850-858. Prefer `musicbrainz_release_id` then release-group before name+artist; merges must be previewed explicit actions (never silent destructive merges during read-only scans).
  - Acceptance: previewed merges preserve stars, ratings, playlist membership, and deterministic song ownership.
- **Owner-scoped maintenance and review-first enrichment — M–L.**
  - User outcome: private-library owners edit tags/lyrics/covers and scan their own libraries without admin intervention; opt-in external metadata/lyrics enrichment proposes changes for review.
  - Evidence/mechanism: today tag/cover edits and scans are admin-gated; worker registration at `server/internal/modules/library/worker.go` (~61-71). Permit owned-library editors for their own libraries only (shared libraries remain admin-only), add typed job payloads in `library/queue.go` pushed via `Queue.Push` for opt-in LRCLIB/MusicBrainz proposal jobs.
  - Acceptance: shared libraries remain admin-only; scans and proposals stay read-only on files; enrichment never overwrites non-empty fields by default; provider rate limits and ambiguous matches surface visibly to the user.
- **Track/album shares with expiration — M.**
  - User outcome: owners can share an individual track or album via a link with an expiry date, with optional download grant.
  - Evidence/mechanism: existing playlist share policy/link/download controls at `server/internal/modules/playlists/routes.go` (~284-313) and `server/internal/db/migrations/0006_share_download.sql`; generalize token policy and add `expires_at` checks on every stream/download/enumeration path.
  - Acceptance: anonymous grants expire, downloads remain opt-in, and revoked or expired tokens cannot stream, download, or enumerate content.

### Deliberate non-goals reaffirmed by that roadmap
- Podcast RSS/episode/offline subsystem.
- Default AcoustID/chromaprint auto-tagging or silent file-tag mutation.
- General-purpose nested boolean smart-playlist expression editor (grouped rows only).
- External broker, external database, or always-on enrichment infrastructure.

## React Aria migration — total JS budget assumption (owner decision required)

- **What passed:** React Aria kit-only migration, `stack.mjs audit` (online + `--offline`) clean with exact latest pins and TypeScript `7.1.2`, all `pnpm test` tests green, boundary/token/brand/docs/Go gates green (Go `TestMusicBrainzRateLimitSpacing` needed one rerun after a 49.87 ms timer wakeup), bridge Playwright 2/2 green. Entry chunk and lazy chunk budgets pass with wide headroom (entry ~245.8 KiB / 380 KiB; largest non-vendor chunk ~100 KiB / 350 KiB), and the entry chunk has zero static imports of collection DnD (`DataTable-*` / `SortableCollection-*`) chunks.
- **Concrete budget failure:** `web/scripts/bundle-budget.mjs` `total` limit is **990 KiB raw** across all `dist/assets/*.js`; actual total after removing `@dnd-kit` and Radix, deleting all 34 feature barrels, lazy-loading `UploadModal` and `AddToPlaylistModal`, and running official `@react-aria/optimize-locales-plugin` with `locales: ['en-US']` (saved 143 KiB of non-English locale strings) is **~1288 KiB raw** (~298 KiB over). `LIMITS` (380/350/990) were left unchanged and the script's `total` metric was not redefined or falsified, so `web` `build` (whose final step runs `bundle-budget.mjs`) currently rejects on `(total JS)` only.
- **Why it cannot reach 990 without dropping required code (measured via production source maps + VLQ byte attribution, zero duplicated modules):** current app code is ~541 KiB minified (baseline clean `origin/main` app code was ~550 KiB — unchanged feature surface); React DOM `19.3.1` is ~201 KiB (baseline had React `18.3.1` at ~127 KiB — latest-stable audit mandates React `19.3.1`); latest TanStack Query + Virtual is ~79 KiB; React Aria (`react-aria` + `react-aria-components` + `react-stately` + `@internationalized`) post-locale is ~361 KiB for the plan-mandated `Table`+resize, `GridList`, `ListBox`, `Menu`, `Select`, `ComboBox`, `Dialog`/`Modal`/`Popover`/`FocusScope`, `Tabs`, controls, and DnD (~132 KiB of non-English locale strings already removed). App + React 19.3.1 + TanStack alone is ~821 KiB before RAC, leaving <169 KiB for RAC + Lucide + tailwind-merge + zustand/wouter, which is physically impossible for the required RAC collection/DnD primitives.
- **Owner decision options (do not apply without explicit owner ruling):**
  1. **Recommended:** keep all React Aria primitives and entry/lazy budgets (380/350 KiB) unchanged, and raise only `LIMITS.total` to the measured post-build value plus small headroom (e.g. `1290 KiB` once final tree total is measured).
  2. Keep `total` at 990 KiB only if the owner authorizes reducing the React Aria primitive scope (e.g. non-RAC table/collection rendering, which would violate the migration plan's React Aria `DataTable`/`GridList`/DnD contracts).
