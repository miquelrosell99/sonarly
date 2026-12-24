# Sonarly UI Greenfield

A standalone, greenfield React implementation of Sonarly's **Media Library** UI, built 100% on the `interface-design-library` skill (RosellRamos) LAW with **Signal Archive** identity from `../brand-identity/sonarly` and **zero unregistered rule deviations**.

Built alongside — and without modifying — Sonarly's production `web/` app.

## Quick start

Requires Node 22+ and Chromium for Playwright (already cached on this workstation). System `pnpm` may be v9; run via `npx --yes pnpm@12.30.1` (the pinned `packageManager`):

```bash
cd ui-greenfield
npx --yes pnpm@12.30.1 install
npx --yes pnpm@12.30.1 dev
```

Open <http://127.0.0.1:43131> (override port with `SONARLY_UI_PORT`).

Useful URL parameters (mirrored by the pre-paint bootstrap and runtime resolver):
- `?theme=light|dark|oled` and `?accent=copper|monochrome|green|purple|blue` — preview identity combinations on any route.
- `?demo=worst-case` — dev-only hostile fixture dataset (diacritics, RTL, CJK, ZWJ emoji, long unbroken strings, literal XSS strings rendered as data).

## Routes

- `/` — Home (Featured albums, Recently added, Most played tracks)
- `/albums` (URL-backed `q`, `genre`, `sort`, `view` grid/table), `/albums/:albumId`
- `/tracks` (`q`, `genre`, `favorites=1`, `sort`, `page` pagination, multi-select bulk bar)
- `/artists`, `/artists/:artistId`
- `/playlists` (create modal with inline validation), `/playlists/:playlistId` (add-tracks picker, remove with snackbar + Undo, confirmation delete)
- `/search` (`q` and `type` tab in URL, grouped results)
- `/settings/appearance` (theme segmented control + 5-swatch accent picker), `/settings/playback`, `/settings/library` (simulated scan with progress), `/settings/account` (profile form validation + reset confirmation)
- `/__design-bridge-fixture` — computed-behavior design bridge fixture used by Playwright

Keyboard shortcuts: `Ctrl/Cmd+K` opens the search & command palette (desktop auto-focus in search field, arrow keys + Enter to run, Escape to close). First Tab on any page focuses the skip link.

## Architecture & governance

- **Kit:** `src/components/ui/kit/` is the only public component layer (React Aria Components sourced from shadcn `--base aria` `aria-vega`, normalized to generated tokens; Lucide icons only via kit `Icon`). Features import only the kit.
- **Tokens:** `scripts/build-brand.mjs` (versioned adapter `sonarly-signal-archive-adapter@1`) reads the brand kit, cross-checks `tokens.css` against `palette.json`, and drives the skill's unmodified `build-tokens.mjs` (vendored under `scripts/idl/` at skill v2.1.0) to emit `variables.css`, Dart theme, `parity_matrix.json`, swatch tokens, appearance metadata, pre-paint bootstrap, and `provenance.json`. Never edit generated files by hand.
- **Data:** TanStack Query in `src/api/` owns catalog, playlists, favorites, and profile server-style state with optimistic mutations and rollback; Zustand in `src/stores/` owns cross-cutting playback queue/transport state. Pure types/formatters live in `src/domain/`.
- **Appearance:** single runtime writer in `src/features/appearance/appearance.ts`; `index.html` pre-paint bootstrap is verified equal across a 110-case matrix by `appearance.test.ts`.

Docs:
- [`AGENTS.md`](AGENTS.md) — contributor/agent rules and commands
- [`docs/design-language.md`](docs/design-language.md) — composition axes, token pipeline, and surface registers
- [`.agents/design-overrides.md`](.agents/design-overrides.md) — registered identity decisions (rule deviations: 0)

## Verification commands

```bash
npx --yes pnpm@12.30.1 build                 # brand + covers generation, tsc --noEmit, vite build
npx --yes pnpm@12.30.1 test                  # brand/cover/token freshness + Vitest unit & parity tests
npx --yes pnpm@12.30.1 tokens:check          # skill build-tokens.mjs --check
npx --yes pnpm@12.30.1 exec playwright test  # 14 browser specs (bridge computed, flows, reflow, touch, RTL, worst-case)
npx --yes pnpm@12.30.1 run audit:design      # skill audit.mjs -> artifacts/design-audit.md
node ~/.agents/skills/app-development/scripts/stack.mjs audit .
```

Visual evidence lives in `artifacts/captures/` (canonical viewport matrix via skill `scripts/idl/capture-ui.mjs` + overlay/state captures via `node scripts/capture-states.mjs`).
