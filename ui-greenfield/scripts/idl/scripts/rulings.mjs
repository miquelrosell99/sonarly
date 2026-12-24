/**
 * THE LAW AS DATA — every normative decision of the design system, encoded
 * once, machine-enforced. scripts/build-tokens.mjs generates the starter
 * token file from this + palettes.mjs; scripts/check-token-parity.mjs and
 * scripts/audit.mjs enforce it. To CHANGE the law: edit here, regenerate
 * (node scripts/build-tokens.mjs), bump assets/VERSION, and record the
 * ruling in law/constitution.md. Docs cite; this file decides.
 */

/** Ruling constants — asserted verbatim against the generated token file. */
export const RULINGS = [
  { token: '--button-min-height', value: '48px', ruling: 'M3 48dp touch floor', date: '2026-10-16' },
  { token: '--radius-popover', value: '4px', ruling: 'M3 menu spec', date: '2026-10-16' },
  { token: '--topbar-height', value: '64px', ruling: 'M3 app-bar height', date: '2026-10-19' },
  { token: '--radius-button-lg', value: '9999px', ruling: 'M3 corner-full buttons', date: '2026-10-19' },
  { token: '--radius-button-sm', value: '9999px', ruling: 'M3 corner-full buttons (every size)', date: '2026-10-19' },
];

/** The fleet scales — M3-verified (law/spec.md carries the provenance). */
export const SCALES = {
  radii: {
    card: '20px',        // fleet cards (corner-large-increased)
    sheet: '28px',       // bottom sheets — edge-anchored, top corners only
    dialog: '16px',      // centered dialogs (owner ruling 2026-10-26 — dense
                         // tool surfaces; M3's 28dp reads bulbous there, 12px
                         // too sharp; sheets keep 28px)
    buttonLg: '9999px',  // M3 corner-full
    buttonSm: '9999px',  // M3 corner-full at every size
    input: '12px',
    item: '8px',
    popover: '4px',      // M3 menu spec (ruling)
    badge: '9px',        // count-badge pill
    full: '9999px',
  },
  spacing: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 5: '20px', 6: '24px', 8: '32px' },
  fontSizes: {
    '2xs': '0.6875rem', // 11px — badges, uppercase section labels
    xs: '0.75rem',      // 12px — metadata, captions
    sm: '0.875rem',     // 14px — labels, list rows
    md: '1rem',         // 16px — body, inputs
    lg: '1.25rem',      // 20px — card titles
    xl: '1.5rem',       // 24px — modal titles
  },
  layout: {
    sidebarWidth: '240px',
    sidebarRailWidth: '56px',
    panelWidth: '320px',
    topbarHeight: '64px',   // ruling
    buttonMinHeight: '48px', // ruling
  },
  motion: { short: '150ms', medium: '250ms', long: '400ms' },
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    decelerate: 'cubic-bezier(0, 0, 0, 1)',
    accelerate: 'cubic-bezier(0.3, 0, 1, 1)',
    tactile: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  },
  /** M3 elevation levels 0–5 — theme-independent (owner ruling 2026-10-16:
   *  static cards/rails ride level 1 at rest; menus 2; dialogs 3). */
  elevation: {
    0: 'none',
    1: '0 1px 2px 0 rgb(0 0 0 / 30%), 0 1px 3px 1px rgb(0 0 0 / 15%)',
    2: '0 1px 2px 0 rgb(0 0 0 / 30%), 0 2px 6px 2px rgb(0 0 0 / 15%)',
    3: '0 1px 3px 0 rgb(0 0 0 / 30%), 0 4px 8px 3px rgb(0 0 0 / 15%)',
    4: '0 2px 3px 0 rgb(0 0 0 / 30%), 0 6px 10px 4px rgb(0 0 0 / 15%)',
    5: '0 4px 4px 0 rgb(0 0 0 / 30%), 0 8px 12px 6px rgb(0 0 0 / 15%)',
  },
  stateLayers: { hover: 0.08, focus: 0.1, pressed: 0.1, dragged: 0.16 }, // M3 §4
  disabled: { content: 0.38, container: 0.12 },                          // M3 §2
  breakpoints: { // M3 window size classes — margins 16 compact / 24 medium-up
    compactMax: 599, mediumMin: 600, mediumMax: 839, expandedMin: 840,
    expandedMax: 1199, largeMin: 1200, largeMax: 1599, xlargeMin: 1600,
  },
  zIndex: {
    dropdown: 100, sticky: 200, fixed: 300, popover: 600, overlay: 1000,
    modalBackdrop: 10000, modal: 10001, floatingAboveModal: 10002,
    tooltip: 10003, skipLink: 99999,
  },
};

/**
 * The shadcn alias layer — catalog theme keys as var() aliases of canonical
 * roles, generated into the starter token file. ⚠ --accent is NOT the fleet
 * accent: shadcn's --accent is a hover surface, so it maps to the hover
 * overlay (owner ruling, components/shadcn-bridge.md).
 */
export const ALIAS_LAYER = {
  background: '--md-sys-color-background',
  foreground: '--md-sys-color-on-surface',
  card: '--md-sys-color-surface',
  'card-foreground': '--md-sys-color-on-surface',
  popover: '--md-sys-color-surface-container',
  'popover-foreground': '--md-sys-color-on-surface',
  primary: '--md-sys-color-primary',
  'primary-foreground': '--md-sys-color-on-primary',
  secondary: '--md-sys-color-secondary-container',
  'secondary-foreground': '--md-sys-color-on-secondary-container',
  muted: '--md-sys-color-surface-container',
  'muted-foreground': '--md-sys-color-on-surface-variant',
  accent: '--md-sys-color-hover-overlay',
  'accent-foreground': '--md-sys-color-on-surface',
  destructive: '--md-sys-color-error',
  'destructive-foreground': '--md-sys-color-on-error',
  border: '--md-sys-color-outline-variant',
  input: '--md-sys-color-outline',
  ring: '--md-sys-color-primary',
  radius: '--radius-card',
};

export const VERSION_FILE = 'assets/VERSION';
