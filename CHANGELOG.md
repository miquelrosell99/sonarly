# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
All notable changes to this project are documented in this file. Add new entries under `## [Unreleased]` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security` subsections; move them into a versioned section when cutting a release.

## [Unreleased]

### Changed

- **docs(changelog): switch to Keep a Changelog in root `CHANGELOG.md`.** Retired the per-change fragment archive (`docs/changelog/entries/`, generated month pages, and `pnpm changelog:build`); all 91 existing fragments across 15 date sections were folded verbatim into root `CHANGELOG.md` (preserved below an archive divider), and `scripts/changelog.mjs` is now a Keep a Changelog format gate run by `pnpm docs:check` and CI. New entries are hand-written under `## [Unreleased]` (`Added`/`Changed`/`Deprecated`/`Removed`/`Fixed`/`Security`) and promoted to `## [X.Y.Z] - YYYY-MM-DD` in a `chore(release)` commit when tagging `v*`.
  - Verification: `node scripts/changelog.mjs` and `node --test scripts/changelog.test.mjs` pass (5/5); `node scripts/check_docs_links.mjs` passes; every folded fragment verified byte-verbatim before writing `CHANGELOG.md`.

---

*Entries below are the date-ordered archive folded verbatim from the retired `docs/changelog/` monthly pages; historical headings and layout are preserved as recorded.*

## 2026-12-23

- **docs: audit and refresh repository and product docs against docs-generator, recapture current screenshots, and fix compose/.env pass-through.** Verified the quickstart live in an isolated temp checkout (plain `docker compose up -d` pulls `:latest`; `/healthz` returns `{"status":"ok"}`, `/ready` returns `{"status":"ready"}`). Rebuilt root `README.md` on the skill front-door skeleton (CI + license badges, dark/light `<picture>` hero, TOC, quickstart health probes, How-it-works Mermaid, clients table, docs map); aligned the `AGENTS.md` docs block, `CONTRIBUTING.md`, and `SECURITY.md` (deployment hygiene + best-effort response expectations); recaptured all 22 dark/light UI screenshots from a throwaway `:nightly` container and changed `scripts/screenshots/run.sh` default image from pinned `2.1.1` to `:nightly`. Fixed `docker/compose.yaml.example` so `SONARLY_*` tuning, `SONARLY_SIGNUP_ENABLED`, `SESSION_COOKIE_SECURE`, and review/transcode settings set in `.env` actually reach the container (previously hardcoded literals overrode `.env`), cleaned duplicated/stale header and `:nightly` comments, pointed `USER_LIBRARIES_PATH` in `.env.example` at `./config/sonarly/user-libraries` instead of a literal `/path/...`, and gitignored `docs/.plans/`. Route B fixes: retired `usage.md`/`ux.md`/`faq.md`/`installation.md` link labels replaced with target-page labels, `api.md` malformed table row moved out of the table with exact public/share-token route list and 99-path count, `SONARLY_DB_PATH` independence from `SONARLY_DATA_DIR` and compose host-path overload documented, dev docs pass `SONARLY_ADDR=:3000` (bare default is `:8080` while Vite proxies to `:3000`) and document `SONARLY_DEV_API`, `docker run` uses absolute `"$PWD/..."` bind paths, `tag-genres` docs use `--user sonarly` and container-internal map paths, `db-schema.md`/`architecture.md` column and module tables corrected against live SQLite schema and module tree, library selector placement corrected to top bar on desktop / drawer on mobile (Composers/Labels optional via sidebar settings), TOCs and render-verified Mermaid flow diagrams added to runbooks and adding-music.
  - Verification: `pnpm changelog:build` + `node scripts/changelog.mjs` + `node scripts/check_docs_links.mjs` green; `node --test` script and gate self-tests green; `docker compose config` verified `.env` overrides reach container env; isolated compose quickstart pulled `:latest` and served `/healthz` and `/ready` 200; all 3 Mermaid blocks rendered to SVG via mermaid@11 in headless Chromium; `scripts/screenshots/run.sh` exited 0 with 22 fresh captures (spot-checked visually); Go `go build ./... && go vet ./... && go test ./... -count=1` green; web `pnpm -r build` and `pnpm test` green; `token-drift` and OpenAPI contract-schema diff clean.
- **docs(design-system): make the RosellRamos design-system skill mandatory for all web UI work.** Add a governing-layer ruling to `docs/developers/design-language.md` (design-system LAW over Signal Archive IDENTITY, mandatory `design-system` invocation alongside `sonarly-development`, `ui-ux-audit` pairing, component sourcing, grid/breakpoint and registered card-recipe rules, `.agents/design-overrides.md` register discipline, and `token-drift` + 1440/768/390 capture verification) and reference it from `AGENTS.md`, `sonarly-development` (law 7a and its coding-conventions reference), `agents/design-language.md`, `agents/development-conventions.md`, and `agents/ui-components.md`.
  - Verification: `pnpm --filter @sonarly/web token-drift` passes; `pnpm changelog:build` and `pnpm docs:check` pass; relative links across `AGENTS.md`, `agents/`, and `.agents/skills/` verified.
- **fix(web): top bar brand text no longer overlaps the library selector.** The header grid now sizes its left and right columns to their content and gives the search bar the remaining flexible space (capped at `max-w-lg`), and the library selector uses a narrower width below `lg`.
  - Verification: `pnpm -r build` and `pnpm test` pass.

## 2026-12-22

- **fix(web): upload dialog defaults to the active uploadable library, then the personal library.** When opened, the upload modal targets the currently selected library if the user can upload to it (`canUpload`); otherwise non-admin owners fall back strictly to their personal library (`isUserLibrary`) rather than any default or first-listed library, and non-admins only treat explicit `canUpload: true` as uploadable so stale cached picker responses from older server versions cannot select shared libraries.
  - Verification: `UploadModal.test.tsx` covers active-uploadable selection over the default library, fallback to personal when the active library is non-uploadable, and stale `canUpload: undefined` picker data; `pnpm -r build` bundle budget and full web Vitest suite pass.

### v3.1.32 — Added
- **Personal library self-uploads and per-user GB storage quotas.** Users with a personal library (`owner_user_id`) can open **User menu → Upload** and add music files (MP3, FLAC, OGG, M4A) into their own library via the chunked upload → ingest pipeline; the upload dialog only offers uploadable libraries (`canUpload` in `/api/libraries`), never calls admin-only `/settings/media` for non-admins, and filters non-music or hidden-folder files client-side and server-side. Non-admin upload sessions are bound to their creator (`upload_sessions.user_id`) and re-checked against library ownership on every route (404 on mismatch). Admins can set a per-user **Personal library quota (GB)** in Admin → Users (Add and Edit dialogs, plus a table column): `0` or blank disables it (default), with a muted song-count estimate next to the input assuming standard 320 kbps MP3 at ~4 min/track (9.6 MB/track, 1 GB = 10⁹ bytes). Non-admin uploads enforce the quota atomically on chunk and reassembly writes (library folder bytes + active session chunk bytes), returning 413 `storage quota exceeded`.

- **docs(changelog): align repository and product docs with the docs-generator schema.** Adopt per-change fragment changelogs under `docs/changelog/entries/` (all historical changelog items migrated with byte-preservation verification; root `CHANGELOG.md` is now a pointer page) with repo-local `scripts/changelog.mjs` and `scripts/check_docs_links.mjs` gates wired into `pnpm changelog:build`, `pnpm docs:check`, and CI. Split `docs/usage.md` and `docs/ux.md` into 11 feature pages under `docs/features/`, fold installation into `docs/getting-started.md`, merge FAQ into `docs/troubleshooting.md`, move runbooks to `docs/developers/`, add `docs/cli.md` (`tag-genres`) and `docs/feature-status.md` (Today/Designed), retire shipped plans from `docs/` (leftovers parked in `.agents/parked-decisions.md`), and update README, CONTRIBUTING, SECURITY, and AGENTS.md. Re-pointed the retired `docs/smart-playlists.md` description reference in `server/api/openapi.yaml` to `docs/features/smart-playlists.md` and regenerated both OpenAPI TypeScript consumers (`web/src/contract/schema.ts` and the previously stale `server/api/client/index.ts`, whose `tsc` proof passes).
  - Verification: `node scripts/changelog.mjs` and `node scripts/check_docs_links.mjs` pass (including `agents/` and project skill files); gate self-tests pass; README Mermaid diagram verified to parse in headless Chromium.

### v3.1.31 — Added
- **Module boundary gates (Go rings + web feature contexts).** `scripts/gates/check-go-rings.mjs` enforces that platform packages under `server/internal/` never import `modules/` and domain modules never import `modules/opensubsonic`; `scripts/gates/check-web-module-boundaries.mjs` groups `web/src/features/*` into `playback`, `curation`, and `system` contexts with a measured `ALLOWED_CROSS` baseline ratchet (into-`shell` imports free). Both ship with `node --test` self-tests and run in CI via `pnpm test:gates`.

