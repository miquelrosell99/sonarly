#!/usr/bin/env node
/**
 * Versioned application adapter: Sonarly Signal Archive brand kit -> interface-design-library LAW tokens.
 *
 * Inputs (authoritative brand kit, never edited here):
 *   ../brand-identity/sonarly/sets/B/palette.json        (brand-identity/palette@1)
 *   ../brand-identity/sonarly/kit/B/tokens/tokens.css    (brand-identity token export)
 *   ../brand-identity/sonarly/kit/B/logo/*               (brand-identity logo build)
 *
 * Outputs (generated, never edited by hand):
 *   src/styles/generated/variables.css                   (skill build-tokens.mjs starter emission)
 *   src/styles/generated/fleet_theme.g.dart              (skill Dart runtime with app identity consts)
 *   src/styles/generated/parity_matrix.json              (skill cross-runtime parity matrix)
 *   src/styles/generated/palette.json / accents.json     (adapter role/seed tables fed to skill generator)
 *   src/styles/generated/accent-swatches.css             (swatch role custom properties per theme)
 *   src/styles/generated/appearance-meta.ts                     (accent ids/names + defaults for runtime seam)
 *   index.html pre-paint bootstrap block                 (mirror of runtime resolver)
 *   public/brand/*                                       (verified brand logo/favicon copies)
 *   src/styles/generated/provenance.json                 (sha256 provenance + contrast report)
 *
 * --check verifies every output is byte-identical to a fresh build (CI freshness gate).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(appRoot, '..');
const brandRoot = join(repoRoot, 'brand-identity', 'sonarly');
const skillIdlRoot = join(appRoot, 'scripts', 'idl');
const { values: cliFlags } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
const check = cliFlags.check;

const ADAPTER_ID = 'sonarly-signal-archive-adapter';
const ADAPTER_VERSION = 1;
const STORAGE_KEY = 'sonarly-appearance:v1';
const DEFAULT_MODE = 'system';
const DEFAULT_ACCENT = 'copper';
const THEME_MODES = ['light', 'dark', 'oled', 'system'];

const sha256 = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex');
const hexOf = (s: string | undefined): string => (s ?? '').toLowerCase();

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [c0 = 0, c1 = 0, c2 = 0] = channels;
  return 0.2126 * c0 + 0.7152 * c1 + 0.0722 * c2;
}
function contrast(a: string, b: string): number {
  const [l1 = 0, l2 = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const palettePath = join(brandRoot, 'sets', 'B', 'palette.json');
const tokensCssPath = join(brandRoot, 'kit', 'B', 'tokens', 'tokens.css');
const manifestPath = join(brandRoot, 'kit', 'B', 'logo', 'manifest.json');
type BrandPaletteFile = {
  schema: string;
  brand: Array<{ id: string; hex: string }>;
  modes: Record<'light' | 'dark', Record<string, string>>;
  scales: { neutral: { steps: Record<string, string> } };
};
const palette: BrandPaletteFile = JSON.parse(readFileSync(palettePath, 'utf-8'));
if (palette.schema !== 'brand-identity/palette@1') throw new Error(`Unexpected brand palette schema: ${palette.schema}`);

// Cross-check palette.json roles against the exported CSS token artifact (provenance parity).
const cssText = readFileSync(tokensCssPath, 'utf-8');
for (const [modeName, expected] of ([['light', palette.modes.light], ['dark', palette.modes.dark]] as const)) {
  const marker = modeName === 'light' ? ':root {' : '[data-theme="dark"] {';
  const section = cssText.split(marker)[1];
  if (!section) throw new Error(`Missing ${modeName} block in brand tokens.css`);
  const block = section.split('}')[0] ?? '';
  const blockVars: Record<string, string> = Object.fromEntries([...block.matchAll(/(--bi-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], hexOf(m[2])]));
  const checks = { background: expected.background, surface: expected.surface, text: expected.text, primary: expected.primary };
  for (const [k, v] of Object.entries(checks)) {
    if (blockVars[`--bi-${k}`] !== hexOf(v)) throw new Error(`Brand token drift in ${modeName}: --bi-${k}=${blockVars[`--bi-${k}`]} != palette.json ${v}`);
  }
}

const L = palette.modes.light;
const D = palette.modes.dark;
const N = palette.scales.neutral.steps;

type SurfaceRoleMap = {
  background: string; onBackground: string;
  surface: string; onSurface: string;
  surfaceVariant: string; onSurfaceVariant: string;
  surfaceDim: string; surfaceBright: string;
  surfaceContainerLowest: string; surfaceContainerLow: string; surfaceContainer: string; surfaceContainerHigh: string; surfaceContainerHighest: string;
  outline: string; outlineVariant: string;
};
const paletteData: { id: string; name: string; description: string; light: SurfaceRoleMap; dark: SurfaceRoleMap; oled: SurfaceRoleMap } = {
  id: 'signal-archive',
  name: 'Signal Archive (brand-identity set B)',
  description: 'Warm archival paper by day, Archive Ink by night, pure-black OLED.',
  light: {
    background: hexOf(L.background),
    onBackground: hexOf(L.text),
    surface: hexOf(L.surface),
    onSurface: hexOf(L.text),
    surfaceVariant: hexOf(L.surfaceAlt),
    onSurfaceVariant: hexOf(L.textMuted),
    surfaceDim: hexOf(L.surfaceAlt),
    surfaceBright: hexOf(L.surfaceAlt),
    surfaceContainerLowest: hexOf(L.surface),
    surfaceContainerLow: hexOf(N['50']),
    surfaceContainer: hexOf(N['100']),
    surfaceContainerHigh: hexOf(L.surfaceAlt),
    surfaceContainerHighest: hexOf(N['300']),
    outline: hexOf(L.border),
    outlineVariant: hexOf(N['300']),
  },
  dark: {
    background: hexOf(D.background),
    onBackground: hexOf(D.text),
    surface: hexOf(D.surface),
    onSurface: hexOf(D.text),
    surfaceVariant: hexOf(D.surfaceAlt),
    onSurfaceVariant: hexOf(D.textMuted),
    surfaceDim: hexOf(N['950']),
    surfaceBright: hexOf(D.surfaceAlt),
    surfaceContainerLowest: hexOf(N['950']),
    surfaceContainerLow: hexOf(N['900']),
    surfaceContainer: hexOf(D.surface),
    surfaceContainerHigh: hexOf(D.surfaceAlt),
    surfaceContainerHighest: hexOf(N['600']),
    outline: hexOf(D.border),
    outlineVariant: hexOf(N['700']),
  },
  oled: {
    background: '#000000',
    onBackground: hexOf(D.text),
    surface: hexOf(N['950']),
    onSurface: hexOf(D.text),
    surfaceVariant: hexOf(N['900']),
    onSurfaceVariant: hexOf(D.textMuted),
    surfaceDim: hexOf(N['950']),
    surfaceBright: hexOf(D.surfaceAlt),
    surfaceContainerLowest: '#000000',
    surfaceContainerLow: hexOf(N['950']),
    surfaceContainer: hexOf(N['900']),
    surfaceContainerHigh: hexOf(D.surface),
    surfaceContainerHighest: hexOf(D.surfaceAlt),
    outline: hexOf(D.border),
    outlineVariant: hexOf(D.surface),
  },
};

type AccentPresetPair = [string, string];
type AccentPresetTable = Record<string, { light: AccentPresetPair; dark: AccentPresetPair }>;
const palettesModule: { ACCENTS: AccentPresetTable } = await import(join(skillIdlRoot, 'scripts', 'palettes.mjs'));
const ACCENTS: AccentPresetTable = palettesModule.ACCENTS;
const curated = (key: string, name: string): { name: string; light: AccentPresetPair; dark: AccentPresetPair } => {
  const preset = ACCENTS[key];
  if (!preset) throw new Error(`Unknown fleet accent preset: ${key}`);
  return { name, light: [hexOf(preset.light[0]), hexOf(preset.light[1])], dark: [hexOf(preset.dark[0]), hexOf(preset.dark[1])] };
};
const accentsData: Record<string, { name: string; light: AccentPresetPair; dark: AccentPresetPair }> = {
  copper: { name: 'Echo Copper', light: [hexOf(L.primary), hexOf(L.onPrimary)], dark: [hexOf(D.primary), hexOf(D.onPrimary)] },
  monochrome: { name: 'Monochrome', light: [paletteData.light.onSurface, paletteData.light.background], dark: [paletteData.dark.onSurface, paletteData.dark.background] },
  green: curated('green', 'Green'),
  purple: curated('purple', 'Purple'),
  blue: curated('blue', 'Blue'),
};

const contrastReport: Array<{ label: string; fg: string; bg: string; ratio: number; pass: boolean }> = [];
const assertContrast = (label: string, fg: string, bg: string) => {
  const ratio = contrast(fg, bg);
  contrastReport.push({ label, fg, bg, ratio: Number(ratio.toFixed(2)), pass: ratio >= 4.5 });
  if (ratio < 4.5) throw new Error(`Contrast < 4.5:1 for ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
};

for (const mode of ['light', 'dark', 'oled'] as const) {
  const p = paletteData[mode];
  for (const surfaceRole of ['background', 'surface', 'surfaceVariant', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest'] as const) {
    assertContrast(`${mode} onSurface/${surfaceRole}`, p.onSurface, p[surfaceRole]);
  }
  for (const surfaceRole of ['background', 'surface', 'surfaceVariant', 'surfaceContainerHigh'] as const) {
    assertContrast(`${mode} onSurfaceVariant/${surfaceRole}`, p.onSurfaceVariant, p[surfaceRole]);
  }
  const pairMode: 'light' | 'dark' = mode === 'oled' ? 'dark' : mode;
  for (const [id, a] of Object.entries(accentsData)) {
    assertContrast(`${mode} accent ${id} on-primary/primary`, a[pairMode][1], a[pairMode][0]);
  }
}

const paletteDataJson = JSON.stringify(paletteData, null, 2) + '\n';
const accentsDataJson = JSON.stringify(accentsData, null, 2) + '\n';

const tmpBuild = mkdtempSync(join(tmpdir(), 'sonarly-brand-'));
const tmpPalette = join(tmpBuild, 'palette.json');
const tmpAccents = join(tmpBuild, 'accents.json');
writeFileSync(tmpPalette, paletteDataJson);
writeFileSync(tmpAccents, accentsDataJson);

execFileSync(process.execPath, [
  join(skillIdlRoot, 'scripts', 'build-tokens.mjs'),
  '--palette', 'signal-archive',
  '--stack', 'b',
  '--default-accent', DEFAULT_ACCENT,
  '--palette-data', tmpPalette,
  '--accents', tmpAccents,
  '--out', tmpBuild,
], { stdio: 'pipe' });

const variablesCss = readFileSync(join(tmpBuild, 'variables.css'), 'utf-8');
const dartLib = readFileSync(join(tmpBuild, 'fleet_theme.g.dart'), 'utf-8');
const parityMatrix = readFileSync(join(tmpBuild, 'parity_matrix.json'), 'utf-8');
rmSync(tmpBuild, { recursive: true, force: true });

const swatchLines = (mode: 'dark' | 'light') => Object.entries(accentsData).map(([id, a]) => `  --accent-swatch-${id}: ${a[mode][0]};`).join('\n');
const copperBrandConst = hexOf(palette.brand.find((b) => b.id === 'brand-2')?.hex ?? L.primary);
const accentSwatchesCss = `/* GENERATED by scripts/build-brand.ts from brand kit accents — do not edit. */\n:root {\n  --brand-mark-copper: ${copperBrandConst};\n${swatchLines('dark')}\n}\n\n[data-theme='light'] {\n${swatchLines('light')}\n}\n`;

const appearanceMeta = {
  adapter: `${ADAPTER_ID}@${ADAPTER_VERSION}`,
  storageKey: STORAGE_KEY,
  defaultMode: DEFAULT_MODE,
  defaultAccent: DEFAULT_ACCENT,
  modes: THEME_MODES,
  accents: Object.entries(accentsData).map(([id, a]) => ({ id, name: a.name })),
};

const appearanceMetaTs = `// GENERATED by scripts/build-brand.ts (${ADAPTER_ID}@${ADAPTER_VERSION}) — do not edit.
export const APPEARANCE_STORAGE_KEY = ${JSON.stringify(STORAGE_KEY)} as const;
export const DEFAULT_APPEARANCE_MODE = ${JSON.stringify(DEFAULT_MODE)} as const;
export const DEFAULT_ACCENT_ID = ${JSON.stringify(DEFAULT_ACCENT)} as const;
export const THEME_MODES = ${JSON.stringify(THEME_MODES)} as const;
export const APPEARANCE_ACCENTS = ${JSON.stringify(appearanceMeta.accents, null, 2)} as const;
`;

// Pre-paint bootstrap mirror — pure JS string generated from the same appearance config as the runtime resolver.
const bootstrapConfig = {
  storageKey: STORAGE_KEY,
  defaultMode: DEFAULT_MODE,
  defaultAccent: DEFAULT_ACCENT,
  modes: THEME_MODES,
  accents: appearanceMeta.accents.map((a) => a.id),
};
const bootstrapTemplate = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'appearance-bootstrap.txt'), 'utf-8').trim();
const bootstrapJs = bootstrapTemplate.replace('__BOOTSTRAP_CONFIG__', JSON.stringify(bootstrapConfig));

const indexHtml = `<!doctype html>
<html lang="en" data-theme="light" data-accent="copper">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Sonarly — collector-grade self-hosted music library and player." />
    <link rel="icon" type="image/svg+xml" href="/brand/app-icon-512.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@10..96,400..700&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet" />
    <title>Sonarly</title>
    <!-- GENERATED:BOOTSTRAP:START (scripts/build-brand.ts) -->
    <script>${bootstrapJs}</script>
    <!-- GENERATED:BOOTSTRAP:END -->
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

