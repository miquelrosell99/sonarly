# Sonarly UI Greenfield

Standalone greenfield Media Library SPA built 100% on the `interface-design-library` skill LAW (`minimal` paradigm, App Shell A, React Aria Components + shadcn `--base aria` normalized into one kit).

- **Governing law and visual decisions:** `~/.agents/skills/interface-design-library` (`SKILL.md`, `law/spec.md`, `law/constitution.md`, `law/web-behavior.md`, `law/patterns.md`, `components/`).
- **Visual identity language:** [`docs/design-language.md`](docs/design-language.md)
- **Design-overrides / identity register:** [`.agents/design-overrides.md`](.agents/design-overrides.md) — holds the registered identity decisions; rule deviations are zero. Add any future rule deviation here in the same pass before coding it.

## Commands (run from `ui-greenfield/`)

Use `npx --yes pnpm@12.30.1` if system pnpm is not v12:

- `pnpm brand` / `pnpm brand:check` — regenerate or verify brand adapter outputs (tokens, Dart, parity matrix, provenance, bootstrap, brand logos) and sleeve artwork.
- `pnpm dev` — Vite dev server on `http://127.0.0.1:43131` (`SONARLY_UI_PORT` overrides).
- `pnpm build` — brand generation + `tsc --noEmit` + `vite build`.
- `pnpm test` — brand/cover freshness checks + Vitest unit and bootstrap parity tests.
- `pnpm test:e2e` — Playwright computed bridge fixture and full user-flow/reflow/contrast tests.
- `pnpm audit:design` — runs the skill's `scripts/idl/audit.mjs` against this package and writes `artifacts/design-audit.md`.
- `node scripts/capture-states.mjs` — captures interactive overlay/feedback states into `artifacts/captures/` (dev server on 43131 required).
- Stack audit: `node ~/.agents/skills/app-development/scripts/stack.mjs audit .`

## Hard rules here

1. `src/styles/generated/*` and `src/generated/appearance-meta.ts` are GENERATED outputs — never hand-edit them or `index.html`'s bootstrap block. Change `scripts/build-brand.mjs` or the brand kit and run `pnpm brand`.
2. Only React Aria Components behavior, sourced via shadcn `--base aria` (`aria-vega`) and absorbed/normalized into `src/components/ui/kit/`. Features import from `@/components/ui/kit` only — never import `react-aria-components`, `lucide-react`, or shadcn directly in features.
3. No Radix, Base UI, raw hex/rgb colors in component CSS/TSX, `rounded-*` Tailwind default scale, `shadow-sm..2xl`, `transition-all`, `outline: none` (use `outline-style: none` only on underline inputs/search inner inputs whose wrapper/underline IS the focus indicator), or `window.confirm/alert/prompt`.
4. Only `src/features/appearance/appearance.ts` writes `dataset.theme` / `dataset.accent` at runtime; `index.html` pre-paint bootstrap is its mirror guarded by the parity test.
