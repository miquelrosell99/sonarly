# Sonarly UI Greenfield

A standalone greenfield implementation of Sonarly's **Media Library** UI, built on the `interface-design-library` skill LAW with **Signal Archive** identity from `../brand-identity/sonarly` (zero visual-law deviations) and structured per `app-development` feature-centric vertical slices. Built alongside — and without modifying — Sonarly's production `web/` app.

## Quick start

Requires Node 22+ and Chromium for Playwright (preinstalled on fleet hosts). System pnpm may be v9; run via `npx --yes pnpm@12.30.1`:

```bash
cd ui-greenfield
npx --yes pnpm@12.30.1 install
npx --yes pnpm@12.30.1 dev
```

Open <http://127.0.0.1:43131> (`SONARLY_UI_PORT` overrides the port).

URL parameters (mirrored by the pre-paint bootstrap and runtime resolver):
- `?theme=light|dark|oled` and `?accent=copper|monochrome|green|purple|blue` — preview identity combinations on any route.
- `?demo=worst-case` — dev-only hostile fixture dataset (diacritics, RTL, CJK, ZWJ emoji, long unbroken strings, literal XSS strings rendered as text data).

## Routes

- `/` — Home (Featured albums, Recently added, Most played tracks)
- `/albums` (URL-backed `q`, `genre`, `sort`, `view` grid/table), `/albums/:albumId`
- `/tracks` (`q`, `genre`, `favorites=1`, `sort`, `page` pagination, multi-select bulk bar)
- `/artists`, `/artists/:artistId`
- `/playlists` (create modal with inline validation), `/playlists/:playlistId` (add-tracks picker, remove with snackbar + Undo, confirmation delete)
- `/search` (`q` and `type` tab in URL, grouped results)
- `/settings/appearance` (theme segmented control + 5-swatch accent picker), `/settings/playback`, `/settings/library` (simulated scan with progress), `/settings/account` (profile form validation + reset confirmation)
- `/__design-bridge-fixture` — computed-behavior design bridge fixture used by Playwright

Keyboard shortcuts: `Ctrl/Cmd+K` opens the search & command palette (desktop auto-focus in search field, arrow keys + Enter to run, Escape to close). First Tab focuses the skip link.

## Structure and governance

- **Vertical slices:** `src/features/{library,playlists,player,command-palette,settings,shell}` own their pages, components, `domain/` rules/fixtures, `api/` TanStack Query adapters, and colocated tests/CSS. `src/App.tsx` is the thin provider/router composition root; `src/main.tsx` only mounts.
- **Shared layer:** `src/components/ui/kit/` holds the only business-agnostic primitive layer (React Aria sourced via shadcn `aria-vega`, absorbed into concrete PascalCase leaves with co-located CSS — no `index.ts` barrel). `src/lib/` holds technical adapters only (appearance resolver/writer/context, `cn`, grapheme-safe initials, generic hooks). `src/stores/playerStore.ts` is the global Zustand playback queue store.
- **Enforced boundaries:** `scripts/gates/check-module-boundaries.mjs` checks layer-bucket bans, feature context assignment, `shared -> features -> application` direction, `ALLOWED_CROSS` + `PUBLIC_LEAVES` cross-context edges, kit-leaf-only imports, foundation imports inside kit, and zero barrels — backed by `node:test` gate tests. Oxlint (`oxlint`) enforces no `any`, no non-null `!` assertions in production code, and hooks rules; `tsconfig.json` enables `noUncheckedIndexedAccess`.
- **Brand pipeline:** `scripts/build-brand.ts` (typed TS run via `tsx`, `sonarly-signal-archive-adapter@1`) reads the brand kit, cross-checks `tokens.css` against `palette.json`, and drives the skill's unmodified `build-tokens.mjs` (vendored under `scripts/idl/`) to emit `variables.css`, Dart theme, `parity_matrix.json`, swatch tokens, appearance metadata (`src/styles/generated/appearance-meta.ts`), pre-paint bootstrap, and `provenance.json`. Never edit generated files by hand.

Docs:
- [`AGENTS.md`](AGENTS.md) — quick reference, stack, structure, architecture, and commands
- [`docs/design-language.md`](docs/design-language.md) — composition axes, token pipeline, and surface registers
- [`.agents/design-overrides.md`](.agents/design-overrides.md) — registered identity decisions (rule deviations: 0)

## Verification commands

Run inside `ui-greenfield/` (use `npx --yes pnpm@12.30.1` for `pnpm` below):

- `pnpm test` — brand/cover/token freshness + structure gate tests + boundary gate + Oxlint + Vitest.
- `pnpm typecheck` — `tsc --noEmit` over `src`, `scripts/*.ts`, and configs (`noUncheckedIndexedAccess`).
- `pnpm lint` — Oxlint TypeScript/React rules.
- `pnpm test:e2e` — Playwright computed bridge and user-flow/environment suites (auto-starts Vite on 43131).
- `pnpm build` — brand/cover generation + typecheck + production Vite build.
- `pnpm run audit:design` — interface-design-library `audit.mjs` report into `artifacts/design-audit.md`.

Visual evidence lives in gitignored `artifacts/captures/` (skill `capture-ui.mjs` matrix plus `npx --yes tsx scripts/capture-states.ts` for overlay states).