const logoFiles = [
  'master-symbol.svg',
  'master-symbol-small.svg',
  'master-wordmark.svg',
  'full-color.svg',
  'full-color-dark.svg',
  'app-icon-512.svg',
];
const brandAssetHashes: Record<string, string> = {};
for (const file of logoFiles) {
  const src = join(brandRoot, 'kit', 'B', 'logo', file);
  if (!existsSync(src)) throw new Error(`Missing brand kit asset: ${src}`);
  brandAssetHashes[`public/brand/${file}`] = sha256(readFileSync(src));
}

const skillVersion = readFileSync(join(skillIdlRoot, 'assets', 'VERSION'), 'utf-8').trim();
const inputHashes = {
  [relative(appRoot, palettePath)]: sha256(readFileSync(palettePath)),
  [relative(appRoot, tokensCssPath)]: sha256(readFileSync(tokensCssPath)),
  [relative(appRoot, manifestPath)]: sha256(readFileSync(manifestPath)),
  'scripts/build-brand.ts': sha256(readFileSync(fileURLToPath(import.meta.url))),
  'scripts/appearance-bootstrap.txt': sha256(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'appearance-bootstrap.txt'))),
  'scripts/idl/scripts/build-tokens.mjs': sha256(readFileSync(join(skillIdlRoot, 'scripts', 'build-tokens.mjs'))),
  'scripts/idl/scripts/rulings.mjs': sha256(readFileSync(join(skillIdlRoot, 'scripts', 'rulings.mjs'))),
  'scripts/idl/scripts/palettes.mjs': sha256(readFileSync(join(skillIdlRoot, 'scripts', 'palettes.mjs'))),
};
const provenance = {
  schema: 'sonarly/brand-provenance@1',
  adapter: { id: ADAPTER_ID, version: ADAPTER_VERSION },
  skillVersion,
  stack: 'b',
  palette: paletteData.id,
  brandKit: 'brand-identity/sonarly (Signal Archive, set B)',
  inputs: inputHashes,
  outputs: {
    'src/styles/generated/variables.css': sha256(variablesCss),
    'src/styles/generated/fleet_theme.g.dart': sha256(dartLib),
    'src/styles/generated/parity_matrix.json': sha256(parityMatrix),
    'src/styles/generated/palette.json': sha256(paletteDataJson),
    'src/styles/generated/accents.json': sha256(accentsDataJson),
    'src/styles/generated/accent-swatches.css': sha256(accentSwatchesCss),
    'src/styles/generated/appearance-meta.ts': sha256(appearanceMetaTs),
    'index.html': sha256(indexHtml),
    ...brandAssetHashes,
  },
  contrast: contrastReport,
};