### v3.1.31 — Changed
- **`libraries` module folded into `library`.** Library admin CRUD (`AdminHandler`, renamed from `libraries.Handler` to avoid clashing with the scan-queue `Handler`), repository, per-user auto-provisioning (`UserLibraryManager`), and the `user_libraries` scope policy (`Scope`, `GetScope`, `Is*InScope`) now live in `server/internal/modules/library/` alongside the scanner/job-queue runtime — one owner for the library bounded context. The standalone `modules/libraries` package is retired.

### v3.1.31 — Removed
- **Dead web dependencies and orphaned spike modules.** Dropped `lucide-react` (zero importers) and `cmdk` (only imported by the unreferenced shadcn `command.tsx` catalog wrapper, removed with it). Deleted `server/spikes/` (nested, orphaned Go modules with committed media binaries and Python bytecode; still in git history). Retired `web/src/pages/` by moving `DesignBridgeFixture.tsx` to `web/src/test/fixtures/`.

### v3.1.30 — Added
- **Auto-provisioned per-user private libraries with auto-heal.** Setting `SONARLY_USER_LIBRARIES_PATH` (container path, default `/media/users` in the compose example, with host mount `USER_LIBRARIES_PATH`) creates a dedicated `<root>/<user-uuid>` folder, library row, and owner-only `user_libraries` grant for every non-admin user — on startup, on admin user creation and public signup, and on a 10-minute auto-heal pass. Folder/row/grant healing never creates a missing top-level root (protecting against unmounted bind mounts masking as empty overlay directories), rejects overlapping library roots, locks user libraries out of `is_default` and path edits, and preserves custom names and extra grants. User libraries show a lock indicator in the library selector and Admin → Libraries. Deleting an account revokes access and detaches `owner_user_id` while keeping files on disk. The library selector also clears a persisted selection that is not in the caller's libraries (e.g. after switching accounts on a shared browser).

### v3.1.30 — Changed
- **Host music path variable renamed `MUSIC_LIBRARY_PATH` (compose `.env`).** `LIBRARY_MUSIC` remains supported as a fallback alias in `docker/compose.yaml.example`.

### v3.1.30 — Fixed
- **Cross-library move detection and watcher scans stay library-scoped.** Checksum and inactive-metadata move/replace matching now only match rows in the same `library_id` (and checksum moves require the source path to be missing on disk), so copying an identical file into a private library cannot steal or rewrite another library's song row. The filesystem watcher now enqueues `resync` jobs scoped to the library that actually drifted instead of a global all-libraries scan.

## 2026-12-11

### v3.1.29 — Added
- **Configurable song-list columns.** The column-settings gear now opens a modal with Favorite, Rating, and a comprehensive set of opt-in song metadata columns: track/disc numbers, combined titles, genres and credits, dates, audio properties, and more. Stage show/hide and reorder changes in a draft, then Save to apply them or Cancel/close to discard. Artwork is embedded in Title (except album-detail tracks), existing layouts stay visible by default, and saved layouts persist across visits.

### v3.1.29 — Fixed
- **Long track titles no longer push other columns off-screen or overlap adjacent metadata.** Library lists and song tables use fixed column layout with a 50% desktop / 40% compact title column, inter-column padding, and true header/cell ellipsis, while full titles remain available through title attributes. Track rows keep their compact 57px density and cover thumbnails. Tables have a 640px minimum width with horizontal scrolling on narrower screens instead of squeezing columns together; below 1024px, favorite/rating cells also collapse into the track detail/context paths.

### v3.1.27 — Added
- **Track-list cover thumbnails:** song tables, Tracks, search results, artist pages, the playback queue, and genre/year/composer/label lists now show decorative album art inside the title cell after the track number. Album detail opts out to avoid repeating the header artwork.

### v3.1.27 — Fixed
- **Full UI/UX audit remediation:** dialog autofocus now lands on the intended form field and restores the invoker; context menus restore focus from non-focusable card wrappers; the mobile account menu and artist cards have meaningful accessible names and valid interactive structure; compact raw controls meet the 48px touch floor; Home, the player, and Now Playing reflow at enlarged text sizes; Settings → About no longer clips at tablet width; Tracks, Admin, Organize, Settings, and Statistics use logical heading levels; plain-link focus is consistently visible; hub routes have distinct document titles; and the top-bar brand remains stable while its controls wrap safely at enlarged text sizes.

### v3.1.27 — Changed
- **CI/CD: `:nightly` now publishes on every shippable push to `main`** (`publish-docker.yml`, the fleet per-push pattern): a thin gate (`pnpm -r build` + token-drift check) runs before buildx moves `:nightly`, with `cancel-in-progress` coalescing rapid merges and a `workflow_dispatch` (main-only guard) for on-demand rebuilds. The `nightly-docker.yml` cron now owns only the immutable `nightly-YYYYMMDD` dated snapshots (no longer claims the moving `:nightly` name or `sha-*` tags), so a redeploy after a merge always pulls the merged code.
- **Fleet skills consolidated:** `rosellramos-coding-standards` merged into `app-development` (coding constitution + required per-push `:nightly` rule for deployed self-hosted apps) and `rosellramos-design-system` renamed to `design-system`; project skills, docs, and live code comments updated.

### v3.1.26 — Fixed
- **Dark and OLED themes: cream ground under near-white text (login visibility).** The tinted shadcn surface aliases for light mode sat in a second `:root` block *after* `[data-theme='dark']` inside `@layer base`; with equal specificity, source order made the light cream `--background`/`--card` override the dark ladder while dark-mode text stayed near-white (~1.1:1 contrast). Light tinted aliases now live in the first `:root` block so dark overrides them, `[data-oled='true']` emits its untinted static surface aliases, and `theme-contrast.test.ts` resolves the full cross-block cascade across all modes and accents against WCAG AA.

- Ops(deployment): the live deployment moves from the repo checkout to the
  fleet stacks folder (`/etc/periphery/stacks/sonarly/`) — fleet-wide shape
  (owner 2026-11-16): every live stack lives in its periphery stacks folder,
  checkouts stay off the prod host, development happens on the desktop
  (`baymax`). Komodo run directory follows; `auto_update` stays on.

- Ops(deployment): the live stack moves from `:latest` (stable semver) to the
  `:nightly` channel — the scheduled CI build of main's head. The nightly
  workflow now also tags the short commit SHA, so every nightly is immutable
  and roll-back-able, and the fleet host's Komodo stack runs with
  `auto_update` on (dev moved off the fleet host; this host is prod-only for
  sonarly, same shape as notees). Rollback = pin a `nightly-YYYYMMDD`,
  short-SHA, or older semver tag in the live compose and redeploy.

- Docs(agents): gate economics + host memory discipline in
  `agents/development-conventions.md`. Two-tier gate: scoped runs (`go test`
  on the touched packages / vitest on the touched files) are the per-task
  loop; the full suite is blocking at pre-landing, after a rebase onto a moved
  main, and for shared-surface changes (the OpenAPI contract, generated web
  types, migrations). Same pass records the host discipline: one suite at a
  time (never parallel full gates — two OOM the dev host), worker caps under
  pressure, and the load-symptom rule. Docs-only; no code surface.

### v3.1.26 — Fixed

- **Smart-playlist compiler test suite green again**: `TestCompilerUserFields`'s `lastplayed inTheLast` arm hardcoded a 300-day window against fixture timestamps seeded at fixed dates, while the compiler compares against the wall clock (`datetime('now')`) — the arm silently expired on 2026-10-28 and failed deterministically after. The windows are now sized from the fixture dates at test runtime (plus a new arm pinning the include/exclude boundary). Test-only fix; compiler behavior unchanged.

### v3.1.26 — Changed

