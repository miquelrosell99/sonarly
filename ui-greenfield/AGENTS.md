# Sonarly UI Greenfield

Standalone greenfield Media Library SPA built on `interface-design-library` LAW (Signal Archive identity) and `app-development` feature-centric codebase structure. Self-contained package: not part of Sonarly's production `web/` build or Docker image.

## Agent Quick Reference

- Technology: React 19.3.1, Vite 8.4.6, TypeScript 7.1.2, Tailwind CSS 4.3.5, React Aria Components 1.23.0, TanStack Query, Zustand, Oxlint.
- Package manager: `pnpm` 12.30.1 (`packageManager` field; use `npx --yes pnpm@12.30.1` if host pnpm is older).
- Key directories: `src/components/ui/kit/`, `src/features/`, `src/lib/`, `src/stores/`, `src/styles/`, `scripts/`.
- Test command: `npx --yes pnpm@12.30.1 test` (freshness + gates + lint + Vitest).
- Gate commands: `npx --yes pnpm@12.30.1 test:gates`, `npx --yes pnpm@12.30.1 lint`, `npx --yes pnpm@12.30.1 typecheck`.
- Browser tests: `npx --yes pnpm@12.30.1 test:e2e` (Playwright auto-starts Vite on port 43131 unless already running).
- Database: none — in-memory simulated repository behind TanStack Query (see `src/features/*/api/`); Zustand holds playback queue state.

## Technology Stack

Exact-pinned in `package.json` with regenerated `pnpm-lock.yaml`, resolved from live latest-stable channels via `app-development` `scripts/stack.mjs`:
- Runtime: react 19.3.1, react-dom 19.3.1, react-aria-components 1.23.0, react-router-dom 7.18.8, @tanstack/react-query 5.108.9, zustand 5.1.1, lucide-react 1.96.0.
- Styling: tailwindcss 4.3.5 + @tailwindcss/vite, class-variance-authority, tailwind-merge, clsx.
- Tooling: typescript 7.1.2, vite 8.4.6, vitest 5.1.2, @playwright/test 1.66.1, oxlint 1.99.0, tsx 4.23.16, shadcn 4.24.1 (CLI source only, `aria-vega` style).

## Project Structure

```text
src/
├── main.tsx                    # mount + #root null guard only
├── App.tsx                     # thin provider/router composition root (Vite — no src/app/)
├── components/ui/kit/          # business-agnostic primitives + co-located CSS/tests; NO index.ts barrel
├── lib/                        # shared technical adapters only (appearance seam/context, cn, initials, hooks)
├── stores/                     # global Zustand client state (playerStore — shared by 4+ features)
├── styles/                     # generated tokens + token extensions + global entry (index.css, page-layout.css)
├── test/                       # vitest setup and test-only bridge fixture route
└── features/<capability>/
    ├── api/                    # TanStack Query hooks + feature-local repository state (optional)
    ├── components/             # feature UI leaves (optional)
    ├── domain/                 # pure types, rules, fixtures — no React/RAC/DOM imports (optional)
    └── <FeatureName>Page.tsx   # page leaves imported directly by App.tsx router
```

File naming: component files use PascalCase matching the primary export (`TrackTable.tsx` → `TrackTable`); non-component TypeScript modules use camelCase (`catalogQueries.ts`, `playerStore.ts`) — matching `app-development` `feature-structure.md` and Sonarly `web/`.

Scripts layout:
- `scripts/*.ts` — typed Node scripts (`build-brand.ts`, `build-covers.ts`, `run-skill-audit.ts`, `capture-states.ts`) run via `tsx`, parsing flags with `node:util` `parseArgs`.
- `scripts/appearance-bootstrap.txt` — inline pre-paint bootstrap template substituted into `index.html` by `build-brand.ts`.
- `scripts/gates/*.mjs` — dependency-free plain-Node gates and `node:test` suites (`pnpm test:gates`).
- `scripts/idl/` — byte-identical vendored copies of `interface-design-library` `build-tokens.mjs` + data/dart template, `audit.mjs`, `capture-ui.mjs` (never edit vendored copies).

## Architecture