const outputs = new Map<string, string>([
  ['src/styles/generated/variables.css', variablesCss],
  ['src/styles/generated/fleet_theme.g.dart', dartLib],
  ['src/styles/generated/parity_matrix.json', parityMatrix],
  ['src/styles/generated/palette.json', paletteDataJson],
  ['src/styles/generated/accents.json', accentsDataJson],
  ['src/styles/generated/accent-swatches.css', accentSwatchesCss],
  ['src/styles/generated/appearance-meta.ts', appearanceMetaTs],
  ['index.html', indexHtml],
  ['src/styles/generated/provenance.json', JSON.stringify(provenance, null, 2) + '\n'],
]);

const stale: string[] = [];
if (check) {
  for (const [rel, content] of outputs) {
    const abs = join(appRoot, rel);
    if (!existsSync(abs) || readFileSync(abs, 'utf-8') !== content) stale.push(rel);
  }
  for (const rel of Object.keys(brandAssetHashes)) {
    const src = join(brandRoot, 'kit', 'B', 'logo', (rel.split('/').pop() ?? ''));
    const abs = join(appRoot, rel);
    if (!existsSync(abs) || !readFileSync(abs).equals(readFileSync(src))) stale.push(rel);
  }
  if (stale.length > 0) {
    console.error(`Brand adapter outputs are stale or hand-edited:\n  ${stale.join('\n  ')}\nRun: pnpm brand`);
    process.exit(1);
  }
  console.log(`brand adapter ${ADAPTER_ID}@${ADAPTER_VERSION} fresh (${outputs.size + logoFiles.length} artifacts, ${contrastReport.length} contrast checks >= 4.5:1)`);
} else {
  for (const [rel, content] of outputs) {
    const abs = join(appRoot, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  mkdirSync(join(appRoot, 'public', 'brand'), { recursive: true });
  for (const file of logoFiles) {
    copyFileSync(join(brandRoot, 'kit', 'B', 'logo', file), join(appRoot, 'public', 'brand', file));
  }
  console.log(`brand adapter ${ADAPTER_ID}@${ADAPTER_VERSION}: generated ${outputs.size} token/metadata files + ${logoFiles.length} brand assets (skill v${skillVersion}, stack B)`);
}