- **Manual-dispatch workflows gained `git-ref` inputs with fail-loud guards** (Logseq playbook): `release-docker.yml` and `nightly-docker.yml` dispatches now take a `git-ref` input (default `main`) that the checkout honors. A release dispatch whose git-ref names a tag (`v*` / `refs/tags/v*`) fails loudly — a pushed tag is what triggers a real release and a dispatch cannot publish (ref_type is `branch`), so a tag-named dispatch almost certainly means the operator forgot to push the tag; a nightly dispatch naming any ref other than the default branch fails loudly the same way (a nightly must be main's head). Scheduled events are unchanged; the release publish gate (`ref_type == 'tag'`) is untouched.

- **CI restructured to the fleet RosellRamos GitHub Actions pattern** (same alignment as the notees repos): CI now triggers on pull requests, a nightly cron (`23 3 * * *`) covering main's head, and manual dispatch — per-push CI on main is gone. The release workflow gains a dispatch re-run and a tag gate (`:latest` now applies to stable semver tags only; prereleases no longer clobber it), and a new scheduled `nightly-docker.yml` publishes the `:nightly` image channel (+ dated tag) from main. Runners pinned to `ubuntu-22.04`, every action SHA-pinned, `concurrency` blocks added, minimal `permissions:` throughout — no runtime behavior changes.

## 2026-12-09

### v3.1.25 — Changed
- **Theme: one seed, whole scheme (fleet ruling 2026-12-09) — the accent now tints every surface in BOTH modes.** Until now the curated accents (Echo Copper, green, purple, blue) painted primary chrome while the surface ladder stayed pinned warm-sand constants — the "accent over unrelated neutrals" clash the ruling retires. The shadcn alias layer's surface keys (`--background`, `--foreground`, `--card`, `--popover`, `--muted`, `--border`, `--input`, the `-foreground` family) are now **seed-tinted full colors**: dark over the Archive Ink bases at the fleet's fixed percentages (6–13%), light over the Signal Archive paper bases (5–10%), `color-mix(in oklab, hsl(var(--md-sys-color-primary)) N%, <base>)` per theme block in `index.css`. OLED keeps the fleet's ONLY pure-black surface (untinted statics override the aliases). The Monochrome accent needs no special case — its seed IS the ink, so its drops are neutral by construction. Tailwind consumes the tinted keys via `rgb(from var(--*) r g b / <alpha-value>)` (relative color), so existing alpha modifiers (`bg-surface/80`, `text-on-surface-variant/70`, …) keep working untouched. The md-sys ladder triplets stay as the registered Signal Archive bases.
- **Design-token drift gate: registered exception for the tinted-alias seam.** The fleet recipe bases are the one place a color literal is law, not drift — `TINTED_ALIAS_RE` scopes the `css/color-literal` rule to the alias definitions (`color-mix(in oklab, …)` tints and the OLED statics); every other file keeps the zero-baseline ban.

### v3.1.25 — Fixed
- **Latent-invalid `color-mix` expressions now parse.** The container/soft-wash tokens mixed the raw HSL *triplets* (`color-mix(in srgb, var(--md-sys-color-primary) 22%, …)` — `26 69% 36% 22%` is not a valid color-mix grammar and computed to the invalid-at-computed-value fallback); the seed and error operands are `hsl()`-wrapped now, so `--md-sys-color-primary-container`, `-on-primary-container`, `-error-container`, and the four `-*-soft` washes resolve to their intended colors.

### v3.1.25 — Verified
- `pnpm install && pnpm -r build` (bundle budget clean) + `pnpm test` (108 files, 821 tests green — including the token-drift gate at its widened seam and the theme-contrast suite over the tinted ladders). The Go gate cannot run on this host (no Go toolchain installed); the release workflow's image build compiles the untouched server as the authoritative check.

## 2026-10-28

### v3.1.24 — Changed

- **Buttons are at least as wide as they are tall** (fleet ruling, shipped in notees 2026-10-28): every catalog `Button` size now carries a `min-w-*` floor riding the same spacing utility as its `h-*` height — compact labels can no longer render a visible box taller than it is wide (`size="icon"` was already fixed-width square). The invisible 48px `::after` hit-area overlay is untouched; no px literals, no API change.

- **Icon-only buttons are circles**: every icon-only button — top bar, sidebar (the playlists-section trio included), catalog `size="icon"`, player-transport ghosts, queue and row actions, card hover actions and star ratings, modal chrome buttons, the search-box filter toggle, settings-rail and view-mode toggles, rule-block actions — rides `rounded-full` per the skill's `corner-full` register. A same-day square detour (`rounded-item`) was reverted within the hour; the skill's law now states the register explicitly. Registered in `.agents/design-overrides.md`.

- **UI aligned with the RosellRamos design system's rulings** (rulings v2.0.4–v2.0.9): buttons are now a borderless weight ladder — no visible borders on any variant, danger is a soft register (translucent error wash + error text, solid fill on hover), and every button carries an invisible 48px hit-area floor; selected segments (statistics range picker, share-dialog tabs, appearance theme tiles, playlist-type/match/mode toggles, lyrics mode pills, ingest-report filter chips) use the `primary-container` register instead of solid accent fills; centered dialogs ride a new 16px `rounded-dialog` token (28px is bottom-sheets only); tab strips mark the active tab with a short centered accent bar instead of a full-width underline; text fields default to the underline register (box reserved for search/toolbar and inline-edit inputs); all persistent chrome — sidebar, top bar, player bar — sits on the ground color as one continuous frame (the 2026-10-18 surface-step deviation retires). Registered in `.agents/design-overrides.md`; user-visible surfaces only, no API or data changes.

### v3.1.24 — Fixed

- **Popup surfaces no longer carry borders**: menus, popovers, select contents, context menus, autocomplete/search dropdowns, and centered dialogs now float on their surface color and elevation shadow alone — the visible hairline border on dark grounds read harsh. Radius, scrim, and shadow registers unchanged.

- **Top bar chrome fixes** (owner feedback 2026-10-26): the divider after the Sonarly wordmark is gone, the bar rides the fleet 64px register (the old 44px fixed height left the controls with no breathing room), and a bottom hairline now separates it from the content — the sidebar and player bar already carry their hairlines, so the frame closes on all four sides.

### v3.1.24 — Fixed

- **MP4 probe falls back to the mvhd duration when the track mdhd carries none**: some muxers (ffmpeg in certain Dolby Atmos muxes) write the track `mdhd` duration as 0 while the movie header `mvhd` has the real value — the probe now parses `mvhd` (v0 and v1) and uses it when the mdhd-derived duration is 0; a valid mdhd still wins. (The live library's one true Atmos file turned out to have *both* at 0 — its duration exists only at E-AC-3 frame level, which a container probe deliberately never decodes; frame-level DD+ duration would be a separate, explicit feature.)
- **Tag spellings that resolve to one artist/genre/composer row no longer fail the import**: the junction insert is keyed on (song_id, artist_id), so a file whose ARTIST parts collapse to a single row after the NOCASE ensure — a featured-artist string like "…feat. Niño De Elche, …; Niño de Elche; …" differing only by case — hit UNIQUE constraint failed and the whole file stayed out of the catalog (one live Macaco track, surfaced by the deep scan). IDs are now deduplicated at collection time, preserving first-occurrence order, for song artists, album artists, composers, and genres.
- **Files with an empty GENRE tag field import again**: a file whose tags carry `GENRE ['']` (an empty string, common in the wild — distinct from a missing genre) failed every scan with "genre name cannot be empty" and sat permanently outside the catalog (930 rows in the live library, all inactive; surfaced by the first deep scan). Empty/whitespace genre entries are now skipped — an empty tag field is the absence of a genre, not a genre — in both `PersistSong` and the scanner's transaction path (regression test pins the import and the zero junction rows).

### v3.1.24 — Added

- **Songs now carry their stream codec and a Dolby Atmos flag, probed in pure Go.** The hand-rolled properties reader (the zero-dependency probe that replaced music-metadata) learned the MP4 sample entries the live library actually ships: `fLaC` (FLAC-in-MP4, per the Xiph MP4 mapping — 312 files in the owner's library were failing the probe entirely and sat in `songs` with NULL duration/bitrate), `ec-3`/`ac-3` (Dolby), and `Opus`, alongside the previously accepted `mp4a`/`alac`/`enca`/PCM entries — every one shares the same v0 AudioSampleEntry layout, so accepting them is a 4CC change, not a new parser. From the entry the probe derives a display codec (`mp4a` resolves through the esds objectTypeIndication: 0x40 → AAC, 0x6B/0x69 → MP3) and, for `ec-3`, reads the `dec3` configuration atom to flag true Dolby Atmos (JOC: `num_dep_sub > 0` — ordinary surround and FLAC-in-MP4 "Atmos" releases stay false). `songs` gains `codec TEXT` and `atmos INTEGER NOT NULL DEFAULT 0` (migration 0007), written through the one `PersistSong` path and exposed on the native Song API (`codec` nullable, `atmos` boolean); the OpenSubsonic adapter is untouched. `POST /api/scans` accepts an optional `{"deep": true}` body: a deep scan bypasses the mtime fast path and re-reads every file, so rows imported before the probe could read them backfill without waiting for an mtime change (deep and plain scans are distinct queue-coalescing targets). Organize patterns gain two probe-derived tokens: `{codec}` (the stream codec) and `{atmos}` (exactly ` (Dolby Atmos)` on Atmos streams, else empty) — so a pattern can keep the 312 FLAC-in-MP4 files apart from the one true Atmos rip.

- **`sonarly tag-genres` CLI subcommand**: bulk-backfill genres for genreless catalog songs from an operator-curated mapping (`{"artists": {"Name": "Genre"}, "albums": {…}}`), case-insensitive, cascade song artist → album artist → album name. Dry-run by default (`-apply` writes). Each write goes through the audio.TagWriter (mutagen, atomic) and then `library.PersistSong` re-reads the file — the same write→persist contract as the tag-edit API, minus re-organize, so backfilling a genre never moves files; song rows, genre junctions, FTS, and the cached album genre (via the ensureAlbum backfill) all stay consistent. Unresolved songs are listed per artist so the mapping can be extended. Built to backfill the ~660 genreless tracks the scan can't infer (untagged rips), where in-library artist inference has no signal by construction.

### v3.1.24 — Changed

- **Git history rewritten — every live compose file scrubbed** (owner directive 2026-10-22, same cleanup as notees): `compose.dev.yaml` and `docker/docker-compose.yml` were removed from all commits, branches, and tags with `git filter-repo`; the tracked examples (`docker/compose.yaml.example`, `docker/compose.dev.yaml.example`) carry forward. **All commit SHAs changed** (release tags re-pointed) — clones and SHA citations must re-fetch. Verified: no real secret ever left the repo (the only `SESSION_SECRET=` literals in history are the `.env.example` placeholders; `.env` was never tracked); merged-and-stale `feat/go-rewrite` pruned. No branch protection to recreate (sonarly's `main` is unprotected — unlike notees, no ruleset needed).

- **The live deployment collapsed into the checkout** (the 2026-10-19 source/stack split retires): the live `compose.yaml` + `.env` are gitignored host-local artifacts at the repo root, operated from there (or Komodo Redeploy — the Komodo stack's run directory is now the repo root, periphery reaches it through a same-path `/root/projects` volume). The DB bind is parameterized — `${SONARLY_DATA_DIR:-./config/sonarly/data}` — so the live database stays at the fleet stacks location (`/etc/periphery/stacks/sonarly/config`, absolute `SONARLY_DATA_DIR`/`SONARLY_INGEST_PATH` in `.env`) outside the checkout. `docker/compose.yaml.example` and `.env.example` updated accordingly; AGENTS.md ship step 4 and the operations skill's deployment law rewritten.

### v3.1.24 — Fixed

- **Album genre cache backfills when a tagged file arrives**: `ensureAlbum` only wrote the cached `albums.genre`/`genre_id` columns at album creation, so an album imported from untagged files kept a NULL genre even after its files gained genres (and a rescan re-persisted them) — the Atmos-classical batch exposed this as song-genre-fixed-but-album-still-genreless. A persist now fills the cached columns when they are empty, mirroring the existing `release_type` fill: tags are the source of truth, a user-set album genre is never overwritten (regression test pins both directions).
- **OpenSubsonic playlist covers render as the 2x2 grid**: `getCoverArt` for a playlist id now composites up to 4 distinct album covers into one square mosaic JPEG (512px, tiles cycled to fill with fewer than 4 — the same layout the web UI renders), instead of serving the first album's cover. Covers decode via `golang.org/x/image` (jpeg/png/webp/gif); undecodable or out-of-scope covers are skipped in favor of the next album.
- **Playlist cover mosaic order was unstable**: `CoverAlbums` derived its order from unordered SQL results — an album_id-index walk returned alphabetical order, scrambling both the web mosaic and the OpenSubsonic grid. Order is now re-derived from the playlist's member list (regression test pins reverse-alphabetical playlist order).

## 2026-10-22

### v3.1.12 — Fixed

- **OpenSubsonic playlist covers load in external clients**: `getCoverArt` now resolves a playlist id (the `coverArt` value playlist payloads advertise) to the first album art behind the playlist's visible songs — Feishin and Music Assistant previously got 70 "Cover art not found" on every playlist cover. Access, viewer scope, explicit-content filtering, and share tokens all follow the playlist policy; a playlist without art falls through to the usual miss.
- **OpenSubsonic playlists load in Feishin**: `getPlaylist`/`createPlaylist` entries are now full song Children (`contentType`, `parent`, `path`, `size`, `suffix`, `albumId`, `artistId`, …) instead of the retired server's reduced shape — Feishin's normalizer crashed on the missing `contentType`, taking down the whole playlist. Entry order (including duplicate tracks) is preserved.

### v3.1.12 — Changed

- **Buttons are now full pills (corner-full 9999px)**: the fleet-wide ruling (M3 corner-full buttons at every size) supersedes sonarly's registered 16px button shape — every button, including the Login sign-in, now wears the corner-full radius via the shared `rounded-button` token.
- **Native selects are now the design system's dropdown field**: every picker (upload library/duplicate strategy, filters, media/user/genre/library admin settings, smart-playlist rule and sort editors, playlist sharing roles, ingest library) renders the catalog select component with the shared focus/hover registers. Empty "no selection" options keep their previous labels ("All", "Original format", "Custom", "No parent (root)"); the smart-playlist rating picker gains an explicit "Any rating" entry where the field previously rendered blank.
- **Checkboxes carry the same interaction contract everywhere**: the labeled checkbox is now composed on the catalog checkbox control (same focus ring, press, and checked styling as the rest of the design system) — visible in filters, settings, admin user/library dialogs, Auto DJ preferences, playlist sharing, and the explicit-content editor.

## 2026-10-18

### v3.1.11 — Fixed

- **Context menus work across the artist page**: the album cards in the Albums row now open the standard album menu (play/shuffle/play next/add to queue/add to playlist/download) instead of the browser's default menu, and the track rows gain the standard track menu with multi-selection, add-to-playlist, and (for admins) edit/delete, plus the tag-edit modal.

### v3.1.10 — Fixed

- **"Remove from playlist" shows its icon**: `mdi-playlist-remove` is now part of the generated MDI sprite (the build only embeds a curated subset; the icon was referenced but missing, rendering a blank space).
- **No file-delete entry in playlist track lists**: the row context menu of a playlist no longer offers "Delete tracks" to admins — rows are playlist membership, and the destructive membership action is "Remove from playlist"; the old entry deleted the audio files themselves.

### v3.1.9 — Added

- **Remove from playlist in the row context menu**: the track list of a playlist (single track or multi-selection) now has a "Remove from playlist" entry directly below "Add to playlist". It rewrites the membership minus the picked tracks — files are never touched, and re-adding undoes it. Static playlists only (smart playlists are rule-driven); hidden from share-link guests.

### v3.1.8 — Added

- **Menu typeahead**: typing printable characters inside any context or dropdown menu jumps focus to the next item whose label starts with what you typed (multi-character buffer, 500ms reset, cycles, skips disabled items) — both the context-menu and the shared popover-menu keyboard paths.

### v3.1.8 — Changed

- **Hairlines are uniform**: the 18 reduced-opacity `border-rule/50` and `/60` borders across modals, popovers, the sidebar, player bar, top bar, queue, lyrics, and the synced-lyrics editor now render at the token's own opacity. The NowPlaying queue/lyrics panel is the deliberate exception — its translucent scrim over the artwork-driven ambient wash stays (registered in `.agents/design-overrides.md`).

### v3.1.8 — Documentation

- `.agents/design-overrides.md` gains the NowPlaying translucency exception entry.

### v3.1.7 — Fixed

- **Compilation albums no longer shatter into one album per track artist**: a file whose tags name several track artists but no album artist now groups under "Various Artists" (the fallback is shared by the scanner, ingest duplicate detection, and the organizer's `{albumArtist}` token). One real-world case: a 44-track "Disney Love Songs" release had become 39 single-artist albums. Single-artist files keep the track-artist fallback; single-artist-per-track compilations still need a real album-artist tag (they are indistinguishable from distinct same-named albums without a MusicBrainz id).

### v3.1.6 — Fixed

- **Design-system audit 2026-10-18 — Criticals**: the playing row in song tables and the current row in the queue panel no longer carry a full-row accent tint (accent is reserved for interactive/selected/progress signals; the playing bars + accent title already carried it), and the share-dialog selected tab loses its drop shadow (elevation is for floating layers only).
- **Dialogs**: every modal now enters with a 400ms ease-out animation and locks page scroll behind the backdrop (nested dialogs counted); the queue popover restores focus to its trigger on close; the cover-art lightbox closes on Escape and manages focus; the upload dialog's close button shows its disabled state while uploading.
- **Keyboard and screen-reader gaps**: icon-only buttons in the fetch-metadata/lyrics dialogs gain `aria-label`s; the players dropdown stops announcing itself as an empty menu; the toast dismiss becomes a real icon button with a focus ring; sidebar playlist links keep their name (the drag hint moves to `aria-describedby`); the library picker opens with arrow-key navigation; page and settings titles become the page `<h1>` and detail-page section titles step down correctly.
- **Interactive-state coverage**: `.btn-ghost` and the playlist-type segmented buttons gain disabled dimming; text buttons bump to 44px on touch screens; the crash/recovery buttons use the shared Button primitive (darken-on-hover, press feedback, right radius); favorite/star buttons get press + disabled states.
- **Destructive actions**: revoking a share link or removing a member from a shared playlist now asks for confirmation first.

### v3.1.6 — Changed

- **Loading feedback follows the design-system choreography**: a new `useDelayedVisible` hook keeps spinners and route skeletons hidden for the first 300ms, so fast loads no longer flash affordances (page states, the add-to-playlist picker, lazy-route fallbacks).
- **Selection idioms unified**: selected rows in the library picker use accent text + a check mark instead of a full-row accent fill; drag-over feedback uses the same quiet hover fill everywhere; draggable rows show a grab cursor; selected playing/current rows everywhere rely on the small-indicator + accent-text idiom.
- **Accent stays off chrome**: statistics section icons, the "Listening time" eyebrow, and top-3 rank badges go quiet (foreground tones); the settings rail paints its active indicator as a real element instead of an inset box-shadow.
- **The "no playlists yet" picker state** now uses the standard empty-state composition with a "Create playlist" shortcut.

### v3.1.6 — Documentation

- `.agents/design-overrides.md` gains entries for the conventions the audit surfaced: the sidebar/player-bar surface step, the full-pill Login button, the `rounded-full` pill convention, the statistics proportional data-bar tint, and the card hover scrim.

### v3.1.5 — Added

- **Add to playlist from anywhere**: the context menus on tracks (single and multi-selection), albums, and artists gain "Add to playlist", opening a picker modal where one or more playlists can be selected (smart playlists excluded — their membership is rule-driven). Songs can also be dragged from any song list (tracks, search, artist, album, playlist) onto a sidebar playlist entry. Backed by the new `POST /api/playlists/{id}/songs` endpoint: union append, existing order preserved, duplicates always skipped.

### v3.1.5 — Changed

- **Upload modal**: a single total-progress bar replaces the per-file bar (current file name + overall percent), and Cancel moves into the modal footer, where it stays visible while uploading.
- **Sidebar playlist order**: starred playlists first, then alphabetical (case-insensitive) — the raw creation order was un-scannable once the list grows.

### v3.1.5 — Documentation

- `docs/api.md` now enumerates the playlist endpoints, including the new append endpoint and the replace (`PUT …/songIds`) vs append (`POST …/songs`) membership semantics.

## 2026-10-15

### v3.1.4 — Fixed

- **Player bar height is a single source of truth**: `PLAYER_BAR_HEIGHT` (new `web/src/lib/playerBarHeight.ts`) replaces the triplicated 96px — the bar's inline style plus the Queue/Auto-DJ popover clamp math — so the popovers can never mis-position if the bar height changes.
- **Mobile nav drawer respects the notch**: the drawer header pads `env(safe-area-inset-top)`, so the close button no longer collides with notches in landscape.

### v3.1.4 — Changed

- **Tighter page gutters on phones**: main content padding drops 24px → 16px below the `sm` breakpoint (360px phones were carrying desktop gutters).
- **Fetch-metadata/lyrics modal icon buttons lose their `shadow-sm`**: elevation stays on floating transient layers only.

### v3.1.3 — Fixed

- **Virtualized card grids no longer change column count with list length**: `VirtualGrid` still derived its 3-column step from the pre-3.1.0 640px boundary while the CSS grids moved to 480px, so a grid rendered 2 columns below and 3 columns above the 150-item virtualization threshold at 480–640px widths. Both paths now step at 480px (RosellRamos DS audit 2026-10-15, grids sweep).
- **Touch-target floor (≥44px) closes its last gaps**: the home featured-album pager dots become 44px hit areas (dot as inner span); the inline row-hover play button, the queue Auto-DJ refresh/tune buttons, and the expanded-sidebar playlist header buttons get the coarse-pointer 44px bump already used by the favorite/star buttons; the seek/volume sliders and Auto DJ segmented controls grow to 44px on coarse pointers.
- **Card titles are semibold as documented**: `Card.tsx` title weight now matches `docs/developers/design-language.md`.

### v3.1.3 — Changed

- **Card grid-item recipe registered as a design override**: 20px covers with the hover zoom, the surface-fill hover, and 14px metadata are documented in `docs/developers/design-language.md` and now also in `.agents/design-overrides.md`, converting an undocumented deviation into a ruled decision.

### v3.1.2 — Added

- **Settings → About**: a new settings section with the brand mark, source and AGPL-3.0 license links, and the copyright line (`© {year} Miquel Rosell Tarragó`).

### v3.1.2 — Changed

- **Corner radii fully on tokens**: the last raw Tailwind radii (`rounded-md/lg/xl/2xl` and bare `rounded`, ~150 usages) are replaced by the design-system token family — cards and cover art 20px, list-row highlights and small controls 8px, floating panels 8px. A few surfaces move 12/16px → 20px as part of the standardization (RosellRamos DS audit 2026-10-15).
- **Type scale completes**: new `3xs` (11px) and `badge` (em-relative explicit-tag) font tokens retire the last arbitrary font sizes.
- **Queue popover focuses on open**: keyboard users now land inside the queue dialog instead of tabbing through the page behind it.

### v3.1.2 — Fixed

- **Statistics time-range pill loses its drop shadow**: the selected range button in the statistics header no longer carries `shadow-sm` on a static control, matching the elevation rule the 3.1.0 segmented-control cleanup applied elsewhere (RosellRamos DS audit 2026-10-15).

### v3.1.2 — Internal

- **Design-token drift gate**: `web/scripts/token-drift.mjs` runs in CI and under `pnpm test` — raw radii, default Tailwind palette hues, arbitrary color/font-size class values, hardcoded canvas paint, unresolved CSS variables, px font-sizes, px border-radii, and color literals inside `var()` fallbacks all fail the build. Off-grid breakpoint exceptions self-check against `.agents/design-overrides.md`, so documented deviations can never silently outlive their register entry.

## 2026-10-08

### v3.1.1 — Fixed

- **Accent contract trimmed to the shipped palette**: the `accentColor` enum in the OpenAPI spec, the server-side preferences validator, and the generated web contract now list only the five offered accents (auto, copper, monochrome, green, purple, blue) — Brown/Orange/Teal/Yellow/Cyan no longer validate, matching the 3.1.0 picker.

### v3.1.1 — Changed

- **Segmented controls off pills and sharp corners**: the Now Playing Queue/Lyrics tabs and the Auto DJ tune popover mode/window controls take the 12px input-family radius (and the active tab loses its drop shadow).

### v3.1.0 — Changed

- **Design-system alignment pass** (RosellRamos audit, 2026-10-08): the accent picker is trimmed to five choices — Copper (default, unchanged), Green, Purple, Blue, Monochrome — with Brown/Orange/Teal/Yellow/Cyan removed everywhere (CSS override tables, theme store, settings, pre-hydration bootstrap); saturated accents lighten on dark/OLED grounds (copper precedent) and the surviving light-mode accents are darkened so accent-button labels keep WCAG AA in every theme. Buttons, inputs, and chips move off the full pill to the spec radii (16px buttons, 12px inputs/chips/checkboxes); cards unify at 20px, modals/sheets at 28px, menus/popovers at 8px, list rows at 8px — all via new `card`/`sheet`/`button`/`input`/`item`/`popover` radius tokens in the Tailwind config. Breakpoints move to the spec grid (480/768/1024/1440); usages that depended on the old 640/1280 boundaries pin them explicitly. The top bar is a solid 44px strip (no blur), titles drop to 600 everywhere except the statistics hero number (the app's one deliberate 700), `--fg-secondary`/`--muted` darken to the spec's 65% on dark grounds, and semantic hues move to the spec values (danger `#ef5550`, warning `#f28b3f`, success `#29b672`) with contrast-test-verified lightness.

### v3.1.0 — Fixed

- **Bulk song delete no longer uses `window.confirm`**: the context-menu delete now gates on the shared `ConfirmModal` (the hook returns the pending-delete modal; hosts render it), keeping the single-invalidation, single-toast flow.
- **Playing-row highlight and statistics surfaces follow the spec**: the active list row signals with a 2.5px left accent bar instead of a full-row accent tint; the statistics hero drops its blurred accent blobs and gradient-clipped number (solid foreground, same 700 weight); genre/year bars and the monthly-activity chart use solid accent fills instead of gradients; drop shadows are gone from static surfaces (entity covers, cards, player bar, hero cover, ingest card, hover play FABs); empty states share one implementation with a 44px icon, a real heading, and a primary CTA; the sidebar mobile drawer traps Tab focus while open; the Queue/Auto-DJ popover close buttons get 44px hit areas; the avatar initial tile is a neutral surface, not an accent fill; buttons and icon buttons press (scale 0.97 + darken) on `:active` and hover darkens instead of lightening; OLED mode updates the `theme-color` meta to the pure-black ground.

### v3.1.0 — Added

- **Font preloads**: `index.html` preloads the Bricolage Grotesque + IBM Plex Mono stylesheet (same URL as the existing link, so no double download).

### v3.1.0 — Added

- **Concurrent-session discipline for agent fleets** — AGENTS.md, the `sonarly-development` skill, and the agent references now carry the same rules the fleet developed in the Notees repo (2026-10-08): a gitignored `.worktrees/<slug>/` worktree per concurrent session (own branch off main, own install, own gate runs, distinct dev ports — server :3000, Vite :5173), a serialized landing flow on main (fetch, rebase, fast-forward merge, push, then worktree/branch cleanup), shared-record-file rules (`CHANGELOG.md` under `[Unreleased]`, `docs/`, `agents/`, `AGENTS.md`, the OpenAPI contract — minimal anchored edits, keep-both conflict resolution), and detect-and-coexist handling for the shared environment. Internal guidance; no behavior change.

### v3.0.1 — Changed

- **Accent picker rework**: the appearance dropdown is replaced by the canonical macOS-style control — a wrapping row of color swatches with a ring on the selected one. Colors stay visible without a popup, and the ten accents wrap cleanly into two rows.

## 2026-10-07

### v3.0.0 — Added

- **Brand identity — Signal Archive**: Sonarly's first committed brand system, developed through two measured exploration rounds against the competitor shelf (Navidrome, Jellyfin, Plex, Ampache — all neutral sans with corporate primaries). The mark is an open sonar sweep ring with a single copper echo dot — the index that answers with your collection — set on a thin copper catalogue rule. Voice: Bricolage Grotesque (display and text) + IBM Plex Mono (catalogue metadata, tabular figures). Colours: archival paper `#EEECE6`, Archive Ink `#171513`, Echo Copper `#B96A2E` kept to one signal. Ships a 13-page guidelines kit (PDF, logo variants in SVG/PNG incl. favicons and app icon, design tokens, misuse rules covering both generic abuse and the two mark-specific failures: echo moved off the sweep's end, gap closed into a spinner). The complete exploration record — brief, measured competitor evidence, both rounds' sets and boards — lives alongside the kit in `brand-identity/`.
- **App fully aligned to the brand**: the web UI ships the Signal Archive design system — Bricolage Grotesque + IBM Plex Mono, archival paper / Archive Ink / Echo Copper tokens (dark/OLED surfaces neutralised so any accent reads clean), Echo Copper as the default accent (monochrome remains available), the ring-and-echo mark inline in the top bar and on the login screen with the echo dot following the chosen accent, a `/signup`-ready contract, and updated design-language docs. Settings get a vertical section rail (horizontal accent-underline tabs on mobile), live theme/accent preview before save, and a proper content width; navigation chrome gains an accent-underline tab style, a collapsible sidebar icon rail, and the library selector moves to the top bar.
- **Public signup (opt-in)**: new `SONARLY_SIGNUP_ENABLED` env var (default off). When enabled, the login screen links to a new `/signup` screen and `POST /api/signup` creates a regular user — non-admin, no library assignment until an admin scopes one — and signs them in. `GET /api/setup` advertises the flag so the link only renders when signup exists.

### v3.0.0 — Fixed

- **Accent palette classes silently missing from production builds** (latent Tailwind 3.4 bug): hand-written rules inside `@layer base` were intermittently dropped — the brown/orange/teal/yellow accent options did nothing for weeks, and the monochrome accent regressed during the rebrand. The accent system now lives outside the layer (which also makes overrides win by cascade design); verified present across consecutive builds.

### v2.3.10 — Fixed

- **Now Playing crashed on every track change while the overlay was open** (React error #185, "Maximum update depth exceeded"): the deep-link effect re-queued the player to the URL's song on *every* `currentSong` change while the URL-sync effect rewrote the URL on every such reposition — two effects with stale closures ping-ponging `playQueue`/`setLocation` until React aborted the tree. Any track end, skip, or stream-error advance with `/now-playing/...` open crashed the whole app (observed in production on a shuffled queue). The play-start effect now adopts a URL target once and lets natural playback progression flow into the URL instead of fighting it, for both lone-track and context URLs.

### v2.3.9 — Fixed

- **Auto-DJ controls on huge queues**: windowed queues (over 500 items) lost the grouped Auto-DJ section header, which was the only home of the "fresh suggestions" refresh and Auto-DJ tune controls. A compact bar above the list now carries the same label, count, and controls whenever Auto-DJ is active — for both windowed and grouped queues (one shared renderer).

### v2.3.8 — Fixed

- **Now Playing's queue view stalled on huge queues**: the queue editor rendered every row so drag-reorder could work — a whole-library shuffle means mounting thousands of rows (seconds of frozen UI). Queues above 500 items now use the same windowed renderer as the library lists; drag-reorder is impractical at that scale anyway, and Auto-DJ picks keep their per-row badge instead of the grouped section header.

### v2.3.7 — Fixed

- **Library sections took seconds to open** (Firefox profile: a 17-second task): the virtualized views only kicked in after the scroll container resolved, so the first render of every section — Tracks, Albums, Artists, every large list or grid — committed the entire unwindowed table (thousands of rows) and tore it down before paint; the scroll-restoration write then forced a full style flush over that DOM. `LibraryView` now chooses the windowed renderer unconditionally for large lists, and `VirtualList`/`VirtualGrid` render a small fixed first window (with an exact-height spacer) until the scroll container resolves, so section opens mount a few dozen rows instead of thousands.

### v2.3.6 — Changed

- **Song API responses no longer embed lyrics**: `lyrics` and `syncedLyrics` are kilobyte-sized fields that rode along on every song row of every list response (~7 MB across a 6k-track library), yet only the tag editor ever read them. `GET /api/songs/{id}/lyrics` is now the single lyrics source, with `PUT` unchanged for writes. The tag editor loads lyrics when it opens (single-song edits), and the synced-lyrics editor and Now Playing lyrics panel already fetched on demand. Collection payloads (Tracks, album/artist song lists, search, playlist contents) drop the lyrics weight entirely.

### v2.3.5 — Fixed

- **"Play random" broke the player on large libraries**: shuffling the whole tracks list queued thousands of full song objects (embedded lyrics alone are ~7 MB in a 6k-track library), and the player persisted the entire queue to `localStorage` on every state change. That blows the browser's ~5 MB quota, and the persistence error propagated into every player action — the console filled with uncaught `DOMException: The quota has been exceeded` and playback never started. The persisted queue now carries only the fields the player actually reads back (lyrics are fetched on demand by the lyrics panel anyway), and a quota failure degrades to session-only playback with a console warning instead of crashing the player.
- **Queueing tracks the library can no longer stream**: a page's list can go stale across scans, so "play random" could pick a track that duplicate detection later deactivated — the stream endpoint answers those with a JSON error envelope, which the browser cannot decode as audio. `playQueue` now drops inactive songs (keeping a double-clicked row pointed at the same track), and when a stream still fails, the player skips ahead to the next track instead of dead-stopping, giving up after 5 consecutive failures with the existing error notice.

## 2026-10-01

### v2.3.4 — Fixed

- **Smart playlist "is not" rules emptied playlists when a value was unset**: a rule like "Release type is not Soundtrack" compiled to a bare `!=` comparison, which SQL treats as false for NULL — and most albums have no release type, so the playlist matched nothing. String `isNot` now also matches songs where the field is unset, consistent with `notContains` and numeric `isNot`.

### v2.3.3 — Fixed

- **Genre, Label, and Composer pages showed your whole library instead of the filtered set**: the web client requests those lists by display name (`?genre=`, `?label=`, `?composer=`), but the Go server only read `genreId`, so the filters were silently ignored. `/api/songs` now accepts `genre`, `label`, and `composer` name filters, and `/api/albums` accepts `genre` and `label` — all junction-based (same rows as the existing `genreId` filter, case-insensitive, scope-aware), so the header/context-menu "Play all" and "Shuffle" actions on those pages now cover exactly the right songs.

### v2.3.2 — Fixed

- **"Play random" only picked from the first ~500 alphabetical entries**: the catalog list endpoints hard-capped at 500 rows ordered by title/name (inherited from the old server), so shuffle play on Tracks, Albums, Years, Genres, Composers, and Labels kept queuing songs starting with "A". `/api/songs` and `/api/albums` now return the full in-scope collection unless an explicit `?limit=` (still clamped to 500) is passed, so shuffle — and "Play all" — cover the entire library.
- **Albums-page shuffle request fan-out**: shuffle play fetches one album detail per queued album; it now draws from a random sample of at most 100 albums instead of firing one request per visible album.
- **API responses are gzipped** (JSON/text only — audio streams, cover art, and downloads stream uncompressed), keeping full-collection list payloads at LAN speed.

## 2026-09-27

### v2.3.1 — Fixed

- **Sidebar settings apply again**: the sidebar now honors `visible: false` (hidden sections stay hidden), renders the playlists section only when its config item is visible, and reads the playlists collapsed state from the sidebar config. Changes apply live on save.
- **Conflicting files card**: the admin status count used a looser SQL filter than the conflicts list, so the card could show thousands (any parenthetical title) while the list returned none — and an empty list encoded as JSON `null`, crashing the modal. The count and the list now share one strict collision-suffix definition, and an empty result returns `[]`.
- **Dates render day-first (DD/MM/YYYY, 24h) everywhere** — latest ingest, ingest history/report, system tasks, and queue-saved playlist names — via a shared `formatDate` helper, instead of the browser-locale US ordering.
- **Settings/Admin tabs**: the active tab no longer shows a hover background that made its label unreadable.

### v2.3.1 — Removed

- **Now Playing**: the "Copy link to this track in context" button is gone.

### v2.3.0 — Added

- **Years panel**: list/grid view switch like the other library views. Grid cards show a 2×2 collage of album covers from that year (library-scoped); the list view shows the year only.
- **Settings → Library** (new tab): choose the default list/grid view per library page (Tracks, Albums, Artists, Genres, Years, Playlists). An explicit pick with a page's view toggle still overrides its default.

### v2.3.0 — Changed

- **Settings and admin settings are staged, not auto-saved**: changes collect as a draft and a **Save changes** button appears next to the Settings/Admin title (with Discard, an unsaved-changes hint, and Ctrl/Cmd+S). Saving sends one PATCH; a failed save keeps the edits for retry, and reverting a parameter to its saved value clears the dirty state without a request. Settings sections are grouped into icon-headed cards, the tabs are reordered (Profile / Appearance / Library / Playback / Sidebar; Status / Users / Libraries / Media / Genres / System Tasks), and the admin media page's duplicate-strategy and retention saves merged into the same save bar.

### v2.2.2 — Changed

- **Entity headers**: Edit/Delete/Share no longer render as header buttons. They moved behind a single "More actions" (⋯) menu on the album, song, and playlist detail pages, alongside the full right-click context menu (playback, download, navigation, delete) — the header row now carries only Play + ⋯.
- **Track header Edit is not admin-gated** and leads the ⋯ menu; Delete stays admin-only and last.
- **Player bar**: favorite and rating controls now sit side by side on the top row (with Auto DJ and queue), and the sleep timer moved into the "More actions" menu (one level deep: Off / 5–60 min / end of track). While a timer runs, the trigger icon swaps to a timer so the state stays visible.
- **List rows**: per-row favorite and rating controls hide until row hover on hover-capable devices (always visible on touch, and whenever a favorite/rating is set), decluttering track tables.
- **Sidebar**: a subtle right hairline (`--rule`) separates it from the content area.

### v2.2.2 — Fixed

- Non-admins regained track Edit access in the header (the ⋯ menu composition no longer routes Edit through the admin filter).

### v2.2.1 — Fixed

- **Entity headers**: the favorite and rating controls now sit on their own dedicated row between the title/metadata and the action buttons on the album, artist, song, and playlist detail pages, instead of being inlined with Play/Edit/Delete.

### v2.2.0 — Added

- **Multi-track download**: `POST /api/download` packs up to 1000 song ids into a streaming ZIP (`application/zip`, `Content-Disposition: sonarly-YYYYMMDD-HHMMSS.zip`). Archive paths follow `{artist} - {album}/{track:02d} - {title}.{ext}` with Unknown-* fallbacks, organizer-grade per-segment sanitization, and collision-safe ` (n)` suffixes; inactive, out-of-scope, or vanished files are silently skipped (zero packable → 400). Context menus offer Download on songs (single file), multi-selections (ZIP), and albums/artists/playlists/genres/composers/labels/years (ZIP of the resolved songs); multi-selection admin menus also gained the missing Delete flow (confirm with count → per-id DELETE → one invalidation → toast).
- **Link-share download permission**: playlists gain `share_download` (migration `0006_share_download.sql`, default off — existing links keep stream-only access). `POST /api/playlists/{id}/share-link` accepts `allowDownload`; the new `PATCH` on the same path toggles it without rotating the token; the playlist detail DTO carries `shareDownload` for the owner and token-resolved viewers. Token viewers can download (ZIP packs and `GET /api/stream/{id}?download=1`) only when the flag is on, and only the token's granted songs are packable; plain streaming is unchanged.

## 2026-09-26

### v2.0.0-rc1
Complete server rewrite in Go and production cutover. The TypeScript server (`packages/server`) has been **removed from the codebase**; the Go server in `server/` is the only server.

### v2.0.0-rc1 — Changed

- **Server rewritten in Go 1.23** (`net/http` + chi v5, `modernc.org/sqlite` — pure Go, WAL, single writer connection). Modular monolith under `server/internal/modules/<domain>/`: catalog, library (scanner + job queue + polling watcher + schedulers), ingest, uploads, playlists (with the whitelisting smart-playlist SQL compiler), search (FTS5), playback (direct + ffmpeg transcode), users/auth, opensubsonic adapter, and admin — one policy and one data path per domain.
- **Database migrations consolidated**: the old migration chain (001–049) is distilled into four embedded migrations (`0001_baseline` + `0002` job payloads + `0003`/`0004` FTS search), applied over the existing database in place. Migrations are forward-only, ledger-tracked (`schema_migrations`).
- **The Go binary serves everything**: web client (SPA with index.html fallback), native management REST API at `/api`, OpenSubsonic API at `/rest`, SQLite database, background jobs, SSE events.
- Web client: domain types migrated from the retired `@sonarly/shared` package into `web/src/types/`; OpenAPI-generated contract client (`src/contract/`) consumed via react-query.
- **Deployment**: single all-in-one image from `docker/Dockerfile` (web build → Go build → alpine runtime with ffmpeg, python3+mutagen, su-exec). Environment variables renamed to the `SONARLY_*` family (see docs/developers/deployment.md); `docker/entrypoint.sh` handles the PUID/PGID privilege drop.
- OpenSubsonic compatibility preserved per `.audits/opensubsonic-quirks.md` (62 observed production quirks, all implemented).

### v2.0.0-rc1 — Removed

- `packages/server` (TypeScript/Fastify backend), `packages/shared`, `docker/Dockerfile.server`, `docker/Dockerfile.dev`, and the old compose examples. CI builds/tests the web client; the Go suite covers the server.
- The `server/testparity` request-parity harness (it compared against the retired TypeScript server and was removed with it).

## 2026-09-24

### v0.7.1 — Fixed

- OpenSubsonic API: `getAlbumInfo`/`getAlbumInfo2` now return the standard `albumInfo` element (the non-standard `albumInfo2` key crashed Music Assistant album syncs with `KeyError: 'albumInfo'`), and the previously unimplemented `getAlbumInfo` endpoint is available as an alias. Bogus cover-art id values were dropped from `smallImageUrl`/`largeImageUrl`.
- OpenSubsonic API: `getLyrics` now returns the schema-shaped `{value, artist, title}` object instead of a bare string, which crashed Music Assistant track syncs.
- OpenSubsonic API: `getPodcasts`, `getNewestPodcasts`, and `getInternetRadioStations` now return valid empty collections instead of 404, so clients that sync podcasts/radio stations (Music Assistant enables both by default) succeed with zero items.

### v0.7.0 — Fixed

- OpenSubsonic API: `replayGain` in song responses is now emitted as the spec-shaped ReplayGain object (`{ "trackGain": … }`) instead of a bare number, which caused Music Assistant library syncs to fail with a `SearchResult3` validation error.
- OpenSubsonic API: song responses now also include the legacy `isrc` alias alongside `isrcs` so clients that only read the older field (e.g. Music Assistant via py-opensonic) receive ISRCs.

### v0.6.0 — Added

- Smart playlist resolution mode (playlist-level): "Shared track list" resolves user-scoped rules (rating, loved, play count, last played) against the owner's data so every viewer receives the same curated track list (default), while "Live query" re-resolves against each viewer's own data; selectable in the playlist modal and via `resolveMode` on the playlist API.

### v0.6.0 — Changed

- Renamed album type to release type everywhere: `Album.albumType` → `releaseType`, `albums.album_type` → `release_type` (migration 049), smart-playlist rule field `albumType` → `releaseType`, UI labels "Album type" → "Release type", and `/api/suggestions?field=releaseType`. Stored smart-playlist rules referencing the old field are rewritten automatically by the migration; API clients sending `albumType` must update.

### v0.6.0 — Fixed

- Shared and public viewers of rating-based smart playlists (e.g. the Curated Hits series) now receive the owner's curated track list instead of an empty list resolved against their own unrated library.

### v0.5.0 — Added

- Smart playlist rule fields: album type (`albumType`) and bit depth (`bitDepth`), with album-type autocomplete in the rule editor.
- Multi-value artist and genre support with pill-list editing.
- MusicBrainz metadata lookup in the edit and fetch-metadata modals.
- LRC library integration for fetching synced lyrics.
- Album-level cover art management and propagation to songs.
- Auto DJ toggle in the now-playing view.
- Explicit content filtering with per-user blur/title preferences.
- Album type support: `albums.album_type` column (migration 045), populated from the `RELEASETYPE` tag on scan, editable in the metadata editor with a suggestion dropdown (`/api/suggestions?field=albumType`), and shown on the album page.
- Playlist sharing modal: visibility cards (private / specific users / public / link), shareable link with copy button, and per-user shares with view/edit roles (`GET /api/users/lookup`, owner-only shares list on the playlist detail response).
- Media Session API integration: OS/keyboard media keys and lock-screen metadata for the web player.
- Composer and label detail pages (`/composers/:name`, `/labels/:name`) backed by new `composer`/`label` filters on `/api/songs` and a `label` filter on `/api/albums`.
- Mobile navigation drawer, mobile search affordance, responsive player bar, and a skip-to-content link.
- Login throttling against brute force, session regeneration on login/setup, session invalidation on user delete/demote, and a periodic expired-session sweep.
- Performance indexes (migration 044): `songs(checksum)`, `songs(library_id)`, `albums(name)`.
- Full anonymous access for link-shared playlists: `/playlists/:id?shareToken=…` renders a guest view (cover grid, track list, playback) without an account; cover-art and the new `/api/stream/:id` endpoint authorize the token scoped to the linked playlist's own songs.

### v0.5.0 — Changed

- Unified artists, composers, and labels into dedicated tables.
- Refreshed now-playing layout with favorite/rating controls and improved metadata links.
- Accessibility overhaul: focus trap in modals, keyboard support for star ratings/context menus/tabs, visible focus rings on sliders and inputs, `role="status"`/`role="alert"` page states via the upgraded `PageState`, touch-device reveal for hover-only actions (`.hover-reveal`), larger touch targets, per-theme `color-scheme`, and a global reduced-motion dampener.
- Semantic `danger`/`success`/`warning`/`info` colors are now Tailwind theme colors mapped to per-mode tokens (previously hardcoded or unreachable).
- Scrobbling now fires at a 50%/4-minute threshold instead of on play start; OpenSubsonic `scrobble.view` honors `submission=false`.
- OpenSubsonic XML responses now use attribute-based serialization matching the Subsonic schema; `getAlbumList` types order correctly; song `path` is library-relative.
- Transcode bitrate math corrected (stored bits/sec vs kbps comparisons).
- Web API client moved to `src/lib/api.ts`; all pages route loading/error/empty states through `PageState`.
- Statistics view redesigned: hero listening-time band with gradient display numeral and count-up, segmented range control, animated genre/year bars, interactive donut with synced legend hover, ranked top lists with proportional play-count bars, and staggered section reveals (all reduced-motion safe).
- Home carousel: cover size capped on narrow screens, album titles clamp to two lines with ellipsis (full name in tooltip), and slide boxes can no longer overflow into neighbors.
- Upload moved from the top bar into the user menu (between Statistics and Settings); the library selector collapses to an icon on narrow screens and the top-bar grid no longer squeezes the wordmark.
- Library selector moved from the top bar to the top of the sidebar (and the mobile nav drawer), ending the narrow-screen overlap; the top bar is now just logo, search, and user actions.
- Home carousel: "Featured albums" is now a section header above the carousel (matching ScrollRow headers), and the album text block top-aligns with the cover instead of bottom-aligning.
- Now Playing redesign: responsive hero layout (stacked, scrollable on narrow windows), cover scale-in transition, segmented Queue/Lyrics tabs, accent play button hierarchy, distance-faded synced lyrics, and narrow-safe queue modal.
- Synced lyrics editor rebuilt as a vertical waveform timeline: the song's waveform (decoded client-side) scrolls under a pinned center "now" line, lyric lines are pills tethered to their timestamp by a connector and dot, click a pill to edit its text in a modal, drag to retime, and an insert button adds a pill at the current position. Full-screen on phones; LRCLIB auto-fill kept.
- Playlist sharing reworked into a two-tab modal: Members (public toggle for read access by all users, per-user list with view/edit role dropdowns, add-user search) and Share links (generate/regenerate/revoke tokenized links). Share tokens now authorize independently of the visibility setting.
- Deep links into playback: `/now-playing/<playlist|album|genre>/<contextId>/<songId>` is a true overlay route — opening Now Playing pushes the URL (context + current track), the track id updates as songs change, closing returns to the context page, and refreshing or sharing the link resumes that song in its context. Now Playing shows a copy-link button when the queue's origin is known. Clicking a track in a playlist/album queues the whole context from that track instead of the single song. Guest share links support `/now-playing/playlist/<id>/<songId>?shareToken=…` (playback starts in the guest player bar).
- The Auto DJ toggle moved from the Now Playing tab header into the queue action row, beside Clear queue / Save as playlist.
- Gapless playback aid: the next track (shuffle/repeat aware) is preloaded on a hidden audio element in the last 30s so transitions are seamless; works for guest share-link streams too.
- Sleep timer in the player bar (5–60 minutes or end of track) with a live countdown; pauses and notifies when it fires.
- Save the current queue as a playlist from the queue panel or the player bar's new track-actions menu (go to album/artist, save queue).
- Sidebar playlists have right-click/long-press menus (play, shuffle, play next, add to queue, edit, share, delete with confirmation); track/album/artist menus gained go-to and shuffle actions.
- Auto DJ: sharpened modes (Similar / Random / Smart), new settings — exclude-recently-played window (24h/7d/30d), prefer favorites, and a familiar↔adventurous discovery dial; config changes refill the DJ queue immediately; DJ suggestions moved to a POST body.
- Anonymous share links now work for smart playlists too (token grants resolve smart rules, cached 30s).
- Playlist type is a Standard/Smart pill selector in the playlist modal: smart→standard keeps the current tracks as members (with confirmation), standard→smart clears members (with confirmation), and the query builder only shows in smart mode. Visibility was removed from edit modals — it's managed by sharing.

### v0.5.0 — Fixed

- Path traversal in chunked uploads (`fileId`/`relativePath` validation).
- Session expiry comparison bug that kept sessions valid up to ~24h past expiry.
- Library-scoped home and search queries binding parameters in the wrong order (500s/empty results).
- Smart playlists sorted by joined fields (album, artist, genre, …) failing with SQL errors.
- Duplicate-replace flow could overwrite an unrelated library file and delete the matched one.
- Scanner deactivating the whole library when a drive is unmounted; library path prefix matching (`/music` claiming `/music2`); dotfile ingestion of temp files.
- Tag writer: OGG cover art base64, duplicate MP3 APIC frames, m4a cover format, mutagen hang timeout.
- Search error state never displayed (infinite loading), Auto DJ stale-add race, empty-queue "Play next" stranding tracks.
- Listening time always showed 0m: web scrobbles never sent `durationListened`, so every `listening_history` row had NULL duration. The player now reports seconds listened + completion, and migration 047 backfills existing plays from song durations.
- Synced lyrics editor opened trapped inside the Now Playing panel (no portal), collapsing the waveform area so neither waveform nor existing pills rendered; it now portals to the body and opens scrolled to the first lyric line.
- Scanner album type now prefers the `soundtrack` marker in multi-value `RELEASETYPE` tags (e.g. Picard's `album; soundtrack`) instead of always taking the primary type, so soundtrack releases are classifiable.

### v0.5.0 — Removed

- Dropped the inline insecure-connection warning from login and setup pages.
- Legacy Subsonic plaintext/`enc:` password authentication (use token/salt or API keys).
- Dead `cover_art` text columns on `songs`/`albums` (migration 046), dead code paths (`api-keys` generators, scan-repository helpers, `listening-stats` repository, `readTags` alias), the duplicate `/songs` page, and the unimplemented Album Types nav entry.

## 2026-07-27

### v0.1.0 — Added

- Initial self-hosted music server with OpenSubsonic-compatible `/rest` API.
- React + Vite + Tailwind web management UI.
- User accounts with admin/regular roles and cookie-based sessions.
- Library management, file watching, and periodic background scans.
- Ingest/review workflow for importing new music.
- Auto-organization of files into a configurable path pattern.
- Playlist support (manual and smart) with sharing and visibility controls.
- Favorites, ratings, and listening history.
- Cover art and artist image caching.
- Genre hierarchy and year-based discovery.
- Lyrics display and editing (plain and synced).
- Duplicate detection and resolution.
- Settings for retention, artist image sync, and organization pattern.
