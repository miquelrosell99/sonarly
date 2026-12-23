# Parked decisions

Open leftovers from completed plans whose shipped slices are recorded in root `CHANGELOG.md` and durable docs. Parked items here are candidates, not active work.

## Monorepo structure audit leftovers (shipped 2026-12-22; plan retired from `docs/`)

Source plan `docs/plan-monorepo-structure-audit.md` (in git history at the v3.1.31 tag) landed items #1–#6: dead-dep cleanup, `server/spikes/` removal, `libraries` folded into `library`, Go ring gate, web module-boundary gate, and `pages/` retirement (`DesignBridgeFixture` moved to `web/src/test/fixtures/`). Remaining items:

- **Split `server/internal/modules/opensubsonic/browsing.go` when it next grows.** Condition from the audit: `browsing.go` (1,421 lines at audit time) is an adapter dispatch table approaching god-file size — split by resource family on its next substantive change rather than speculatively (medium risk / medium value).
- **Grow Playwright e2e beyond the bridge fixture along the playback cluster.** Needs a reproducible seeded-stack e2e harness (server + seeded audio library + auth session) so live-flow playback specs can be run and verified rather than committed unrun. Measured churn hub was `now-playing` and `playlists` (finding S6 / item #8).
- **Deferred audit follow-ups (§4.3):** context-menu hook family consolidation (`playlist`/`album`/`songs` hooks sharing one pattern) — revisit only after the web module-boundary baseline ratchet shows whether the duplication crosses contexts. Audit also noted `ingest → library` as the heaviest inward Go coupling (16 import sites); no explicit ingest↔persistence contract interface was carved out.
