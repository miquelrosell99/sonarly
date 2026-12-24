# Sonarly

> Keep this file updated when changing project conventions, structure, or the reusable UI component inventory. Detailed guidance lives in the [agents/](agents) folder.

This file is the entry point for agent instructions. Each section below links to a focused reference file under `agents/`.

This project is developed with assistance from AI coding agents. Human review and validation are required before merging changes.

## Skills (mandatory)

```
AGENTS.md
    │
    ├── sonarly-development   (project skill — .agents/skills/sonarly-development/)
    │      ├── architecture          → references/architecture.md
    │      ├── coding conventions    → references/coding-conventions.md
    │      └── development workflow  → references/development-workflow.md
    │
    └── sonarly-operations    (project skill — .agents/skills/sonarly-operations/)
           ├── deployment             → references/deployment.md
           ├── health checks          → references/health-checks.md
           ├── logs                   → references/logs.md
           ├── rollback               → references/rollback.md
           ├── database migrations    → references/database-migrations.md
           ├── backups                → references/backups.md
           ├── monitoring             → references/monitoring.md
           ├── incident response      → references/incident-response.md
           └── maintenance            → references/maintenance.md
```

- **Any server/web code, contract, migration, job-queue, or UI change → invoke the `sonarly-development` skill first** (with the domain skills for the area being touched: `sonarly-server-conventions`, `sonarly-library-operations`, `sonarly-playlists`, `sonarly-user-management`).
- **Any web UI, component, layout, grid, style, or token change (or UI/UX audit) → also invoke the `interface-design-library` skill (`design-system` successor, RosellRamos).** Its LAW governs component sourcing, grids/layout, and interaction states under Sonarly's Signal Archive IDENTITY; deviations require a same-pass entry in [.agents/design-overrides.md](.agents/design-overrides.md) (undocumented deviations are audit Criticals). `ui-ux-audit` runs live-probe audits and pairs with `interface-design-library` — it does not adjudicate design law itself. Canonical ruling: [docs/developers/design-language.md](docs/developers/design-language.md#governing-design-system-rosellramos).
- **Any operations task — deploy, upgrade, health check, logs, rollback, database migration, backup, monitoring, incident response, maintenance → invoke the `sonarly-operations` skill first.** Deployment and rollback discipline additionally follows the **`deployment-runbook`** skill — if it is not installed in the current environment, fetch and follow it from GitHub: <https://github.com/majiayu000/claude-skill-registry/blob/main/skills/data/deployment-runbook/SKILL.md>
- The skills summarize and enforce; the canonical homes are the `agents/*.md` references and the `docs/` pages they point at — update skill + canonical doc in the same pass; on disagreement the canonical doc wins until the skill is corrected.

## Ship workflow

When a change is complete and verified (project tests/build pass), ship it — never leave it as uncommitted local work. In order:

