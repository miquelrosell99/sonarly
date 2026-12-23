# Design Overrides Register — Sonarly

Active decisions and deviations from the RosellRamos design-system law (`interface-design-library` / `design-system`). This register records current law and active decisions only — no superseded or historical entries. Canonical identity documentation: [docs/developers/design-language.md](../docs/developers/design-language.md).

## Identity decisions (adoption, not deviations)

- **Source path:** `brand-identity/sonarly/kit/B/` → versioned adapter `web/brand/signal-archive.adapter.mjs` → generated `web/src/styles/generated/signal-archive.css` and `web/src/styles/generated/tailwind-theme.css` via `web/scripts/generate-brand.mjs`. Generated outputs carry `do not edit` headers and are never hand-edited; `brand:check` and token-drift gates enforce freshness and AA contrast.
- **Component model:** one app-owned kit at `web/src/components/ui/kit/` built on React Aria Components (shadcn `--base aria` source model), Tailwind CSS v4 consuming generated `@theme` tokens, CVA variants, and Lucide through `kit/Icon.tsx`. Features import kit leaves directly and never import `react-aria*` or `lucide-react` (enforced by `scripts/gates/check-web-module-boundaries.mjs` and `web/scripts/token-drift.mjs`).
- **Palette (warm):** light paper ground `#EEECE6`, dark ink ground `#171513`, OLED ground pure black (`0 0% 0%`); exact role values come from generated `signal-archive.css`.
- **Default theme (Auto):** `web/src/stores/themeStore.ts` boots `themeMode: 'auto'` and resolves against `prefers-color-scheme`; OLED is opt-in. Appearance attributes (`data-theme`, `data-oled`, `data-accent`) are written by that single runtime writer and mirrored pre-paint in `web/index.html` (parity proven by `web/src/appearance-bootstrap-parity.test.ts`).
- **Brand accent (Echo Copper + four curated accents):** Echo Copper is the default accent; the curated picker offers Copper, Monochrome, Green, Purple, and Blue across light/dark/OLED via `[data-accent]`.
- **Type stack:** Bricolage Grotesque (`--font-sans` / `--font-display`) for chrome and headings; IBM Plex Mono (`--font-mono`) for numeric data, durations, and timestamps.

## Active deviations

### Dialog authority and independent nonmodal sibling confirmation

- **Rule:** One overlay/Escape authority and modal sibling semantics (design-system checklist).
- **Active decision:** `web/src/components/ui/kit/OverlayProvider.tsx` is the single portal/registration authority wrapping React Aria's `UNSAFE_PortalProvider`, with `UNSAFE_PortalProvider`-backed `OverlayLayer` hosts and LIFO Escape handled by React Aria overlays (`useOverlay`/`Modal`/`Popover`) — never by document-level Escape/mousedown listeners or manual focus traps. Scroll locking belongs to React Aria's prevent-scroll primitive; nothing writes `document.body.style`.
  - Root dialogs/editors use kit `Dialog` (`ModalOverlay` + `Modal` + `Dialog`) and ordinary confirmations use `ConfirmationModal` in modal mode (`role="alertdialog"`, safe initial focus).
  - When a confirmation must leave the underlying editor exposed and interactive, `ConfirmationModal independent` renders a centered nonmodal RAC `Popover` (`isNonModal: true`, `restoreFocus`, `Dialog role="alertdialog"`) with `OverlayLayer active ariaTopLayer` so only that layer carries `data-react-aria-top-layer`. Outside-interaction filtering ignores registered descendant overlays and non-top layers, so context menus and child confirmations never close a parent queue or editor unexpectedly.
- **Scope:** all overlays, via kit only.

### Off-grid breakpoint usages (`min-[640px]` / `min-[1280px]` / `min-[420px]`)

- **Rule:** Standard breakpoints are 480 / 768 / 1024 / 1440 (`--breakpoint-sm` / `--breakpoint-md` / `--breakpoint-lg` / `--breakpoint-xl` in generated `tailwind-theme.css`).
- **Active decision:** A finite set of off-grid boundaries stays at their registered owner files: `min-[640px]` in `TopBar.tsx` and `StatisticsView.tsx`, `min-[1280px]` in `StatisticsView.tsx`, and `min-[420px]` in `TopBar.tsx` and `HeroStats.tsx` (large-phone wordmark and two-stat floor below 480px).
- **Scope:** `OFFGRID_ALLOWLIST` in `web/scripts/token-drift.mjs` — self-checked that each owner still uses the class and each boundary (`min-[420px]`, `min-[640px]`, `min-[1280px]`) is named here.

