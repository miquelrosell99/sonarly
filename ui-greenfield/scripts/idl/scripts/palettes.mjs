/**
 * PALETTES AS DATA — per-app identity, pre-encoded. The starter ships the
 * WARM preset (the fleet's first production apps' identity — provenance in
 * identity/palettes.md); a cold or neutral app regenerates the token file
 * with --palette and records the choice in its design-overrides register.
 * Color VALUES live here and in the app's token file — NEVER in components.
 */

/** Shared semantic colors — fixed, never derived from the seed. */
export const SEMANTIC = {
  dark: { error: '#ef5550', warning: '#f28b3f', success: '#29b672', info: '#7ab5e3' },
  light: { error: '#c0392b', warning: '#8f6216', success: '#3d7253', info: '#2a628f' },
};

export const PALETTES = {
  warm: {
    id: 'warm',
    name: 'Warm (worked example — the first production apps)',
    description: 'Warm near-black ground. Suits media, archival, reading.',
    dark: {
      background: '#161412', onBackground: '#f4f3f1',
      surface: '#221a13', onSurface: '#f4f3f1',
      surfaceVariant: '#312a22', onSurfaceVariant: '#a6a09a',
      surfaceContainer: '#221a13', surfaceContainerHigh: '#312a22', surfaceContainerHighest: '#483f37',
      outline: '#483f37', outlineVariant: '#312a22',
    },
    light: {
      background: '#f7f4ec', onBackground: '#221a13',
      surface: '#ffffff', onSurface: '#221a13',
      surfaceVariant: '#edeae2', onSurfaceVariant: '#5c544c',
      surfaceContainer: '#fcfaf8', surfaceContainerHigh: '#edeae2', surfaceContainerHighest: '#e8e6e3',
      outline: '#d8d3c7', outlineVariant: '#e8e6e3',
    },
    oled: {
      background: '#000000', surface: '#0a0a0a', surfaceVariant: '#131211',
      surfaceContainer: '#0a0a0a', surfaceContainerHigh: '#131211', outlineVariant: '#221c15',
    },
  },
  cold: {
    id: 'cold',
    name: 'Cold',
    description: 'Blue-shifted near-black. Suits dev tools, infra, finance, weather.',
    dark: {
      background: '#12161a', onBackground: '#eef2f5',
      surface: '#1a2127', onSurface: '#eef2f5',
      surfaceVariant: '#242d35', onSurfaceVariant: '#9aa7b1',
      surfaceContainer: '#1a2127', surfaceContainerHigh: '#242d35', surfaceContainerHighest: '#2f3a44',
      outline: '#3d4a55', outlineVariant: '#242d35',
    },
    light: {
      background: '#f2f5f7', onBackground: '#161c22',
      surface: '#ffffff', onSurface: '#161c22',
      surfaceVariant: '#e6ebef', onSurfaceVariant: '#4d5a64',
      surfaceContainer: '#fbfcfd', surfaceContainerHigh: '#e6ebef', surfaceContainerHighest: '#dde3e8',
      outline: '#c9d2da', outlineVariant: '#dde3e8',
    },
    oled: {
      background: '#000000', surface: '#0a0d10', surfaceVariant: '#12171c',
      surfaceContainer: '#0a0d10', surfaceContainerHigh: '#12171c', outlineVariant: '#1e252c',
    },
  },
  neutral: {
    id: 'neutral',
    name: 'Neutral',
    description: 'Hue-free grays. Suits tools that want no temperature at all.',
    dark: {
      background: '#161616', onBackground: '#f2f2f2',
      surface: '#1e1e1e', onSurface: '#f2f2f2',
      surfaceVariant: '#2a2a2a', onSurfaceVariant: '#a3a3a3',
      surfaceContainer: '#1e1e1e', surfaceContainerHigh: '#2a2a2a', surfaceContainerHighest: '#383838',
      outline: '#474747', outlineVariant: '#2a2a2a',
    },
    light: {
      background: '#f5f5f5', onBackground: '#1b1b1b',
      surface: '#ffffff', onSurface: '#1b1b1b',
      surfaceVariant: '#e8e8e8', onSurfaceVariant: '#565656',
      surfaceContainer: '#fbfbfc', surfaceContainerHigh: '#e8e8e8', surfaceContainerHighest: '#e0e0e0',
      outline: '#d4d4d4', outlineVariant: '#e0e0e0',
    },
    oled: {
      background: '#000000', surface: '#101010', surfaceVariant: '#1a1a1a',
      surfaceContainer: '#101010', surfaceContainerHigh: '#1a1a1a', outlineVariant: '#262626',
    },
  },
};

