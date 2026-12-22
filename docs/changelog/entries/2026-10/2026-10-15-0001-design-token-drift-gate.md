### v3.1.2 — Internal

- **Design-token drift gate**: `web/scripts/token-drift.mjs` runs in CI and under `pnpm test` — raw radii, default Tailwind palette hues, arbitrary color/font-size class values, hardcoded canvas paint, unresolved CSS variables, px font-sizes, px border-radii, and color literals inside `var()` fallbacks all fail the build. Off-grid breakpoint exceptions self-check against `.agents/design-overrides.md`, so documented deviations can never silently outlive their register entry.
