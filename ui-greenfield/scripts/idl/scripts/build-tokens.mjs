#!/usr/bin/env node
/**
 * build-tokens.mjs — generates assets/variables.css from THE LAW
 * (scripts/rulings.mjs) and IDENTITY data (scripts/palettes.mjs).
 *
 * The token file is OUTPUT, not source. To change a scale value or ruling:
 * edit rulings.mjs; to change the palette: pick a preset or edit palettes.mjs;
 * then regenerate. check-token-parity.mjs re-runs this in --check mode and
 * fails CI if the committed file drifts from the generator.
 *
 *   node scripts/build-tokens.mjs                      # write assets/variables.css (warm preset)
 *   node scripts/build-tokens.mjs --palette cold       # print another preset to stdout
 *   node scripts/build-tokens.mjs --palette-data <palette.json>   # app palette override
 *   node scripts/build-tokens.mjs --check              # exit 1 if the committed file is stale
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { RULINGS, SCALES, ALIAS_LAYER } from './rulings.mjs';
import {
  PALETTES, SEMANTIC, FONT_STACKS, ACCENTS, secondaryFor,
  surfacesFor, SURFACE_ROLE_TOKENS,
} from './palettes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i === -1 ? d : args[i + 1]; };
const paletteId = opt('palette', 'warm');
const stackId = opt('stack', 'a');
const check = args.includes('--check');

// Per-app accent table override (`--accents app-accents.json`): the curated
// 5-swatch picker is per-app identity (identity/palettes.md) and lives with
// the app, not in the shared starter data.
let ACCENT_TABLE = ACCENTS;
const accentsPath = opt('accents', null);
if (accentsPath) {
  ACCENT_TABLE = JSON.parse(readFileSync(accentsPath, 'utf-8'));
}
// Names are data, not captions (identity/palettes.md): every accent entry
// MUST carry a display name — screen readers need an accessible name per
// swatch. The naming vocabulary itself is per-app identity, never prescribed.
for (const [id, a] of Object.entries(ACCENT_TABLE)) {
  if (typeof a.name !== 'string' || a.name.trim() === '') {
    console.error(`accent "${id}" lacks a display name — add "name" (a11y requirement, identity/palettes.md)`);
    process.exit(2);
  }
}
// Per-app neutral palette override (`--palette-data palette.json`): the app's
// palette entry (id, light, dark, oled role maps) lives in the app repo and
// feeds CSS, Dart, and the parity matrix from the same data.
let PALETTE_TABLE = PALETTES;
const paletteDataPath = opt('palette-data', null);
if (paletteDataPath) {
  const custom = JSON.parse(readFileSync(paletteDataPath, 'utf-8'));
  if (!custom || typeof custom.id !== 'string' || custom.id.trim() === '') {
    console.error('palette-data file must carry a non-empty "id"');
    process.exit(2);
  }
  PALETTE_TABLE = { ...PALETTES, [custom.id]: custom };
}

const defaultAccentId = opt('default-accent', 'copper');
function defaultSeed(mode) {
  const a = ACCENT_TABLE[defaultAccentId] ?? Object.values(ACCENT_TABLE)[0];
  return a[mode];
}

const palette = PALETTE_TABLE[paletteId];
const stack = FONT_STACKS[stackId];
if (!palette) { console.error(`unknown palette "${paletteId}" — one of: ${Object.keys(PALETTE_TABLE).join(', ')}`); process.exit(2); }
if (!stack) { console.error(`unknown stack "${stackId}" — one of: ${Object.keys(FONT_STACKS).join(', ')}`); process.exit(2); }

const version = readFileSync(join(root, 'assets', 'VERSION'), 'utf-8').trim();
const R = SCALES.radii, L = SCALES.layout, S = SCALES.spacing, F = SCALES.fontSizes;

function hexMix(expr) { return `color-mix(in srgb, ${expr})`; }
/* ------------------------------------------------------------------ *
 * Oklab — the JS reference implementation. The SAME math ships to
 * Dart (fleet-theme's oklab port); the parity matrix below is computed
 * with this code and the Dart test replays it — one recipe, two
 * runtimes, machine-checked. (HCT / ColorScheme.fromSeed is NOT
 * interchangeable — it resolves different colors from the same seed.)
 * ------------------------------------------------------------------ */
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c) {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
function hexToOklab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = srgbToLinear(((n >> 16) & 255) / 255);
  const g = srgbToLinear(((n >> 8) & 255) / 255);
  const b = srgbToLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}