### Now-playing panel translucency and hairlines

- **Rule:** Persistent chrome sits on the solid ground with full-opacity outline hairlines; no tinted overlays or translucency on chrome.
- **Active decision:** The Now Playing queue/lyrics card (`web/src/features/now-playing/components/NowPlaying.tsx`) floats over the ambient dominant-color wash with `bg-surface/80 backdrop-blur-xl` and `border-outline/50` hairlines, plus an inner `bg-background/60` tab strip. All other persistent chrome sits on the solid background.

### Ambient dominant-color washes

- **Rule:** Never tint chrome with arbitrary colors; accent on chrome follows the accent seed.
- **Active decision:** Artwork-derived washes from `useDominantColor` (`--now-playing-color`) are limited to the Now Playing background, HomePage hero, and player bar backdrop.

### Card grid-item recipe and hover action scrim

- **Rule:** Fleet card recipe (12px cover radius, hairline hover border, 12px metadata).
- **Active decision:** `web/src/features/entities/Card.tsx` uses `rounded-card` (20px) covers, level-1 `shadow-card` at rest (never growing on hover), cover-only `group-hover/card:scale-105` zoom, a `bg-surface` hover fill, and `text-sm` metadata. The legibility scrim (`bg-black/50`) is `opacity-0` at rest and appears only on `group-hover/card`/`group-focus-within/card`, while action buttons use the `hover-reveal` seam so touch artwork is never pinned under a dark cover. The playing badge sits bottom-left on touch so it never overlaps the bottom-right Play circle.

### Statistics proportional data-bar tint

- **Rule:** Accent is not used as a card or list-row background fill.
- **Active decision:** Statistics top-list rows (`web/src/features/statistics/components/statistics-view/TopLists.tsx`) paint an `aria-hidden` proportional `bg-primary/[0.07]` bar behind the row text as a data-viz proportion encoding, not a state fill.

### Shape, popup, selected-chrome, field, and button registers

- **Radii (generated `tailwind-theme.css`):** `rounded-card` 20px, `rounded-sheet` 28px (bottom sheets), `rounded-dialog` 16px (centered dialogs), `rounded-button` 9999px (buttons), `rounded-input` 12px, `rounded-item` 8px, `rounded-popover` 4px (menus/popovers).
- **Popup surfaces:** menus, popovers, selects, combobox popovers, context menus, and dialogs are borderless and float on generated popover/container surface colors with elevation tokens (`shadow-popover` / `shadow-modal`).
- **Buttons (`kit/buttonVariants.ts`):** borderless weight ladder — `default`/`primary` accent fill (`bg-primary text-primary-foreground`), `secondary`, borderless `outline` and `ghost` with `hover:bg-surface-container-high`, `danger` soft wash (`bg-error-soft text-error` rest → solid `bg-error` hover), solid `destructive`, and `link`. Every button carries the invisible 48×48 px `after:h-12 after:w-12` touch overlay and `focus-visible` ring; `isPending` disables the button and sets `aria-busy` in `kit/Button.tsx`. `icon` size is circular (`rounded-full`), and icon-only buttons, avatars, and chips use `rounded-full` (emblem containers use `rounded-item`).
- **Selected chrome:** selected options/chips use the container register (`primary-container` / `on-primary-container`) rather than solid accent blocks.
- **Text fields:** `kit/Input.tsx` and `kit/Textarea.tsx` default to the underline register (transparent surface, bottom hairline, 2px primary underline on focus, `focus-visible:ring-0`) and provide `variant="boxed"` (`rounded-input border-input bg-surface` with focus ring) for dense toolbars, filters, and combobox inputs. Visible field labels are associated via RAC `TextField` + `Label` (`kit/Field.tsx`), and `ComboBox` renders its own RAC `Label` (pass `label` prop, or `aria-label` when visually unlabeled).

## Review triggers

Revisit entries only on an explicit design-system law revision, brand kit refresh, or owner-approved surface redesign, and update code, `token-drift.mjs` allowlists, and this register in the same pass.