- Feature-centric vertical slices under `src/features/`: capabilities are `library` (catalog domain, catalog/favorites queries, Home/Albums/Tracks/Artists/Search pages and shared collection leaves), `playlists` (playlist domain/queries/dialogs/pages), `player` (`PlayerBar` + queue state UI), `command-palette` (cross-feature search/commands orchestration), `settings` (profile queries and settings pages), `shell` (topbar/sidebar/bottom-nav chrome).
- Dependency direction is `shared -> features -> application` and is enforced by tooling (`scripts/gates/check-module-boundaries.mjs` + Oxlint), never code review alone. Shared folders (`lib/`, `components/`, `stores/`, `styles/`, `test/`) never import features at runtime; only `import type` domain contracts from `PUBLIC_LEAVES` are allowed (e.g. `stores/playerStore.ts` importing `Track`). Only `src/App.tsx` and `src/main.tsx` compose arbitrary features directly.
- Cross-context feature imports require both an `ALLOWED_CROSS` context pair (`MODULES`: `playback` = library+player, `curation` = playlists, `system` = settings+shell+command-palette) and an explicit `PUBLIC_LEAVES` entry in `scripts/gates/check-module-boundaries.mjs`. Keep `PUBLIC_LEAVES` free of unused entries (gate tests enforce this).
- The only UI primitive layer is `src/components/ui/kit/`; only files inside it import `react-aria-components`/`lucide-react`. `RouterProvider` lives in `kit/RouterProvider.tsx` so composition root also uses kit.
- Import concrete public leaf modules only. `index.ts` barrels anywhere in `src/` and directory-index imports are forbidden by the gate (kit included).
- Tests, styles, schemas, and fixtures colocate with their owning feature or module (`*.test.ts(x)` next to module or in top-level `tests/` for Playwright E2E).
- Data/state ownership: TanStack Query owns server-style cache in each feature's `api/` module (optimistic mutations roll back on error; query keys are feature-scoped factories so features never invalidate each other's caches); Zustand `src/stores/playerStore.ts` owns cross-feature playback queue/transport state; local `useState` for view-local drafts.

## Development Conventions

> Generic rules live in skills: codebase layout/boundaries/versions/testing in `app-development`; React state/forms/routing mechanics in `react-app-development`; tokens/visual/component law in `interface-design-library`. Only project-specific rules are listed below.

- Brand pipeline: `scripts/build-brand.ts` (`sonarly-signal-archive-adapter@1`) + `scripts/build-covers.ts` produce all generated outputs. Never edit `src/styles/generated/**` (including `appearance-meta.ts`), or `index.html`'s bootstrap block — edit `build-brand.ts` or the brand kit and run `pnpm brand`.
- Design identity & deviations: recorded in [`.agents/design-overrides.md`](.agents/design-overrides.md); rule deviations from `interface-design-library` LAW are **0**. Visual language: [`docs/design-language.md`](docs/design-language.md).
- Appearance seam: the ONE runtime writer of `data-theme`/`data-accent` is `src/lib/appearance.ts` (`applyAppearanceAttributes`); `src/lib/appearanceContext.tsx` routes all state changes through it and `index.html`'s pre-paint template is checked by the parity matrix test.
- TypeScript: `noUncheckedIndexedAccess` and `noUnusedLocals`/`noUnusedParameters` stay enabled. No `any` or non-null `!` assertions in production code (`pnpm lint` enforces; tests exempt only for `!` in fixture assertions).
- URL preview query params for visual QA: `?theme=light|dark|oled`, `?accent=copper|monochrome|green|purple|blue`, and dev-only `?demo=worst-case`.

## Build and Development Commands

All from `ui-greenfield/` (`pnpm` below means `npx --yes pnpm@12.30.1` when host pnpm is v9):

- `pnpm dev` — generate brand/covers and start Vite on `http://127.0.0.1:43131` (`SONARLY_UI_PORT` overrides).
- `pnpm build` — brand/cover generation + `tsc --noEmit` + `vite build`.
- `pnpm test` — brand/cover/token freshness + `test:gates` + `lint` + Vitest.
- `pnpm test:gates` — `node --test scripts/gates/*.test.mjs` + `check-module-boundaries.mjs`.
- `pnpm lint` / `pnpm typecheck` — Oxlint / strict TypeScript check.
- `pnpm brand` / `pnpm brand:check` — regenerate or verify brand adapter and cover outputs.
- `pnpm test:e2e` — Playwright bridge computed-behavior, workflow, reflow, touch, RTL, and worst-case specs.
- `pnpm audit:design` — run skill `audit.mjs` (written to `artifacts/design-audit.md`).
- `npx --yes tsx scripts/capture-states.ts` — capture interactive overlay/feedback screenshots (needs a running server on `baseUrl`, default port 43131).

## Security Considerations

- No secrets or host-specific `.env` committed (`.env*` gitignored except `.env.example`). No machine-specific absolute paths in docs/code.
- Fixture data is content data: never render catalog strings with `dangerouslySetInnerHTML`. Worst-case XSS-like strings must render literally and are verified by Playwright. Hostile test fixtures use reserved `example.com` domains and are gated behind `import.meta.env.DEV` + `?demo=worst-case` so production behavior ignores them.

## Skill References

- `app-development` — codebase organizer, vertical-slice modularity, TypeScript conventions, testing discipline, live version resolution, AGENTS hygiene.
- `interface-design-library` — visual LAW/IDENTITY/MACHINERY, React Aria kit bridge, brand token generator, visual QA and critique.
- `react-app-development` — React feature/state/data mechanics, TanStack Query ownership, owned kit rules.
- `sonarly-development` — Sonarly product/domain context for features adapted from the main app.