function oklabToHex(L, A, B) {
  // Invert the OKLab→LMS cube-root transform, then LMS→linear sRGB.
  const ll = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const mm = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const ss = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  const r = linearToSrgb(+4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss);
  const g = linearToSrgb(-1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss);
  const b = linearToSrgb(-0.0041960863 * ll - 0.7034186147 * mm + 1.7076147010 * ss);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** CSS color-mix(in oklab, a pct%, b) — coordinate lerp in OKLab space. */
export function mixOklab(hexA, pctA, hexB) {
  const [l1, a1, b1] = hexToOklab(hexA);
  const [l2, a2, b2] = hexToOklab(hexB);
  const p = pctA / 100, q = 1 - p;
  return oklabToHex(l1 * p + l2 * q, a1 * p + a2 * q, b1 * p + b2 * q);
}
/** CSS color-mix(in srgb, a pct%, b) — per-channel sRGB lerp. */
export function mixSrgb(hexA, pctA, hexB) {
  const na = parseInt(hexA.slice(1), 16), nb = parseInt(hexB.slice(1), 16);
  const ch = (sh) => {
    const va = ((na >> sh) & 255) / 255, vb = ((nb >> sh) & 255) / 255;
    return Math.round((va * (pctA / 100) + vb * (1 - pctA / 100)) * 255);
  };
  return `#${[ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Every accent entry is plain data: [seed, onSeed] per mode. The neutral
 *  ("monochrome") wears no hue because its seeds ARE the palette's
 *  ink/paper — a data convention, not a code special case. */
function accentPairs(mode) {
  return Object.entries(ACCENT_TABLE).map(([id, a]) => [id, a[mode]]);
}

/** Primary derived-role percentages (srgb) per mode — one data row, both
 *  runtimes (provenance: the production web client's values). */
export const PRIMARY_DERIVED = {
  dark: { containerPct: 20, onContainerPct: 72, hoverPct: 85, pressedPct: 68, inversePct: 50 },
  light: { containerPct: 11, onContainerPct: 25, hoverPct: 85, pressedPct: 68 },
};

export function buildTokens() {
  const d = surfacesFor(paletteId, 'dark', PALETTE_TABLE);
  const lt = surfacesFor(paletteId, 'light', PALETTE_TABLE);
  const ol = surfacesFor(paletteId, 'oled', PALETTE_TABLE);
  const sec = { dark: secondaryFor(paletteId, 'dark', PALETTE_TABLE), light: secondaryFor(paletteId, 'light', PALETTE_TABLE) };
  const sem = (mode) => SEMANTIC[mode];
  const eol = '\n';
  const block = (entries, indent = '  ') => entries.map(([k, v]) => `${indent}${k}: ${v};`).join(eol);

  const primaryDerived = [
    ['--md-sys-color-primary-container', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.dark.containerPct}%, var(--md-sys-color-surface)`)],
    ['--md-sys-color-on-primary-container', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.dark.onContainerPct}%, ${d.onSurface}`)],
    ['--md-sys-color-primary-hover', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.dark.hoverPct}%, white`)],
    ['--md-sys-color-primary-pressed', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.dark.pressedPct}%, white`)],
    ['--md-sys-color-inverse-primary', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.dark.inversePct}%, #5c544c`)],
  ];
  const semanticBlock = (mode) => {
    const m = sem(mode);
    const pairs = [
      ['error', m.error, '--md-sys-color-error'], ['warning', m.warning, '--md-sys-color-warning'],
      ['success', m.success, '--md-sys-color-success'], ['info', m.info, '--md-sys-color-info'],
    ];
    const on = mode === 'dark' ? d.background : '#ffffff';
    const rows = pairs.flatMap(([, hex, name]) => [
      [name, hex],
      [`${name.replace('color', 'color-on')}`, on],
      // Soft register (owner ruling 2026-10-26): the "subtle status" surface —
      // translucent status color over whatever is behind it (GitHub
      // danger-subtle / Stripe / Portainer). Buttons, badges, banners.
      [`${name}-soft`, hexMix(`var(${name}) 12%, transparent`)],
      [`${name}-container`, hexMix(`var(${name}) 30%, var(--md-sys-color-surface)`)],
      [`${name.replace('color', 'color-on')}-container`, mode === 'dark' ? d.onSurface : lt.onSurface],
    ]);
    if (mode === 'dark') {
      // Registered extension (namespace hygiene): hover derivation for the
      // fixed error palette, following the primary-hover precedent.
      rows.push(['--md-sys-color-error-hover', hexMix('--md-sys-color-error 85%, white')]);
    }
    return rows;
  };

  const css = `/**
 * RosellRamos Design System — GENERATED starter tokens (v${version}).
 * Do NOT edit by hand: this file is built by scripts/build-tokens.mjs from
 * scripts/rulings.mjs (the LAW) + scripts/palettes.mjs (this preset: ${palette.name}).
 * Regenerate after editing either. Copy to src/styles/variables.css and import
 * from index.css BEFORE component CSS.
 *
 * Palette preset: ${palette.name} — ${palette.description}
 * Type stack: ${stack.name}. Both are IDENTITY decisions: record the choice in
 * the project's design-overrides register (identity/procedure.md). The
 * ARCHITECTURE below is law and stays exactly as-is across every app.
 *
 * Dark-first mechanics: :root is dark; [data-theme='light'] overrides;
 * [data-theme='oled'] selects the pure-black ground; [data-accent] swaps the seed.
 * Color tokens follow Material You roles (law/spec.md). [data-accent] presets
 * set ONLY primary + on-primary; every other primary role derives via
 * color-mix below — one source of truth, no accent track.
 *
 * The shadcn alias layer at the bottom of :root wires the component catalog
 * to these roles (components/shadcn-bridge.md) — do not remove it.
 */

:root {
  color-scheme: dark;

  /* Ground & surfaces — ${palette.id} dark identity data. Neutral roles
     are independent of the active accent; style and accent live on other axes. */
${block(Object.entries(SURFACE_ROLE_TOKENS).map(([role, token]) => [token, d[role]]))}

  /* Rules (hairlines) */
${block([
  ['--md-sys-color-outline', d.outline],
  ['--md-sys-color-outline-variant', d.outlineVariant],
])}

  /* Primary — the active seed. [data-accent] blocks below override only
     primary + on-primary; the rest derive here. */
${block([
  ['--md-sys-color-primary', defaultSeed('dark')[0]],
  ['--md-sys-color-on-primary', defaultSeed('dark')[1]],
  ...primaryDerived,
])}

  /* Secondary — quiet accents (filter chips, secondary actions) */
${block([
  ['--md-sys-color-secondary', sec.dark.secondary],
  ['--md-sys-color-on-secondary', sec.dark.onSecondary],
  ['--md-sys-color-secondary-container', sec.dark.secondaryContainer],
  ['--md-sys-color-on-secondary-container', sec.dark.onSecondaryContainer],
])}

  /* Semantic — fixed palettes, never derived from the seed */
${block(semanticBlock('dark'))}

  /* Elevation tint + shadow + scrim */
${block([
  ['--md-sys-color-surface-tint', 'var(--md-sys-color-primary)'],
  ['--md-sys-color-shadow', 'rgb(0 0 0 / 50%)'],
  ['--md-sys-color-scrim', 'rgb(0 0 0 / 70%)'],
])}

  /* State overlays — M3 state layers (law/spec.md §4) */
${block([
  ['--md-sys-color-hover-overlay', 'rgb(255 255 255 / 8%)'],
  ['--md-sys-color-focus-overlay', 'rgb(255 255 255 / 10%)'],
  ['--md-sys-color-pressed-overlay', 'rgb(255 255 255 / 10%)'],
])}

  /* Typography — ${stack.name}; swap the faces per app, keep the scale */
${block([
  ['--font-family-base', stack.base],
  ['--font-family-content', stack.content],
  ['--font-family-mono', stack.mono],
  ['--font-weight-regular', '400'],
  ['--font-weight-medium', '500'],
  ['--font-weight-semibold', '600'],
  ['--font-weight-bold', '700'],
  ['--font-size-2xs', F['2xs']],
  ['--font-size-xs', F.xs],
  ['--font-size-sm', F.sm],
  ['--font-size-md', F.md],
  ['--font-size-lg', F.lg],
  ['--font-size-xl', F.xl],
])}

  /* Shape — the M3 corner scale (law/spec.md §5) */
${block([
  ['--radius-card', R.card],
  ['--radius-sheet', R.sheet],
  ['--radius-dialog', R.dialog],
  ['--radius-button-lg', R.buttonLg],
  ['--radius-button-sm', R.buttonSm],
  ['--radius-input', R.input],
  ['--radius-item', R.item],
  ['--radius-popover', R.popover],
  ['--radius-badge', R.badge],
  ['--radius-full', R.full],
  ['--shape-hairline', '1px'],
])}

  /* Elevation — M3 levels 0–5, theme-independent (law/spec.md §5) */
${block(Object.entries(SCALES.elevation).map(([k, v]) => [`--elevation-${k}`, v]))}

  /* Spacing & layout */
${block([
  ['--spacing-1', S[1]], ['--spacing-2', S[2]], ['--spacing-3', S[3]], ['--spacing-4', S[4]],
  ['--spacing-5', S[5]], ['--spacing-6', S[6]], ['--spacing-8', S[8]],
  ['--sidebar-width', L.sidebarWidth],
  ['--sidebar-rail-width', L.sidebarRailWidth],
  ['--panel-width', L.panelWidth],
  ['--topbar-height', L.topbarHeight],
  ['--button-min-height', L.buttonMinHeight],
])}

  /* Z-index scale (law/spec.md) */
${block(Object.entries(SCALES.zIndex).map(([k, v]) => [`--z-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, String(v)]))}

  /* Motion */
