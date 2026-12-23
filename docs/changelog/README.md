# Changelog

The record of shipped work. One source file per change lives in `entries/<YYYY-MM>/`, and this index plus the monthly pages (`YYYY-MM.md`) are generated from those files by `node scripts/changelog.mjs --write`.

Record boundaries:

- **Project changes only.** Never record private user data, personal workspace specifics, or machine-local secrets.
- **State rules and facts directly.** No internal task or plan numbers, no links into transient plan folders, and no narrative calendar dates inside prose — the date rides the entry filename and generated date heading. Version identifiers (`v1.2.3`) are data.
- **What shipped and why.** Lead with `- **type(scope): what changed.**`, then mechanism and impact; add a `  - Verification:` sub-bullet for test/gate evidence when applicable.

## Adding an entry

1. Create one file in `docs/changelog/entries/YYYY-MM/` named `YYYY-MM-DD-NNNN-short-slug.md` (for example `2026-01-15-0001-fix-sync-cursor.md`). Use the next unused number for today (one above the day's current highest `NNNN`, or `0001` for the day's first entry); higher `NNNN` sorts higher within the day.
2. Write the entry as a single top-level `- ` bullet (continuation lines and `  - Verification:` sub-bullets indented by two spaces). Do not put `#` or `##` headings in a fragment.
3. Run `node scripts/changelog.mjs --write` and stage your fragment together with the regenerated month page and index.

## Months

- [2026-12](2026-12.md) — 23 entries across 4 days
- [2026-10](2026-10.md) — 47 entries across 7 days
- [2026-09](2026-09.md) — 20 entries across 3 days
- [2026-07](2026-07.md) — 1 entry across 1 day

## Latest 15 entries

- 2026-12-23 — [docs: audit and refresh repository and product docs against docs-generator, recapture current screenshots, an…](entries/2026-12/2026-12-23-0003-docs-generator-audit-refresh.md)
- 2026-12-23 — [docs(design-system): make the RosellRamos design-system skill mandatory for all web UI work.](entries/2026-12/2026-12-23-0002-design-system-mandatory-ui-law.md)
- 2026-12-23 — [fix(web): top bar brand text no longer overlaps the library selector.](entries/2026-12/2026-12-23-0001-topbar-brand-library-overlap.md)
- 2026-12-22 — [fix(web): upload dialog defaults to the active uploadable library, then the personal library.](entries/2026-12/2026-12-22-0009-upload-modal-active-or-personal-default.md)
- 2026-12-22 — [### v3.1.32 — Added](entries/2026-12/2026-12-22-0008-personal-library-self-uploads-and-gb-storage-quotas.md)
- 2026-12-22 — [docs(changelog): align repository and product docs with the docs-generator schema.](entries/2026-12/2026-12-22-0007-docs-generator-schema-alignment.md)
- 2026-12-22 — [### v3.1.31 — Added](entries/2026-12/2026-12-22-0006-module-boundary-gates-go-rings-web-feature-contexts.md)
- 2026-12-22 — [### v3.1.31 — Changed](entries/2026-12/2026-12-22-0005-libraries-module-folded-into-library.md)
- 2026-12-22 — [### v3.1.31 — Removed](entries/2026-12/2026-12-22-0004-dead-web-dependencies-and-orphaned-spike-modules.md)
- 2026-12-22 — [### v3.1.30 — Added](entries/2026-12/2026-12-22-0003-auto-provisioned-per-user-private-libraries-with-auto-heal.md)
- 2026-12-22 — [### v3.1.30 — Changed](entries/2026-12/2026-12-22-0002-host-music-path-variable-renamed-music-library-path-compose.md)
- 2026-12-22 — [### v3.1.30 — Fixed](entries/2026-12/2026-12-22-0001-cross-library-move-detection-and-watcher-scans-stay-library.md)
- 2026-12-11 — [### v3.1.29 — Added](entries/2026-12/2026-12-11-0008-configurable-song-list-columns.md)
- 2026-12-11 — [### v3.1.29 — Fixed](entries/2026-12/2026-12-11-0007-long-track-titles-no-longer-push-other-columns-off-screen-or.md)
- 2026-12-11 — [### v3.1.27 — Added](entries/2026-12/2026-12-11-0006-track-list-cover-thumbnails.md)
