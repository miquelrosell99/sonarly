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