/** Default theme stacks — type stacks are per-app identity (pick ONE). */
export const FONT_STACKS = {
  a: {
    name: 'Stack A — knowledge/work',
    base: "'Instrument Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
    content: "'Newsreader', georgia, serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
  b: {
    name: 'Stack B — media/creative',
    base: "'Bricolage Grotesque', system-ui, -apple-system, 'Segoe UI', sans-serif",
    content: "'Newsreader', georgia, serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
  },
};

/** Secondary roles (quiet accents) follow the palette's on-surface-variant. */
export function secondaryFor(palette, mode, table = PALETTES) {
  const p = table[palette][mode];
  return {
    secondary: p.onSurfaceVariant,
    onSecondary: p.background,
    secondaryContainer: p.surfaceContainerHigh,
    onSecondaryContainer: p.onSurface,
  };
}

/**
 * Resolve neutral surface roles independently of the active accent. UI style,
 * accent, and theme mode are separate identity axes: palettes own surfaces,
 * accents own primary-derived roles, and mode selects light/dark/OLED data.
 */
export function surfacesFor(paletteId, mode, table = PALETTES) {
  const palette = table[paletteId];
  const base = mode === 'light' ? palette.light : palette.dark;
  const overrides = mode === 'oled' ? palette.oled : {};
  return {
    surfaceDim: base.surfaceVariant,
    surfaceBright: base.surfaceContainerHigh,
    surfaceContainerLowest: base.background,
    surfaceContainerLow: base.surfaceVariant,
    ...base,
    ...overrides,
  };
}

/** camelCase role name → --md-sys-color-* token name for the surface ladder. */
export const SURFACE_ROLE_TOKENS = {
  background: '--md-sys-color-background',
  onBackground: '--md-sys-color-on-background',
  surface: '--md-sys-color-surface',
  onSurface: '--md-sys-color-on-surface',
  surfaceVariant: '--md-sys-color-surface-variant',
  surfaceBright: '--md-sys-color-surface-bright',
  onSurfaceVariant: '--md-sys-color-on-surface-variant',
  surfaceDim: '--md-sys-color-surface-dim',
  surfaceContainerLowest: '--md-sys-color-surface-container-lowest',
  surfaceContainerLow: '--md-sys-color-surface-container-low',
  surfaceContainer: '--md-sys-color-surface-container',
  surfaceContainerHigh: '--md-sys-color-surface-container-high',
  surfaceContainerHighest: '--md-sys-color-surface-container-highest',
  outline: '--md-sys-color-outline',
  outlineVariant: '--md-sys-color-outline-variant',
};

/**
 * The curated accent picker — the 5-swatch row. Each preset sets ONLY
 * primary + on-primary per theme; every other primary role derives via
 * color-mix in the token file. `~` marks values to re-tune for on-accent
 * contrast (≥4.5:1) when adopting.
 */
export const ACCENTS = {
  copper:     { name: 'Copper (first production apps)', dark: ['#db8243', '#140e08'], light: ['#9b531c', '#ffffff'] },
  green:      { name: 'Green',                          dark: ['#6da789', '#140e08'], light: ['#2e5e46', '#ffffff'] },
  teal:       { name: 'Teal',                           dark: ['#5de5d7', '#140e08'], light: ['#1fbdad', '#140e08'] },
  blue:       { name: 'Blue',                           dark: ['#6d99c2', '#140e08'], light: ['#3d6a96', '#ffffff'] },
  ice:        { name: 'Ice (cold preset example)',      dark: ['#6cb3f2', '#0c1218'], light: ['#1d6fd1', '#ffffff'] },
  purple:     { name: 'Purple',                         dark: ['#a06ee0', '#140e08'], light: ['#6d3bb8', '#ffffff'] },
  // The neutral entry is plain data like the others — its seeds are the
  // palette's ink/paper, which is WHY it wears no hue. No code special case.
  monochrome: { name: 'Monochrome', dark: ['#f4f3f1', '#161412'], light: ['#1c1a16', '#f7f4ec'] },
};