1. Commit with a Conventional Commits message (see `app-development/references/git-workflow.md` skill).
2. Push `main`.
3. If the change is user-facing, cut a release: the change's entry is recorded under `## [Unreleased]` in root `CHANGELOG.md` and `pnpm docs:check` is green, then promote `[Unreleased]` into `## [X.Y.Z] - YYYY-MM-DD` in a `chore(release): vX.Y.Z` commit on `main` (leaving a fresh empty `## [Unreleased]`), push `main`, then an annotated `v*` tag (`git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`); the `release-docker.yml` workflow publishes the image to GHCR (details in [Build and Development Commands](agents/build-commands.md)).
4. Redeploy the live stack: the live deployment is the gitignored host-local `compose.yaml` + `.env` at the fleet stacks location (`/etc/periphery/stacks/sonarly/` on the fleet host; host-local artifacts, never committed; the tracked template is `docker/compose.yaml.example`). The compose file tracks the `:nightly` channel (published per push to `main` by `publish-docker.yml` once its thin gate passes; `nightly-docker.yml`'s cron owns the immutable `nightly-YYYYMMDD` snapshots), so updates flow: merge to main → `publish-docker.yml` moves `:nightly` → Komodo `auto_update` redeploys (or `docker compose pull && docker compose up -d` **from the stacks folder**), then confirm the container is healthy (never overlap a manual compose recreate with Komodo `auto_update` — see [deployment](docs/developers/deployment.md#image-channels)). (Komodo's Redeploy remains an optional equivalent — the stack's run directory is the stacks folder — but it is not required; the compose path is the standard. Rollbacks pin an explicit `nightly-YYYYMMDD` or older semver tag, see the operations skill.) The live DB and other data stay at the fleet stacks folder (`/etc/periphery/stacks/sonarly/config`, via `SONARLY_DATA_DIR` / `SONARLY_INGEST_PATH` in `.env`), never in the checkout.

Do this by default whenever it makes sense (completed features and fixes, including small ones) — it is standing authorization, not something to ask about each time. Only hold back when the user has said not to ship or the action would be hard to undo.

## Concurrent sessions

More than one agent (or human) session may be working in this repo — and against the same dev environment — at the same time. Assume it.

- **Worktrees live in `.worktrees/`**: concurrent sessions on unrelated tasks each default to their own gitignored `.worktrees/<slug>/` (`git worktree add .worktrees/<slug> -b <slug> main`) — own branch, own `pnpm install` (the shared store makes it cheap), own gate runs — so one session's half-done edits can't break another's tests. Never a random sibling folder. A solo session or a trivial docs-only slice may stay in the main checkout. Dev servers are NOT isolated by worktrees: each session takes distinct ports (server :3000, Vite :5173 — Vite auto-increments).
- **Landing + cleanup**: slices land one at a time in the main checkout — fetch, rebase the session branch onto the freshest main, fast-forward merge, push; if main moved or `.git/index.lock` is present another landing is in flight — wait and redo the rebase. A landed slice cleans up after itself: `git worktree remove .worktrees/<slug>` + `git branch -d <slug>`.
- **Shared record files**: root `CHANGELOG.md` (`## [Unreleased]` — append new bullets to their `###` group rather than reordering neighbors', and on rebase conflict keep both sides' bullets), `docs/`, `agents/`, `AGENTS.md`, and the API contract (`server/api/openapi.yaml` + the regenerated `web/src/contract/schema.ts`) are touched by nearly every slice. Keep edits minimal and anchored; never drop another slice's entry.

## Documentation schema and changelog

- **Docs are part of the change — and follow this schema.** Any change to behavior, the model, the API/CLI, or UX updates its documentation in the same pass. Structure and homes:
  - **Root:** `README.md` (scannable front door — one-sentence pitch, CI + license badges, `<picture>` dark/light screenshot or native Mermaid diagram, tested Docker quickstart first with a `curl` health probe, linked feature highlights, clients/integrations table, docs map, project status/maturity, Contributing/Security/License links — deep runbook prose and repo history stay out of README), `CONTRIBUTING.md` (setup, dev-condition build traps, tests/gates, commit convention, this changelog/docs ritual), `SECURITY.md` (private reporting channel — never invent a contact email; supported versions, scope, design boundaries), `AGENTS.md` (static guidance only — never append dated work history or changelog entries), and root `CHANGELOG.md` (Keep a Changelog — the real hand-maintained changelog, never a pointer page).
  - **`docs/` (person-facing only — internal notes, specs, and shipped or in-flight plan files never sit directly in `docs/`):**
    - `docs/README.md` — grouped front door (Getting started → Core concepts → Features → Machine surfaces and reference → Developers and operators) linking every feature page.
    - `docs/getting-started.md` — runnable first-run paths (Docker self-host + from-source), with ports, env defaults, and post-boot verification checked against code.
    - `docs/features/<feature>.md` — **one page per feature** named for what a user does or meets (not implementation layers). Opens with a 1–3 sentence intro + links to neighboring features, states contracts plainly, and says what is **not** built yet (`## Not there yet`).
    - `docs/feature-status.md` — **Today** vs **Designed** labels for every feature in short, scannable cells (summary + link to the feature page; never thousand-word cells of slice logs — move detail to its feature page first without dropping rulings).
    - Machine surfaces (`docs/cli.md`, `docs/api.md` — update when flags/routes/scopes change; `api.md` reflects the CI-gated OpenAPI doc), `docs/configuration.md` (env reference), `docs/troubleshooting.md` (problems + FAQ), `docs/philosophy.md` (explanation), `docs/developers/` (developer/operator runbooks).
  - **One home per ruling; preserve when moving:** a rule or limit lives in one canonical page; other pages link to it with at most one summary sentence. When restructuring or condensing, move rulings verbatim — never paraphrase away thresholds, error codes, limits, or constraints. Link labels name the target page (never retired filenames like `usage.md` or `ux.md`).
  - **Relative links + native Mermaid:** links use relative paths and GitHub heading anchors (verified by `scripts/check_docs_links.mjs`). Add fenced ` ```mermaid ` blocks (system context, request/sync flows, trust boundaries) where a picture replaces a dense paragraph — GitHub renders them natively with zero build tooling; verify every block parses before committing, keep them accurate to code, and never draw unbuilt features as shipped.
  - **In-flight proposals stay out of `docs/` root:** new plans live in gitignored `docs/.plans/YYYY-MM-DD-HHMM-<slug>/` and are deleted once shipped (recorded in `CHANGELOG.md` and `docs/`, with unbuilt leftovers parked in `.agents/parked-decisions.md`). Code, tests, docs, and changelog entries never Markdown-link to `.plans/` or `.audits/` — `check_docs_links.mjs` rejects those links.
- **The changelog is one root `CHANGELOG.md` following Keep a Changelog** (<https://keepachangelog.com/en/1.1.0/>):
  - **Write per change in `CHANGELOG.md` directly:** use the `changelog` skill. Add concise top-level `- ` bullets under `## [Unreleased]` grouped into `### Added` / `### Changed` / `### Deprecated` / `### Removed` / `### Fixed` / `### Security` subsections (omit empty subsections), describing user-visible impact in plain language. Never create per-change fragment files, `docs/changelog/` folders, generated month pages, `changelog:build`, or per-change `Verification:`/`Files:` sections. Routine proof stays in PRs/CI.
  - **At release (version tag / release commit):** promote the filled `## [Unreleased]` entries into `## [X.Y.Z] - YYYY-MM-DD` (real calendar date) and leave a fresh empty `## [Unreleased]` above it. Never rewrite or delete historical entries (the `## YYYY-MM` monthly sections below are condensed summaries of the retired fragment archive — full original detail lives in git history — never rewrite past version entries).
  - **Record boundaries:** project changes only (never private user data or personal workspace operations/names/ids/counts), facts stated directly (no internal plan/task numbers, no `.plans/` links, no narrative calendar dates inside the prose — the date lives on the version heading; version identifiers are data).
  - Before declaring a slice done and before committing `CHANGELOG.md` edits, `pnpm docs:check` (`node scripts/changelog.mjs && node scripts/check_docs_links.mjs`) must pass — CI runs the same gates on pull requests (plus a nightly main-head cron and manual dispatch; there is no per-push CI on `main`).
- **Screenshots:** UI screenshots in `docs/img/screenshots/` must match the current UI — recapture with `bash scripts/screenshots/run.sh` (boots a throwaway container on a separate port; `SONARLY_IMAGE` pins a tag, default `:nightly`) rather than shipping stale captures.

- **Detect before writing and before shared-state actions**: `git status --porcelain` + `git log --oneline -5` at session start (unfamiliar changes belong to someone else's in-flight task), `git worktree list` (a stale entry from a crashed session gets pruned once confirmed dead — never a live sibling), a present `.git/index.lock`, already-bound dev ports, `docker compose -f compose.yaml ps` for the live stack.
- **Handle**: never revert, delete, reformat, or commit files outside your task (per-file staging only — never `git add -A` / `git commit -a`); red tests in files you didn't touch are another session's in-flight work — report them, don't fix them; avoid stack-wide actions (image rebuilds, DB resets) without checking who else is using the environment; snapshot-commit your own verified states early — uncommitted work is one rebase away from gone. Detail: `agents/build-commands.md` (Concurrent sessions) + the `app-development/references/git-workflow.md` skill.

## Reference

- [Agent Quick Reference](agents/quick-reference.md)
- [Technology Stack](agents/technology-stack.md)
- [Project Structure](agents/project-structure.md)
- [Architecture](agents/architecture.md)
- [Development Conventions](agents/development-conventions.md)
- [Reusable UI Components](agents/ui-components.md)
- [Design Language](agents/design-language.md) (governing RosellRamos `design-system` law + Signal Archive identity: [docs/developers/design-language.md](docs/developers/design-language.md#governing-design-system-rosellramos))
- [Design Overrides Register](.agents/design-overrides.md) — documented deviations from the RosellRamos design system; deviations without an entry here are audit Criticals
- [Build and Development Commands](agents/build-commands.md)
- [User Settings & Preferences Storage](agents/user-settings.md)
- [Security Considerations](agents/security.md)
- [Skill References](agents/skills.md)
- [Development Skill](.agents/skills/sonarly-development) — architecture, coding conventions, development workflow (mandatory for code changes; see "Skills (mandatory)")
- [Operations Skill](.agents/skills/sonarly-operations) — deployment, health checks, logs, rollback, migrations, backups, monitoring, incident response, maintenance (mandatory for ops work)
- [Project Skills](.agents/skills) — Sonarly-scoped skills: development, operations, library operations, user management, playlists, server conventions
- [Project Documentation](docs/README.md) — user-facing docs index: philosophy, installation, usage, ux, configuration, deployment, troubleshooting, faq, smart playlists, API, DB schema, design language. `.audits/` is the designated drop zone for internal audit reports (RosellRamos design-system audits live there) — user docs never live there; transition-era records are in git history at the 2.0.0 tag. The OpenSubsonic behavioral contract lives with the adapter at `server/internal/modules/opensubsonic/QUIRKS.md`.

<!-- fleet-workflow:start -->
## Fleet application workflow

- Start by invoking `using-superpowers`; use relevant installed process skills, including Superpowers when available. For any coding, app, CI, release, refactor, or repo-work request also invoke `app-development`, which owns app-specific orchestration.
- Build from a lightweight outcome/assumptions/acceptance/slice contract and proceed through routine choices without approval gates. Use `prd-writer` only when a PRD itself is requested.
- For an existing-project audit or realignment, follow `app-development/references/realignment.md`: assess actual code, live UI, this file, architecture, component reuse, tests, docs, and operations before making incremental changes.
- For any UI work invoke `design-system`. Before creating a component, search `design-system/components/catalog.md` plus this project's primitive and feature inventories; reuse, compose, or extend a canonical component and register every genuinely new primitive. Keep UI style, accent, and light/dark/OLED mode independent.
- Preserve concurrent working-tree changes, use the project's real verification gates, and exercise the original scenario before claiming completion.
- After verified non-trivial debugging or discovery, invoke `self-learning`. Store project-only knowledge in this file or project skills and reusable knowledge in the owning user skill; include the passing check, failure pattern, and ruled-out dead end. Never store secrets or transient task logs.
- Learning updates to `AGENTS.md` and skill files may be committed and pushed automatically with a Conventional Commit after validation, using explicit paths only. Do not include any pre-existing or unrelated change; if the target is dirty, has no upstream, or validation fails, leave it local and report why.
- Keep this root file current with project architecture, structure, commands, required skills, component inventories, docs/changelog, Git safety, and operations. Run `app-development/scripts/audit_project_agents.py --write` after relevant structural changes and initialize new projects with `--init-missing`.
<!-- fleet-workflow:end -->
