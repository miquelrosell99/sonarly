# Sonarly Design Language

The Sonarly web UI implements the **Signal Archive** brand identity (adopted 2026-10-07; guidelines and assets in `brand-identity/sonarly/kit/B/`). The visual direction: a warm archival paper surface and an Archive Ink dark room, one Echo Copper signal, and a catalogue's typographic discipline. Dark modes stay near-black so album art remains the hero.

## Subject and audience

- **Product:** Sonarly — self-hosted music server and player.
- **Audience:** People who curate their own digital music libraries and want them to feel like a paid streaming service.
- **Single job of the UI:** Present the user's collection as an immersive, personal catalog where playback feels immediate.

## Aesthetic recipe

| Reference | Share | Why |
|---|---|---|
| `archival-catalogue` | 50% | Warm paper, ruled lines, ink typography, one stamp of colour — the collection as an index. |
| `luxury-industrial-minimalism` | 30% | Refined dark surfaces, precise spacing, premium finishes. |
| `editorial-software` | 20% | Content as interface; large cover art, clear hierarchy, calm reading. |

The warm ground is specific to music apps: the user's album artwork is the actual content, and a quiet stage — paper by day, ink by night — makes that artwork pop without turning the product into a boutique-hifi pastiche.

## Governing design system (RosellRamos)

RosellRamos `design-system` is the governing design law for the web UI; **Signal Archive is its IDENTITY layer** (palette, Echo Copper default accent, Bricolage Grotesque + IBM Plex Mono, brand mark, and the ambient dominant-color wash).

- **Mandatory skill invocation:** any change to web components, layouts, grids, styles, tokens, or UX flows invokes `design-system` alongside `sonarly-development` (and `react-app-development` for implementation mechanics where needed). `ui-ux-audit` runs live-probe audits and, when asked, fixes — it flags deviations but never adjudicates design-system law itself; pair it with `design-system` for audits and audit-driven fixes.
- **Precedence:** `design-system` LAW applies in full unless a deliberate deviation is registered in `.agents/design-overrides.md`. Identity decisions and documented deviations in that register are binding (for example, the Sonarly card-grid recipe below and the `480 / 768 / 1024 / 1440` breakpoints override fleet defaults). Never introduce an unregistered deviation in code: add or update the register entry in the same pass — undocumented deviations are audit Criticals.
- **Component sourcing:** compose from the owned kit in `web/src/components/ui/kit/` (inventory in `agents/ui-components.md`) and reusable feature components in `features/entities/`, `features/library-view/`, `features/shell/`, and `features/edit-entity/`. Only files inside `components/ui/kit/` import React Aria Components or Lucide; every other layer imports kit leaves directly. New primitives belong in `kit/` (React Aria + CVA + generated tokens) or a feature folder when domain-owned — never a parallel catalog or an ad-hoc clone of an existing primitive. Interactive controls ship hover (state layer only), focus-visible, pressed, disabled, and loading (`aria-busy`) states; no `window.confirm`/`alert`/`prompt`.
- **Grid & layout rules:**
  - Responsive breakpoints come from generated `web/src/styles/generated/tailwind-theme.css` (`--breakpoint-sm` 480, `--breakpoint-md` 768, `--breakpoint-lg` 1024, `--breakpoint-xl` 1440; Tailwind v4 CSS-first theme, no `tailwind.config.js`). Off-grid `min-[...]` variants are forbidden outside the finite registered set (`min-[640px]`, `min-[1280px]`, `min-[420px]` in their registered owner files, enforced by `token-drift` rule 12). Follow `design-system` window-size-class adaptability and canonical layouts (list-detail, supporting pane, feed); no horizontal scroll outside intentional data tables.
  - Library card grids compose through `LibraryView` / `LibraryGrid` (kit `CollectionGrid`) and the `Card` component so hover/focus actions and link behavior stay uniform. Grid gaps and page margins come from the spacing scale (8px baseline, 4px half-step for fine in-component gaps) with consistent gutters within a surface and across sibling surfaces — no arbitrary pixel spacing or raw hex/radius values.
  - Card item anatomy follows the registered Sonarly recipe (`.agents/design-overrides.md` → "Card grid-item recipe"): `rounded-card` (20px) cover art, cover-only `scale-105` hover zoom (never the card frame, never a shadow), `bg-surface` hover fill, and 14px (`text-sm`) metadata, with the registered hover scrim over cover art.