${block([
  ['--motion-short', SCALES.motion.short],
  ['--motion-medium', SCALES.motion.medium],
  ['--motion-long', SCALES.motion.long],
  ['--easing-standard', SCALES.easing.standard],
  ['--easing-decelerate', SCALES.easing.decelerate],
  ['--easing-accelerate', SCALES.easing.accelerate],
  ['--easing-tactile', SCALES.easing.tactile],
])}

  /* Focus ring */
${block([['--shadow-focus-ring', '0 0 0 2px var(--md-sys-color-primary)']])}

  /* shadcn alias layer — catalog theme keys as aliases of the roles above.
     --accent is shadcn's HOVER surface (not the fleet accent) and maps to
     the hover overlay per the bridge spec. */
${block(Object.entries(ALIAS_LAYER).map(([k, v]) => [`--${k}`, `var(${v})`]))}
}

/* Seed presets — the curated 5-swatch picker (identity/palettes.md). Each
   sets ONLY primary/on-primary; dark variants are the light seed lightened
   ~L+20% with on-primary tuned ≥4.5:1. */
${accentPairs('dark').map(([id, [p, on]]) => `[data-accent='${id}'] { --md-sys-color-primary: ${p}; --md-sys-color-on-primary: ${on}; }`).join(eol)}

[data-theme='light'] {
  color-scheme: light;
  /* Light neutral roles come from palette data, never from the accent. */
${block(Object.entries(SURFACE_ROLE_TOKENS).map(([role, token]) => [token, lt[role]]))}
${block([
  ['--md-sys-color-primary', defaultSeed('light')[0]],
  ['--md-sys-color-on-primary', defaultSeed('light')[1]],
  /* Light re-derivations: the container mixes re-evaluate against the light
     surface at the light percentages (PRIMARY_DERIVED.light); no light-theme
     elevation overrides — M3 shadows are theme-independent. */
  ['--md-sys-color-primary-container', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.light.containerPct}%, var(--md-sys-color-surface)`)],
  ['--md-sys-color-on-primary-container', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.light.onContainerPct}%, ${lt.onSurface}`)],
  ['--md-sys-color-primary-hover', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.light.hoverPct}%, black`)],
  ['--md-sys-color-primary-pressed', hexMix(`var(--md-sys-color-primary) ${PRIMARY_DERIVED.light.pressedPct}%, black`)],
  ...Object.entries(secondaryFor(paletteId, 'light', PALETTE_TABLE)).map(([k, v]) => [`--md-sys-color-${k}`, v]),
  ...semanticBlock('light'),
  ['--md-sys-color-hover-overlay', 'rgb(0 0 0 / 8%)'],
  ['--md-sys-color-focus-overlay', 'rgb(0 0 0 / 10%)'],
  ['--md-sys-color-pressed-overlay', 'rgb(0 0 0 / 10%)'],
  ['--md-sys-color-scrim', 'rgb(0 0 0 / 50%)'],
])}
}

/* Light seed variants */
${accentPairs('light').map(([id, [p, on]]) => `[data-theme='light'][data-accent='${id}'] { --md-sys-color-primary: ${p}; --md-sys-color-on-primary: ${on}; }`).join(eol)}

[data-theme='oled'] {
  color-scheme: dark;
  /* OLED is a theme mode: dark accent roles plus the pure-black neutral ladder. */
${block(Object.entries(SURFACE_ROLE_TOKENS).map(([role, token]) => [token, ol[role]]))}
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
`;
  return css;
}

/** The color-law-only emission for apps that own their scales and registers
 *  app-side (their own token names for radii/spacing/motion, app-specific
 *  registers like the graph palette or presentation stage): exactly the
 *  --md-sys-color-* surface + outline + primary families, with neutral
 *  surfaces independent of accent. The full starter (buildTokens) is
 *  the better default for new apps; this mode exists for production apps
 *  with an evolved dialect that predates the generator.
 *
 *  [lightFirst]: :root carries the LIGHT register (the no-JS fallback)
 *  with [data-theme='dark'] overriding — the Notees web-client polarity;
 *  the default starter is dark-first. The accent seed pairs, the recipe
 *  percentages, and the derived primary formulas are the same data either
 *  way — polarity is presentation.
 */
export function buildColorTokens({ lightFirst = false } = {}) {
  const d = surfacesFor(paletteId, 'dark', PALETTE_TABLE);
  const lt = surfacesFor(paletteId, 'light', PALETTE_TABLE);
  const eol = '\n';
  const block = (entries, indent = '  ') => entries.map(([k, v]) => `${indent}${k}: ${v};`).join(eol);
  const ladder = (mode) => {
    const surfaces = surfacesFor(paletteId, mode, PALETTE_TABLE);
    return block(Object.entries(SURFACE_ROLE_TOKENS).map(([role, token]) => [token, surfaces[role]]));
  };
  const derived = (mode) => {
    const p = PRIMARY_DERIVED[mode];
    const ink = mode === 'dark' ? d.onSurface : lt.onSurface;
    const lighten = mode === 'dark' ? 'white' : 'black';
    const rows = [
      ['--md-sys-color-primary-container', `color-mix(in srgb, var(--md-sys-color-primary) ${p.containerPct}%, var(--md-sys-color-surface))`],
      ['--md-sys-color-on-primary-container', `color-mix(in srgb, var(--md-sys-color-primary) ${p.onContainerPct}%, ${ink})`],
      ['--md-sys-color-primary-hover', `color-mix(in srgb, var(--md-sys-color-primary) ${p.hoverPct}%, ${lighten})`],
      ['--md-sys-color-primary-pressed', `color-mix(in srgb, var(--md-sys-color-primary) ${p.pressedPct}%, ${lighten})`],
    ];
    if (mode === 'dark') {
      rows.push(['--md-sys-color-inverse-primary', `color-mix(in srgb, var(--md-sys-color-primary) ${p.inversePct}%, #5c544c)`]);
    }
    return block(rows);
  };
  const primary = (mode) => block([
    ['--md-sys-color-primary', defaultSeed(mode)[0]],
    ['--md-sys-color-on-primary', defaultSeed(mode)[1]],
  ]);
  const accentLines = (mode) =>
    accentPairs(mode)
      .map(([id, [p, on]]) =>
        mode === 'dark'
          ? `[data-theme='dark'][data-accent='${id}'] { --md-sys-color-primary: ${p}; --md-sys-color-on-primary: ${on}; }`
          : `[data-accent='${id}'] { --md-sys-color-primary: ${p}; --md-sys-color-on-primary: ${on}; }`)
      .join(eol);

  const themeBlock = (mode) => `{
  color-scheme: ${mode};
  /* ${mode === 'dark' ? 'Dark' : 'Light'} neutral surface ladder — independent
     of the active accent and shared identically across runtimes. */
${ladder(mode)}

  /* Primary — the active seed (the [data-accent] blocks override only
     primary + on-primary; every derived role re-evaluates via color-mix). */
${primary(mode)}
${derived(mode)}
}`;

  const rootMode = lightFirst ? 'light' : 'dark';
  const overrideMode = lightFirst ? 'dark' : 'light';
  const overrideSelector = lightFirst ? "[data-theme='dark']" : "[data-theme='light']";

  return `/**
 * RosellRamos color law — GENERATED (v${version}, palette: ${palette.id}, accents: ${Object.keys(ACCENT_TABLE).join('/')}).
 * Do NOT edit by hand: built by scripts/build-tokens.mjs --colors-only from
 * scripts/palettes.mjs (recipes, accents) + the per-app identity table.
 * App scales and registers (secondary/semantic/graph/keyframe layers, the
 * alias layer, motion/radius/spacing tokens) live in the app's own token
 * file, imported AFTER this one; only the --md-sys-color-* surface, outline
 * and primary families are law here.
 *
 * ${lightFirst ? 'Light-first: :root is light (the no-JS fallback); [data-theme=\'dark\'] overrides.' : 'Dark-first: :root is dark; [data-theme=\'light\'] overrides.'}
 * [data-accent] swaps the seed — one source of truth, no accent track.
 */
:root ${themeBlock(rootMode)}

${accentLines(rootMode)}

${overrideSelector} ${themeBlock(overrideMode)}

${accentLines(overrideMode)}
`;
}

/** Resolve every parity-tracked role for one (accent, mode) — the JS side of
 *  the cross-runtime contract. The generated Dart runtime replays the same
 *  math and its test diffs against this output. */
function resolveRoles(accentId, mode) {
  const [seed, onSeed] = accentPairs(mode).find(([id]) => id === accentId)[1];
  const roles = { ...surfacesFor(paletteId, mode, PALETTE_TABLE), primary: seed, onPrimary: onSeed };
  roles.primaryContainer = mixSrgb(seed, PRIMARY_DERIVED[mode].containerPct, roles.surface);
  roles.onPrimaryContainer = mixSrgb(seed, PRIMARY_DERIVED[mode].onContainerPct, roles.onSurface);
  return roles;
}

/** The parity matrix: resolved hex per (accent × mode) for every contract
 *  role — the machine-checked bridge between the CSS and Dart runtimes. */
export function buildParityMatrix() {
  const matrix = {};
  for (const [id] of accentPairs('dark')) {
    matrix[id] = { dark: resolveRoles(id, 'dark'), light: resolveRoles(id, 'light') };
  }
  return {
    version, palette: paletteId, generatedWith: 'scripts/build-tokens.mjs surfacesFor/mixSrgb',
    accents: Object.fromEntries(accentPairs('dark').map(([id, pair]) => {
      const light = accentPairs('light').find(([lid]) => lid === id)[1];
      return [id, { dark: pair, light }];
    })),
    matrix,
  };
}

/** The identity consts injected into the generated `fleet_theme.g.dart`
 *  (the {{FLEET_TOKENS_CONSTS}} placeholder in scripts/dart/fleet_theme_lib.dart). */
export function buildTokensConsts() {
  const d = surfacesFor(paletteId, 'dark', PALETTE_TABLE);
  const lt = surfacesFor(paletteId, 'light', PALETTE_TABLE);
  const ol = surfacesFor(paletteId, 'oled', PALETTE_TABLE);
  const accents = Object.fromEntries(
    Object.entries(ACCENT_TABLE).map(([id, a]) => [
      id,
      { name: a.name ?? id, light: a.light, dark: a.dark },
    ]),
  );
  return `
/// Neutral surface roles per theme. Accent selection never changes these maps.
const Map<String, String> _kDarkSurfaces = ${dartMap(d)};
const Map<String, String> _kLightSurfaces = ${dartMap(lt)};

/// OLED is a theme mode with a pure-black neutral ladder.
const Map<String, String> _kPaletteOled = ${dartMap(ol)};

/// Primary derived-role percentages per mode (srgb derivation).
const Map<String, Map<String, int>> _kPrimaryDerived = ${dartMap(PRIMARY_DERIVED)};

/// The curated accent picker — per-app identity, 5 swatches max, labeled.
/// Monochrome resolves from the palette (its seed IS the neutral); explicit
/// entries carry [seed, onSeed] per mode.
const Map<String, Map<String, Object>> _kAccents = ${dartMap(accents)};

/// Fixed semantic colors — never derived from the seed.
const Map<String, String> _kSemanticDark = ${dartMap(SEMANTIC.dark)};
const Map<String, String> _kSemanticLight = ${dartMap(SEMANTIC.light)};
`;
}

/** The full generated library: the runtime template with this app's identity
 *  consts injected. */
export function buildDartLib() {
  const template = readFileSync(join(root, 'scripts', 'dart', 'fleet_theme_lib.dart'), 'utf-8');
  const lib = template.replace('\n// {{FLEET_TOKENS_CONSTS}}\n', '\n' + buildTokensConsts().trimEnd() + '\n');
  return `// RosellRamos fleet theme — GENERATED (v${version}, palette: ${paletteId}).
// Do NOT edit by hand: regenerate with
//   node scripts/build-tokens.mjs --accents <app-accents.json> \\
//       --default-accent <id> --out <dir>
// from the interface-design-library skill. The parity matrix
// (parity_matrix.json) proves this runtime resolves the same hex as the CSS
// color-mix runtime, channel ±1.
${lib}`;
}

/** JSON → Dart literal (one line, insertion-ordered). */
function dartMap(obj) {
  const esc = (s) => `'${String(s).replace(/'/g, "\\'")}'`;
  const val = (v) => Array.isArray(v)
    ? `[${v.map(val).join(', ')}]`
    : (v !== null && typeof v === 'object' ? dartMap(v) : (typeof v === 'number' ? v : (typeof v === 'boolean' ? v : esc(v))));
  return `{${Object.entries(obj).map(([k, v]) => `${esc(k)}: ${val(v)}`).join(', ')}}`;
}

// CLI (guarded: check-token-parity.mjs imports buildTokens() without side effects)
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const colorsOnly = args.includes('--colors-only');
  const lightFirst = args.includes('--light-first');
  const css = colorsOnly ? buildColorTokens({ lightFirst }) : buildTokens();
  const outDir = opt('out', join(root, 'assets'));
  const outPath = join(outDir, 'variables.css');
  if (check) {
    const committed = readFileSync(outPath, 'utf-8');
    if (committed !== css) {
      console.error('STALE: assets/variables.css does not match scripts/rulings.mjs + palettes.mjs — run node scripts/build-tokens.mjs');
      process.exit(1);
    }
    console.log('token file fresh — matches the law + palette data');
  } else if (colorsOnly) {
    // The color-law file only — apps with an evolved dialect emit their
    // scales/registers app-side and regenerate this file in place.
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, css);
    console.log(`wrote ${outPath} (color law only${lightFirst ? ', light-first' : ''}) — palette: ${paletteId}, accents: ${Object.keys(ACCENT_TABLE).join('/')}, v${version}`);
  } else if (!args.includes('--out') && (opt('palette') || opt('stack'))) {
    process.stdout.write(css); // alternate preset piped to stdout only when --out is not requested
  } else {
    mkdirSync(outDir, { recursive: true });
    const dart = buildDartLib();
    const parity = JSON.stringify(buildParityMatrix(), null, 2) + '\n';
    writeFileSync(outPath, css);
    writeFileSync(join(outDir, 'fleet_theme.g.dart'), dart);
    writeFileSync(join(outDir, 'parity_matrix.json'), parity);
    console.log(`wrote ${outPath} (+ fleet_theme.g.dart, parity_matrix.json) — palette: ${paletteId}, stack: ${stackId}, v${version}, accents: ${Object.keys(ACCENT_TABLE).join('/')}`);
  }
}
