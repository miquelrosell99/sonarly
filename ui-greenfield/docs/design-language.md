# Sonarly UI Greenfield — Design Language

Authoritative governing law is the `interface-design-library` skill (RosellRamos). Brand IDENTITY comes from the Signal Archive brand kit at `brand-identity/sonarly` (set B). Deviations from LAW: **zero** — see [`.agents/design-overrides.md`](../.agents/design-overrides.md) for the registered identity decisions.

## Composition axes

| Axis | Selection | Why |
|---|---|---|
| Visual paradigm | **Minimal / Swiss (`minimal`)** | Clarity through reduction: whitespace, hairlines, disciplined grids, state-layer feedback. Artwork and typography carry the screen. |
| Application archetype | **Media Library** | Artwork-led browsing, collections, metadata, persistent playback — canonical App Shell A (`law/patterns.md`). |
| Interaction paradigms | **Direct manipulation** + **Information architecture** | Immediate transport, queue/playlist management, context menus, optimistic updates with Undo, `Ctrl/Cmd+K` command palette, search-first URL filters. |
| Accent | **Echo Copper** default + **Monochrome**, **Green**, **Purple**, **Blue** | Brand's single signal (`#9b541c` light / `#db8342` dark & OLED). Curated fleet hues, never a free color wheel. |
| Appearance | **Auto (system)** default; **Light / Dark / OLED** | Light warm paper `#eeece6`, Dark Archive Ink `#171513`, OLED pure `#000000` with warm `#150e07` surface steps. |

## Identity pipeline (one source, generated outputs)

```
brand-identity/sonarly (sets/B/palette.json + kit/B/tokens/tokens.css + kit/B/logo/*)
  ↓  scripts/build-brand.ts (adapter sonarly-signal-archive-adapter@1, cross-checks tokens.css vs palette.json)
skill's unmodified scripts/build-tokens.mjs (--palette signal-archive --stack b --default-accent copper)
  ↓
  • src/styles/generated/variables.css     (Material You role ladder, shape, elevation, motion, shadcn aliases)
  • src/styles/generated/fleet_theme.g.dart (cross-runtime Flutter theme from the same data)
  • src/styles/generated/parity_matrix.json (resolved role hex matrix per accent × mode)
  • src/styles/generated/accent-swatches.css (swatch custom properties + fixed --brand-mark-copper logo constant)
  • src/styles/generated/appearance-meta.ts       (validated accent IDs/names & defaults for the runtime seam)
  • index.html pre-paint bootstrap         (mirror of resolveAppearanceAttributes, parity-tested)
  • public/brand/*                         (sha256-verified brand logos/favicons)
  • src/styles/generated/provenance.json   (input/output sha256 provenance + 45 computed contrast checks)
```

`pnpm brand:check` fails on any drift or hand-edited generated file. `src/styles/app-tokens.css` holds the small set of `law/spec.md` §6–§7 token values the starter generator does not emit (headline rem sizes `1.75rem`/`2rem`, 2px/40px/48px spacing rungs, disabled opacity `0.38`, compact bottom-nav height `80px`, player bar height token).

## Surfaces & layout registers

- **App Shell A on ground**: 64px flat top bar on ground with bottom hairline; solid ground sidebar with 1px inline-end hairline, active row `surface-container-high` + ≤3px accent indicator bar; content sits directly on ground (no page container card); fixed bottom player bar on `surface` with top hairline.
- **Window size classes (`rulings.mjs` / `spec.md` §7)**:
  - Compact `<600px`: bottom navigation bar (`80px`) is the ONE primary nav component (no stacked bar+rail+drawer); dialogs morph into bottom sheets (`28px` top-only radius `--radius-sheet`, level-3 shadow, scrim token). Margins `16px` (`--spacing-4`).
  - Medium `600–839px`: `56px` navigation rail (`--sidebar-rail-width`) + topbar dock toggle opening the navigation sheet. Margins `24px` (`--spacing-6`).
  - Expanded+ `≥840px`: standard `240px` sidebar collapsible to `56px` rail via persistent outline dock toggle (`PanelLeft` icon family). Track tables hide secondary Artist/Album columns on compact rather than pushing row actions off-screen.
- **Cards & grids**: album covers on ground use `12px` (`--radius-input`) thumbs, hairline `outline-variant` border stepping to `outline` on hover, no scale, no shadow growth, `14px` weight-600 single-line title and `12px` muted metadata (`law/patterns.md` card grid). Grid gutters `8px` compact / `12px` tablet / `16px` desktop (`spec.md` §6). `Card` panels are for discrete grouped objects (settings groups, playlist cards): `20px` radius, surface + hairline + level-1 shadow at rest.
- **Buttons**: pill `--radius-button-lg`/`sm` (`9999px`), at-least-a-square `min-width`, icon-only buttons circular (`--radius-full`), `40dp` common height (`2.5rem`), invisible `48px` touch floor overlay on fine pointers and real `≥48px` boxes on coarse pointers. Modal footers wear `primary` (or solid `danger` for destructive confirms) + `outline` cancel; quiet tertiary actions (`Reset`, `Clear`) use `ghost`. Persistent panel toggle wears `outline` with `PanelLeft` dock icon.
- **Inputs**: underline register default (`spec.md` §8) with 2px accent underline + accent label on focus and `outline-style: none` on the bare input; boxed variant reserved for compact toolbar fields; search uses borderless `surface-container` fill with relocated focus ring on the wrapper (`constitution.md` focus-ring relocation ruling).
- **Motion & loading**: M3 tokens `--motion-short` (`150ms`) / `medium` (`250ms`) / `long` (`400ms`) with explicit property lists (never `transition: all`), `transform`/`opacity` animations only. Command palette uses fast opacity-only fade (`short`) per high-frequency keyboard rule; reduced motion keeps brief opacity crossfades and drops spatial transforms. Skeletons delay `300ms`, match final card/row/detail geometry, are decorative `aria-hidden` with a separate `role="status"` text announcement, and pulse via opacity only.
- **Feedback**: reversible actions (remove from queue/playlist, bulk add) produce a single coalesced snackbar with **Undo**; irreversible deletes use kit `ConfirmationModal` naming the object and impact. Toast viewport carries `data-react-aria-top-layer` so React Aria's modal background-inert pass spares it (`spec.md` §7 floating-above-modal obligations), and dismissing a focused toast restores focus into the open dialog.
- **Typography**: Stack B — Bricolage Grotesque (`--font-family-base`) for chrome and display, IBM Plex Mono (`--font-family-mono`) with `tabular-nums` for durations, timecodes, track indices, counters, and shortcut hints. No serif in chrome, no decorative eyebrows above `h1` page titles, no emojis in chrome.

## Rejected alternatives (deliberately not in this build)

- Ambient artwork-tinted background washes, glassmorphism, decorative gradients, cover hover scaling — all conflict with zero-noise/hover law and would require registered deviations.
- Boutique-hifi `luxury` serif/Didot display and Teenage Engineering parameter-rack chrome — compete with artwork and the single accent.
- Horizontal-scrolling mobile track tables hiding duration/actions off-screen — secondary columns collapse on compact instead.