- **Verification before done:** `pnpm --filter @sonarly/web token-drift` must pass (zero baseline). The gate also runs automatically inside `pnpm test` (`web/scripts/token-drift.test.mjs`), in `ci.yml`, and in `publish-docker.yml`'s per-push thin gate on `main` — it enforces the token/role namespace plus LAW statics: canonical `--elevation-0..5` values and `boxShadow` token mapping, no raw Tailwind `shadow-sm..2xl`/arbitrary shadows or hover shadow growth, law radius tokens and no `rounded-[...]`, Tailwind `rgb(from var(...))` vs `hsl(var(...))` variable-format matching (prevents silent label-color fallback), `shadow-card` on canonical static cards, no self-hover `hover:scale-*` or accent `hover:bg-primary` fills, sub-48px min-size and coarse-44px touch regressions (and the 48px `.hit-area` / `.touch-48` / catalog `after:h-12` overlays, plus 44px `h/w` classes on `<button>` tags), no bare `confirm/alert/prompt`, kit-only foundation imports (no React Aria or Lucide imports outside `components/ui/kit/`, no MUI/Ant/Chakra imports), and one runtime appearance writer backed by the bootstrap parity test. When catalog components or the shadcn bridge change, run the bridge fixture (`pnpm --filter @sonarly/web test:e2e` with the dev server up, `PLAYWRIGHT_BASE_URL` if not :5173) — CI runs it on every pull request, nightly main head, and manual dispatch via `ci.yml`'s `design-bridge-e2e` job (computed button contrast, popover 4px radius, level-3 dialog elevation, scrim, focus ring, loading, disabled). Judge visual changes on real screenshots of the running app at **1440 / 768 / 390** widths (per `design-system` visual QA; both light and dark themes when the surface changes color or elevation), attaching captures to the report or stating the Limitations blocker — never claim visual verification without captures.

## Color tokens

Semantic CSS custom properties in HSL, named as canonical Material You roles (`--md-sys-color-*`, RosellRamos design system law/spec.md §2; single-track migration ruling 2026-10-19). All components use these tokens (or the Tailwind utilities mapped to them), not raw hex values.

