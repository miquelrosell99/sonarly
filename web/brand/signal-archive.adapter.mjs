// Versioned Signal Archive application adapter (brand kit B -> Sonarly web).
// The brand kit owns palette ramps, brand roles, font specs, and logo masters;
// this adapter owns Sonarly's semantic Material mapping, OLED/appearance
// extensions, accent presets, tinted shadcn aliases, and Tailwind v4 theme map.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ADAPTER_VERSION = '1.0.0';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function resolveDtcgRef(value, root, seen = new Set()) {
  if (typeof value === 'string') {
    const m = /^\{([^}]+)\}$/.exec(value.trim());
    if (!m) return value;
    if (seen.has(m[1])) throw new Error(`DTCG reference cycle: ${m[1]}`);
    const next = m[1].split('.').reduce((acc, key) => acc?.[key], root);
    if (!next) throw new Error(`Unresolved DTCG reference: ${m[1]}`);
    return resolveDtcgRef(next.$value ?? next, root, new Set(seen).add(m[1]));
  }
  if (value && typeof value === 'object' && value.hex) return value.hex;
  throw new Error(`Expected DTCG color value, got ${JSON.stringify(value)}`);
}

export function hexToHslTriplet(hex) {
  const raw = hex.replace('#', '');
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function hslToRgbTriplet(triplet) {
  const [hRaw, sRaw, lRaw] = triplet.split(/\s+/);
  const h = Number(hRaw) / 360;
  const s = Number(sRaw.replace('%', '')) / 100;
  const l = Number(lRaw.replace('%', '')) / 100;
  const hue = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
}

function relLum([r, g, b]) {
  const f = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastOfHsl(tripletA, tripletB) {
  const la = relLum(hslToRgbTriplet(tripletA));
  const lb = relLum(hslToRgbTriplet(tripletB));
  return Number(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(3));
}

const ELEVATIONS = {
  '--elevation-0': 'none',
  '--elevation-1': '0 1px 2px 0 rgb(0 0 0 / 30%), 0 1px 3px 1px rgb(0 0 0 / 15%)',
  '--elevation-2': '0 1px 2px 0 rgb(0 0 0 / 30%), 0 2px 6px 2px rgb(0 0 0 / 15%)',
  '--elevation-3': '0 1px 3px 0 rgb(0 0 0 / 30%), 0 4px 8px 3px rgb(0 0 0 / 15%)',
  '--elevation-4': '0 2px 3px 0 rgb(0 0 0 / 30%), 0 6px 10px 4px rgb(0 0 0 / 15%)',
  '--elevation-5': '0 4px 4px 0 rgb(0 0 0 / 30%), 0 8px 12px 6px rgb(0 0 0 / 15%)',
};

const ELEVATION_ALIASES = {
  card: 'var(--elevation-1)',
  popover: 'var(--elevation-2)',
  modal: 'var(--elevation-3)',
  overlay: 'var(--elevation-3)',
  none: 'var(--elevation-0)',
};

const RADII = {
  card: '20px',
  sheet: '28px',
  dialog: '16px',
  button: '9999px',
  input: '12px',
  item: '8px',
  popover: '4px',
};

const CHART_LIGHT = {
  '--chart-1': '217 91% 60%',
  '--chart-2': '160 84% 39%',
  '--chart-3': '38 92% 50%',
  '--chart-4': '270 60% 55%',
  '--chart-5': '192 91% 53%',
  '--chart-6': '0 84% 60%',
  '--chart-7': '330 80% 60%',
  '--chart-8': '142 71% 45%',
  '--chart-9': '25 95% 53%',
  '--chart-10': '210 80% 60%',
};

const CHART_DARK = {
  '--chart-1': '217 91% 60%',
  '--chart-2': '160 84% 45%',
  '--chart-3': '38 92% 55%',
  '--chart-4': '270 70% 65%',
  '--chart-5': '192 91% 55%',
  '--chart-6': '0 84% 65%',
  '--chart-7': '330 80% 65%',
  '--chart-8': '142 71% 50%',
  '--chart-9': '25 95% 58%',
  '--chart-10': '210 80% 65%',
};

const colorMix = (inner, pct, outer) => `color-mix(in srgb, ${inner} ${pct}%, ${outer})`;
const tint = (pct, baseTriplet) =>
  `color-mix(in oklab, hsl(var(--md-sys-color-primary)) ${pct}%, hsl(${baseTriplet}))`;

function softTokens() {
  return {
    '--md-sys-color-error-soft': `color-mix(in srgb, hsl(var(--md-sys-color-error)) 12%, transparent)`,
    '--md-sys-color-success-soft': `color-mix(in srgb, hsl(var(--md-sys-color-success)) 12%, transparent)`,
    '--md-sys-color-warning-soft': `color-mix(in srgb, hsl(var(--md-sys-color-warning)) 12%, transparent)`,
    '--md-sys-color-info-soft': `color-mix(in srgb, hsl(var(--md-sys-color-info)) 12%, transparent)`,
  };
}

function derivedPrimaryTokens() {
  return {
    '--md-sys-color-on-primary': 'var(--md-sys-color-background)',
    '--md-sys-color-primary-container': colorMix('hsl(var(--md-sys-color-primary))', 22, 'hsl(var(--md-sys-color-surface))'),
    '--md-sys-color-on-primary-container': colorMix('hsl(var(--md-sys-color-primary))', 72, 'hsl(var(--md-sys-color-on-surface))'),
    '--md-sys-color-primary-hover': 'color-mix(in srgb, var(--md-sys-color-primary) 85%, white)',
    '--md-sys-color-primary-pressed': 'color-mix(in srgb, var(--md-sys-color-primary) 68%, white)',
  };
}

function buildThemeBlocks(paperHex, inkHex, primary700Hex, primary500Hex) {
  const lightBg = hexToHslTriplet(paperHex);
  const darkBg = hexToHslTriplet(inkHex);
  const copperLight = hexToHslTriplet(primary700Hex);
  const copperDark = hexToHslTriplet(primary500Hex);
  if (lightBg !== '45 19% 92%' || darkBg !== '30 10% 8%') {
    // Archive Ink dark ground (#171513) is warmer than --md-sys dark base below;
    // assert the brand ground tokens themselves match identity.
    if (darkBg !== '30 10% 8%') throw new Error(`Unexpected brand background HSL ${darkBg}`);
  }
  const lightTint = {
    bg: '45 19% 92%',
    fg: '30 35% 10%',
    cardBase: '0 0% 100%',
    mutedFg: '30 5% 33%',
    borderBase: '43 13% 78%',
  };
  const darkTint = {
    bg: '30 10% 8%',
    fg: '40 12% 95%',
    cardBase: '30 7% 14%',
    mutedFg: '30 6% 65%',
    borderBase: '30 6% 30%',
  };

  const light = {
    'color-scheme': 'light',
    '--md-sys-color-background': lightBg,
    '--md-sys-color-on-background': '30 35% 10%',
    '--md-sys-color-surface': '0 0% 100%',
    '--md-sys-color-on-surface': '30 35% 10%',
    '--md-sys-color-surface-variant': '45 13% 88%',
    '--md-sys-color-on-surface-variant': '30 5% 33%',
    '--md-sys-color-surface-container': '0 0% 100%',
    '--md-sys-color-surface-container-high': '45 13% 88%',
    '--md-sys-color-outline': '43 13% 78%',
    '--md-sys-color-outline-variant': '43 13% 78%',
    '--md-sys-color-primary': copperLight,
    ...derivedPrimaryTokens(),
    '--md-sys-color-secondary': '30 5% 33%',
    '--md-sys-color-on-secondary': '0 0% 100%',
    '--md-sys-color-secondary-container': '45 13% 88%',
    '--md-sys-color-on-secondary-container': '30 35% 10%',
    '--md-sys-color-error': '4 61% 44%',
    '--md-sys-color-on-error': 'var(--md-sys-color-background)',
    '--md-sys-color-error-container': colorMix('hsl(var(--md-sys-color-error))', 30, 'hsl(var(--md-sys-color-surface))'),
    '--md-sys-color-on-error-container': 'var(--md-sys-color-on-surface)',
    ...softTokens(),
    '--md-sys-color-success': '152 87% 25%',
    '--md-sys-color-warning': '28 92% 28%',
    '--md-sys-color-info': '208 75% 39%',
    ...CHART_LIGHT,
    '--md-sys-color-surface-tint': 'var(--md-sys-color-primary)',
    '--md-sys-color-shadow': '0 0% 0%',
    '--md-sys-color-scrim': '0 0% 0%',
    ...ELEVATIONS,
    '--md-sys-color-hover-overlay': '0 0% 0%',
    '--md-sys-color-focus-overlay': '0 0% 0%',
    '--md-sys-color-pressed-overlay': '0 0% 0%',
    '--background': tint(8, lightTint.bg),
    '--foreground': tint(5, lightTint.fg),
    '--card': tint(6, lightTint.cardBase),
    '--card-foreground': tint(5, lightTint.fg),
    '--popover': tint(8, lightTint.cardBase),
    '--popover-foreground': tint(5, lightTint.fg),
    '--muted': tint(8, lightTint.cardBase),
    '--muted-foreground': tint(7, lightTint.mutedFg),
    '--accent-foreground': tint(5, lightTint.fg),
    '--primary-foreground': 'hsl(var(--md-sys-color-on-primary))',
    '--secondary-foreground': tint(5, lightTint.fg),
    '--destructive-foreground': 'hsl(var(--md-sys-color-on-error))',
    '--border': tint(8, lightTint.borderBase),
    '--input': tint(10, lightTint.borderBase),
  };

  const darkCommon = {
    '--md-sys-color-on-background': '40 12% 95%',
    '--md-sys-color-on-surface': '40 12% 95%',
    '--md-sys-color-primary': copperDark,
    ...derivedPrimaryTokens(),
    '--md-sys-color-secondary': '30 6% 65%',
    '--md-sys-color-on-secondary': darkBg,
    '--md-sys-color-secondary-container': '30 7% 20%',
    '--md-sys-color-on-secondary-container': '40 12% 95%',
    '--md-sys-color-error': '4 98% 73%',
    ...softTokens(),
    '--md-sys-color-success': '152 54% 51%',
    '--md-sys-color-warning': '28 57% 50%',
    '--md-sys-color-info': '210 97% 70%',
    ...CHART_DARK,
    '--md-sys-color-hover-overlay': '0 0% 100%',
    '--md-sys-color-focus-overlay': '0 0% 100%',
    '--md-sys-color-pressed-overlay': '0 0% 100%',
  };
  // darkCommon overrides --md-sys-color-on-error; re-bind after soft/error:
  darkCommon['--md-sys-color-on-error'] = 'var(--md-sys-color-background)';

  const dark = {
    'color-scheme': 'dark',
    '--md-sys-color-background': '30 10% 8%',
    ...darkCommon,
    '--md-sys-color-surface': '30 7% 14%',
    '--md-sys-color-surface-variant': '30 7% 20%',
    '--md-sys-color-on-surface-variant': '30 6% 65%',
    '--md-sys-color-surface-container': '30 7% 14%',
    '--md-sys-color-surface-container-high': '30 7% 20%',
    '--md-sys-color-outline': '30 6% 30%',
    '--md-sys-color-outline-variant': '30 6% 30%',
    '--md-sys-color-surface-tint': 'var(--md-sys-color-primary)',
    '--md-sys-color-shadow': '0 0% 0%',
    '--md-sys-color-scrim': '0 0% 0%',
    ...ELEVATIONS,
    '--background': tint(6, darkTint.bg),
    '--foreground': tint(3, darkTint.fg),
    '--card': tint(8, darkTint.cardBase),
    '--card-foreground': tint(3, darkTint.fg),
    '--popover': tint(8, darkTint.cardBase),
    '--popover-foreground': tint(3, darkTint.fg),
    '--muted': tint(8, darkTint.cardBase),
    '--muted-foreground': tint(7, darkTint.mutedFg),
    '--accent-foreground': tint(3, darkTint.fg),
    '--primary-foreground': 'hsl(var(--md-sys-color-on-primary))',
    '--secondary-foreground': tint(3, darkTint.fg),
    '--destructive-foreground': 'hsl(var(--md-sys-color-on-error))',
    '--border': tint(10, darkTint.borderBase),
    '--input': tint(13, darkTint.borderBase),
  };

  const oled = {
    ...dark,
    '--md-sys-color-background': '0 0% 0%',
    '--md-sys-color-on-background': '40 11% 97%',
    '--md-sys-color-surface': '30 6% 7%',
    '--md-sys-color-on-surface': '40 11% 97%',
    '--md-sys-color-surface-variant': '30 6% 11%',
    '--md-sys-color-on-surface-variant': '30 6% 65%',
    '--md-sys-color-surface-container': '30 6% 7%',
    '--md-sys-color-surface-container-high': '30 6% 11%',
    '--md-sys-color-outline': '30 5% 18%',
    '--md-sys-color-outline-variant': '30 5% 18%',
    '--md-sys-color-on-secondary': '0 0% 0%',
    '--md-sys-color-on-primary': 'var(--md-sys-color-background)',
    '--md-sys-color-on-error': 'var(--md-sys-color-background)',
    '--md-sys-color-on-secondary-container': '40 11% 97%',
    '--md-sys-color-secondary-container': '30 6% 11%',
    '--md-sys-color-primary-container': colorMix('hsl(var(--md-sys-color-primary))', 22, 'hsl(var(--md-sys-color-surface))'),
    '--md-sys-color-on-primary-container': colorMix('hsl(var(--md-sys-color-primary))', 72, 'hsl(var(--md-sys-color-on-surface))'),
    '--background': 'hsl(0 0% 0%)',
    '--foreground': 'hsl(40 11% 97%)',
    '--card': 'hsl(30 6% 7%)',
    '--card-foreground': 'hsl(40 11% 97%)',
    '--popover': 'hsl(30 6% 7%)',
    '--popover-foreground': 'hsl(40 11% 97%)',
    '--muted': 'hsl(30 6% 7%)',
    '--muted-foreground': 'hsl(30 6% 65%)',
    '--accent-foreground': 'hsl(40 11% 97%)',
    '--primary-foreground': 'hsl(var(--md-sys-color-on-primary))',
    '--secondary-foreground': 'hsl(40 11% 97%)',
    '--destructive-foreground': 'hsl(var(--md-sys-color-on-error))',
    '--border': 'hsl(30 5% 18%)',
    '--input': 'hsl(30 5% 18%)',
  };

  return { light, dark, oled, copperLight, copperDark };
}

export function loadSignalArchiveAdapter(repoRoot) {
  const kitDir = join(repoRoot, 'brand-identity/sonarly/kit/B');
  const tokensPath = join(kitDir, 'tokens/tokens.dtcg.json');
  const fontsPath = join(kitDir, 'fonts.md');
  const logoManifestPath = join(kitDir, 'logo/manifest.json');

  const tokensBytes = readFileSync(tokensPath);
  const fontsBytes = readFileSync(fontsPath);
  const logoManifestBytes = readFileSync(logoManifestPath);
  const tokens = JSON.parse(tokensBytes.toString('utf8'));
  const logoManifest = JSON.parse(logoManifestBytes.toString('utf8'));
  const fontsText = fontsBytes.toString('utf8');

  const hex = (path) => resolveDtcgRef(path, tokens);
  const paperHex = hex('{role.light.background}');
  const inkHex = hex('{color.brand.brand-1}');
  const primary700Hex = hex('{color.primary.700}');
  const primary500Hex = hex('{color.primary.500}');
  const fonts = {
    sans: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
    display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
    mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
  };
  if (!fontsText.includes('Bricolage Grotesque') || !fontsText.includes('IBM Plex Mono')) {
    throw new Error('Brand fonts.md missing expected typefaces');
  }

  const themes = buildThemeBlocks(paperHex, inkHex, primary700Hex, primary500Hex);
  const pickerRamp = {
    '--accent-copper': themes.copperLight,
    '--accent-green': '142 71% 27%',
    '--accent-purple': '270 60% 52%',
    '--accent-blue': '217 100% 47%',
  };
  const accentRules = [
    { selector: "[data-accent='copper']", vars: { '--md-sys-color-primary': 'var(--accent-copper)' } },
    { selector: "[data-theme='dark'][data-accent='copper']", vars: { '--md-sys-color-primary': themes.copperDark } },
    { selector: "[data-accent='green']", vars: { '--md-sys-color-primary': 'var(--accent-green)' } },
    { selector: "[data-theme='dark'][data-accent='green']", vars: { '--md-sys-color-primary': '142 71% 47%' } },
    { selector: "[data-accent='purple']", vars: { '--md-sys-color-primary': 'var(--accent-purple)' } },
    { selector: "[data-theme='dark'][data-accent='purple']", vars: { '--md-sys-color-primary': '270 60% 72%' } },
    { selector: "[data-accent='blue']", vars: { '--md-sys-color-primary': 'var(--accent-blue)' } },
    { selector: "[data-theme='dark'][data-accent='blue']", vars: { '--md-sys-color-primary': '217 100% 67%' } },
    { selector: "[data-accent='monochrome']", vars: { '--md-sys-color-primary': 'var(--md-sys-color-on-surface)' } },
  ];

  const rootAliases = {
    '--primary': 'var(--md-sys-color-primary)',
    '--secondary': 'var(--md-sys-color-secondary-container)',
    '--accent': 'var(--md-sys-color-hover-overlay)',
    '--destructive': 'var(--md-sys-color-error)',
    '--ring': 'var(--md-sys-color-primary)',
    '--radius': 'var(--radius-card)',
  };

  const colorMappings = {
    background: 'var(--background)',
    foreground: 'var(--foreground)',
    card: 'var(--card)',
    'card-foreground': 'var(--card-foreground)',
    popover: 'var(--popover)',
    'popover-foreground': 'var(--popover-foreground)',
    primary: 'hsl(var(--primary))',
    'primary-foreground': 'var(--primary-foreground)',
    secondary: 'hsl(var(--secondary))',
    'secondary-foreground': 'var(--secondary-foreground)',
    muted: 'var(--muted)',
    'muted-foreground': 'var(--muted-foreground)',
    accent: 'hsl(var(--accent))',
    'accent-foreground': 'var(--accent-foreground)',
    destructive: 'hsl(var(--destructive))',
    'destructive-foreground': 'var(--destructive-foreground)',
    border: 'var(--border)',
    input: 'var(--input)',
    ring: 'hsl(var(--ring))',
    surface: 'hsl(var(--md-sys-color-surface))',
    'surface-container': 'hsl(var(--md-sys-color-surface-container))',
    'surface-container-high': 'hsl(var(--md-sys-color-surface-container-high))',
    'on-primary': 'hsl(var(--md-sys-color-on-primary))',
    'on-error': 'hsl(var(--md-sys-color-on-error))',
    'on-surface': 'hsl(var(--md-sys-color-on-surface))',
    'on-surface-variant': 'hsl(var(--md-sys-color-on-surface-variant))',
    outline: 'hsl(var(--md-sys-color-outline))',
    error: 'hsl(var(--md-sys-color-error))',
    success: 'hsl(var(--md-sys-color-success))',
    warning: 'hsl(var(--md-sys-color-warning))',
    info: 'hsl(var(--md-sys-color-info))',
    'primary-container': 'var(--md-sys-color-primary-container)',
    'on-primary-container': 'var(--md-sys-color-on-primary-container)',
    'error-soft': 'var(--md-sys-color-error-soft)',
  };

  const tailwindTheme = {
    colors: colorMappings,
    radii: RADII,
    shadows: ELEVATION_ALIASES,
    fonts: Object.fromEntries(Object.entries(fonts).map(([k, v]) => [k, v.join(', ')])),
    fontSizes: {
      '2xs': ['0.625rem', '1rem'],
      '3xs': ['0.6875rem', '1rem'],
      badge: ['0.65em', '1'],
    },
    breakpoints: { sm: '480px', md: '768px', lg: '1024px', xl: '1440px' },
  };

  const assetFiles = {
    'favicon.svg': logoManifest.masters['symbol-small'],
    'favicon-16.png': 'favicon-16.png',
    'favicon-32.png': 'favicon-32.png',
    'app-icon-512.png': 'app-icon-512.png',
    'symbol.svg': logoManifest.masters.symbol,
    'logo-full-color.svg': logoManifest.versions['full-color'].svg,
  };
  const assetSourceHashes = {};
  for (const src of Object.values(assetFiles)) {
    assetSourceHashes[src] = sha256(readFileSync(join(kitDir, 'logo', src)));
  }

  return {
    version: ADAPTER_VERSION,
    kitSet: 'B',
    brandColors: { paper: paperHex, archiveInk: inkHex, copperLight: primary700Hex, copperDark: primary500Hex },
    sourceHashes: {
      'tokens/tokens.dtcg.json': sha256(tokensBytes),
      'fonts.md': sha256(fontsBytes),
      'logo/manifest.json': sha256(logoManifestBytes),
      ...Object.fromEntries(Object.entries(assetSourceHashes).map(([k, v]) => [`logo/${k}`, v])),
    },
    themes: { light: themes.light, dark: themes.dark, oled: themes.oled },
    pickerRamp,
    accentRules,
    rootAliases,
    radii: RADII,
    elevations: ELEVATIONS,
    tailwindTheme,
    assetFiles,
    appManifest: {
      name: 'Sonarly',
      short_name: 'Sonarly',
      start_url: '/',
      display: 'standalone',
      background_color: paperHex,
      theme_color: inkHex,
      icons: [{ src: '/brand/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
    },
    fonts,
    motion: { fast: '150ms', normal: '250ms', slow: '400ms', skeleton: '1400ms', easeOut: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  };
}