| Token | Light | Dark | OLED | Usage |
|---|---|---|---|---|
| `--md-sys-color-background` | `#EEECE6` | `#171513` | `#000000` | App background (archival paper / archive ink) |
| `--md-sys-color-surface` | `#FFFFFF` | `#322920` | `#17130E`-ish | Cards, panels, dialog overlays (persistent chrome — sidebar, top bar, player bar — sits on the ground |
| `--md-sys-color-surface-container-high` | `#E4E2DC` | `#493F35` | warmer step | Hover states (the app's one step-up surface) |
| `--md-sys-color-outline` / `-outline-variant` | `#CFCBC1` | `#5D534A` | warmer step | Borders, dividers (one rule register, both roles) |
| `--md-sys-color-on-surface` | `#231A11` | `#F4F3F1` | near-white | Primary text |
| `--md-sys-color-on-surface-variant` | `#5D534A` | `#D7D3CF` | muted step | Muted/caption text |
| `--md-sys-color-primary` | `#9B541C` | `#DB8342` | `#DB8342` | Active links, play buttons, focus rings. Default accent is Echo Copper (see Configurable accent). Labels on primary use `--md-sys-color-on-primary`, bound to the background role (the ground-colored-label contract) |
| `--md-sys-color-on-primary` | = background | = background | = background | Text/icons on accent fills |

Legacy mapping (pre-2026-10-19 names, for git-history archaeology): `--bg-primary` → `--md-sys-color-background`, `--surface` → `--md-sys-color-surface`, `--surface-hover` → `--md-sys-color-surface-container-high`, `--rule` → `--md-sys-color-outline(-variant)`, `--fg-primary` → `--md-sys-color-on-surface`, `--fg-secondary`/`--muted` → `--md-sys-color-on-surface-variant`, `--accent` → `--md-sys-color-primary`, `--danger` → `--md-sys-color-error`.

Semantic palette (lightness set so 14px text meets WCAG AA on surfaces; verified in `web/src/theme-contrast.test.ts`):

| Token | Light | Dark/OLED | Usage |
|---|---|---|---|
| `--md-sys-color-error` | `#B4312B` | `#FE8477` | Errors, destructive actions |
| `--md-sys-color-success` | `#08795E` | `#3FC6A0` | Confirmations |
| `--md-sys-color-warning` | `#895D06` | `#C9AA37` | Cautions |
| `--md-sys-color-info` | `#196AAF` | `#66B2FD` | Informational |

Data (chart) palette, consumed by the statistics pages via `var(--chart-1)`…`var(--chart-10)` (unchanged by the brand — dataviz hues stay distinguishable):

| Token | Light | Dark/OLED |
|---|---|---|
| `--chart-1` | `#257EFF` | `#257EFF` |
| `--chart-2` | `#10B77F` | `#1FC68F` |
| `--chart-3` | `#F59F0A` | `#FFAC17` |
| `--chart-4` | `#8C40D9` | `#A667E4` |
| `--chart-5` | `#1AC9F4` | `#1FCEF9` |
| `--chart-6` | `#EF4343` | `#F05B5B` |
| `--chart-7` | `#F54799` | `#F754A6` |
| `--chart-8` | `#21C45D` | `#2ED16A` |
| `--chart-9` | `#FF7415` | `#FF8122` |
| `--chart-10` | `#4799EB` | `#54F7FF` |

### Configurable accent

The default accent is **Echo Copper** — the brand's single signal (superseding the launch-day monochrome default). Settings → Appearance offers the RosellRamos-curated five(commit `65b154d`): the brand accent plus **Monochrome** (the seed follows `--md-sys-color-on-surface`) and three curated hues.

| Accent | Token | Sample |
|---|---|---|
| Copper | `--accent-copper` → `[data-accent='copper']` | `#9B541C` (light) / `#DB8342` (dark) |
| Green | `--accent-green` → `[data-accent='green']` | `#21C45D` |
| Purple | `--accent-purple` → `[data-accent='purple']` | `#8C40D9` |
| Blue | `--accent-blue` → `[data-accent='blue']` | `#0066FF` |
| Monochrome | follows `--md-sys-color-on-surface` | — |

Users can override the accent through Settings → Appearance. Always test a custom accent against all three modes.

## Typography

Loaded from Google Fonts (`web/index.html`); the brand uses exactly two faces:

| Role | Typeface | Weights | Usage |
|---|---|---|---|
| Display / headings | **Bricolage Grotesque** | 600 (variable opsz) | Page titles, section headers, player track title, logo wordmark |
| Body / UI | **Bricolage Grotesque** | 400, 500 | Labels, buttons, lists, captions |
| Data / times | **IBM Plex Mono** | 400, 500 | Durations, counters, timestamps, catalogue metadata |

Tailwind classes: `font-display`, `font-sans`, `font-mono`. Bricolage's `opsz` axis is requested as a range (`10..96`), so browsers pick the right optical size automatically; headings track slightly tight (`tracking-tight`), echoing the wordmark.

## Signature element

**Adaptive chrome from album art.** The player bar and home hero subtly tint using a muted dominant color sampled from the currently playing or featured album's cover art. A thin gradient line above the player bar and a soft background wash shift to match the artwork.

Why:
- Specific to a music player (not a generic dashboard).
- Makes the interface feel alive and personal.
- Sits naturally on both brand grounds without fighting the copper signal.

Implementation: `web/src/hooks/useDominantColor.ts` samples cover art via an offscreen canvas, mutes saturation, and returns an `hsl()` color that is applied through CSS custom properties (`--now-playing-color`).

## Layout principles

- **Full-height shell.** Top bar, sidebar, and player bar frame a scrollable main area.
- **Navigation recedes.** Sidebar uses muted text and a thin accent indicator for the active item.
- **Content breathes.** Generous padding, tokenized corner radii, and hairline rules. Static cards carry the M3 level-1 `shadow-card` (`--elevation-1`) at rest and never grow shadow on hover; menus/popovers ride level-2 `shadow-popover` (`--elevation-2`); dialogs, drawers, and toasts ride level-3 `shadow-modal` (`--elevation-3`). Shape tokens: card `20px`, dialog `16px`, bottom sheet `28px` (top-only), input `12px`, item `8px`, menu/popover `4px` (`rounded-popover`, M3 menu ruling), buttons `9999px`.
- **Player bar is persistent.** Full-width progress scrubber, album thumbnail, centered transport controls, volume on the right.

## Components

### Buttons

- **Primary:** the kit `Button` (`web/src/components/ui/kit/Button.tsx`) — corner-full radius (`rounded-button` token, 9999px), `bg-primary` accent fill, `text-primary-foreground` label.
- **Register:** a borderless weight ladder: no visible border on any variant — accent fill > neutral fills > ghost > soft-danger wash. Danger rests on the translucent `error-soft` wash with error text and escalates to the solid error fill on hover. An invisible 48px hit-area overlay rides every button (the M3 touch floor without stretching compact rows). Isolated raw compact controls reuse the `.hit-area` utility; adjacent toggles and reorder controls use actual 48px boxes on coarse pointers so their targets never overlap.

### Cards

- Card frame uses `rounded-card` (20px) with `shadow-card` (M3 level-1 shadow at rest, never growing on hover).
- Touch card actions on `pointer: coarse`: the inline 5-star `StarRating` row is hidden on `Card` overlays (five 48px targets cannot fit a narrow phone card without overlap); touch cards show the 48px `FavoriteButton` and rating is available in the detail header and menus. Compact raw buttons use `.hit-area` (48px overlay) or `.touch-48` (48×48px coarse box); adjacent toggles/transport buttons use real 48px boxes.
- Rounded-card (20px) cover art with a cover-only hover zoom (`group-hover/card:scale-105`, registered card-recipe deviation from the fleet 12px/no-scale item recipe) and overlay.
- Play button appears on hover; favorite and rating in the top corners.
- Title in semibold primary; artist/year in secondary.

### Inputs

- **Underline register is the default**: transparent, no box, straight bottom hairline at rest; focus paints a 2px accent underline — the underline is the focus indicator (no focus ring on fields).
- **Boxed variant** (`variant="boxed"`) is reserved for dense toolbar rows (search) and compact in-row edits — the TopBar search box, comboboxes, filter panel, and inline rename/edit fields.
- **Checkbox** (`components/ui/kit/Checkbox.tsx`): RAC `CheckboxField` + `CheckboxButton` with token border/surface and selected primary fill; supports `isIndeterminate` and label/description anatomy. `Switch` (`kit/Switch.tsx`) is reserved for immediate on/off booleans, while staged settings forms use `Checkbox`.
- **Segmented controls**: active segments use `primary-container` + `on-primary-container` (selected-container register) inside a borderless connected track (`rounded-input p-1` with `rounded-item` inner buttons), not solid accent boxes. `CreatePlaylistModal`'s `Playlist type` follows this register; `SearchResults` uses direct `<Link>` type navigation (`aria-current="page"`) with per-category counts (50-result cap shown as `N+`).

### Interaction conventions

- Hover-only overlays (card actions, row play buttons) must also carry `group-focus-within/...:opacity-100` and the `.hover-reveal` utility, which forces visibility on touch devices (`@media (hover: none)`). Exceptions: the card `bg-black/50` scrim and the inline row Play overlay on `DataTable` `#` cells are hover/focus-revealed, so touch never gets a dimmed cover or a Play button covering the track number. On touch the playing badge sits bottom-left to avoid overlapping the Play circle, and sortable drag handles use real 48px coarse boxes with a matching `w-12` cell.
- Track and row numbers render unpadded in mono (`1`, `2`, …) — never 3-digit zero-padded ledger IDs. `#` headers label the number cell; durations right-align in IBM Plex Mono. The built-in `#` column owns row numbering (no duplicate `Row Index` opt-in column).
- Detail/table layout: `SongTable` omits the constant `Album` column on album detail (and `Artist` when the whole album shares one artist); table headers and the column-config gear row hide on empty lists; the gear row shows a track count when present. `EntityDetail` children separate by `gap-8` (32px) so the albums carousel on artist pages never collides with the Tracks section heading.
- `LibraryView` loading renders a layout-shaped skeleton after a 300 ms delay (`useDelayedVisible`) instead of a spinner in an empty page; TanStack Query uses one bounded retry so errors surface promptly with a `Try again` action. `renderRowActions` adds a trailing overflow slot per row (`TrackActionsMenu` on `/tracks`), and `renderContextMenu` wires right-click song menus.
- `NotificationProvider` accepts a `silent` prop (no toast host) for tests/embedded use, and toast enter/exit animations guard `Element.animate` so non-browser runtimes (jsdom) don't crash.
- `SearchBox` variants: `resultsPage` (URL `?q=` sync with preview only for edited text), `autoFocus`, `showShortcutHint={false}`. `SearchResults` renders `<Link>` type navigation (`aria-current="page"`) with per-category counts (50-result cap shown as `N+`).
- `LibrarySelector` trigger/options and `QueueList` action buttons (`Auto DJ`, `Save as playlist`, `Clear queue`) carry `min-h-12` (48px touch floor).
- A global `prefers-reduced-motion` dampener in `index.css` zeroes transition/animation durations; JS-driven animations (WAAPI, rAF count-ups, intervals) must check the media query themselves.
- Durations, counters, and timestamps use `font-mono` (IBM Plex Mono); page titles and section headers use `font-display` (Bricolage Grotesque).

## Modes

Light, dark, and OLED modes are supported via the canonical appearance seam — `data-theme` (light/dark), `data-oled="true"`, and `data-accent` attributes on `<html>`, written by the one runtime writer (`useTheme.apply()`) and mirrored by the pre-paint bootstrap in `index.html` (parity-tested). Dark is Archive Ink (`#171513`); OLED keeps a pure-black ground (`#000000`) for battery life, with warm-tinted surfaces so it still belongs to the brand.

## Rejected alternatives

- **Pure-white light mode:** reads clinical next to the warm paper; `#EEECE6` gives the collection a place to sit.
- **Blue-family accents (the category code):** every competitor owns a corporate blue/cyan; Echo Copper is the one signal nobody on the shelf has.
- **Pure black dark mode:** tried `#000000` for dark mode, but it made cover art feel harsh; `#171513` keeps depth while staying cinematic.
