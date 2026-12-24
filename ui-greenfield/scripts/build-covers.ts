#!/usr/bin/env node
/**
 * Deterministic record-sleeve artwork generator. Reads the single catalog
 * dataset (src/features/library/catalog.json) and emits 600×600 SVG sleeves
 * to public/covers/<album-id>.svg plus a content manifest. Artwork palettes
 * are content colors, never UI chrome tokens.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(appRoot, 'src', 'features', 'library', 'domain', 'catalog.json');
const { values: cliFlags } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
const check = cliFlags.check;

type RgbQuad = [string, string, string, string];
const palettes: RgbQuad[] = [
  ['#f2e8dc', '#d95d39', '#1d1b19', '#f2b84b'],
  ['#17242d', '#e68a3c', '#d7e2e8', '#2f5368'],
  ['#efe7d8', '#1e2f3d', '#c4552d', '#8fa3ad'],
  ['#201b2d', '#b7a4e3', '#f0e9dc', '#65528c'],
  ['#f4e6d4', '#b83b2e', '#225a52', '#e4a93c'],
  ['#e9e5dd', '#315c4c', '#c67b45', '#1f2a26'],
  ['#d9e4e3', '#2d5f66', '#f2efe9', '#183a40'],
  ['#262b33', '#d8d2c5', '#8c9bab', '#c26a4a'],
  ['#f5ead6', '#6d8c54', '#a34a28', '#3b3428'],
  ['#efe9df', '#3f6d8e', '#e2a448', '#c9553d'],
  ['#f3f0e8', '#2c2a28', '#a89f91', '#7c3f2c'],
  ['#1c1a17', '#e6dcc8', '#b85c32', '#6f7d6a'],
];

function renderStyle(style: number, [bg, c1, c2, c3]: RgbQuad): string {
  switch (style % 6) {
    case 0: // concentric offset rings
      return `<rect width="600" height="600" fill="${bg}"/><circle cx="270" cy="290" r="190" fill="${c1}"/><circle cx="310" cy="270" r="128" fill="${c2}"/><circle cx="286" cy="292" r="58" fill="${bg}"/><rect x="70" y="470" width="460" height="6" fill="${c3}"/>`;
    case 1: // quarter arc + geometric blocks
      return `<rect width="600" height="600" fill="${bg}"/><path d="M0 0 H420 A420 420 0 0 1 0 420 Z" fill="${c1}"/><circle cx="420" cy="420" r="90" fill="${c2}"/><rect x="0" y="450" width="600" height="150" fill="${c3}"/>`;
    case 2: // diagonal bands
      return `<rect width="600" height="600" fill="${bg}"/><polygon points="0,0 260,0 60,600 0,600" fill="${c1}"/><polygon points="300,0 420,0 220,600 100,600" fill="${c2}"/><polygon points="470,0 600,0 600,210 270,600 250,600" fill="${c3}" opacity="0.92"/>`;
    case 3: // halftone dot matrix + solid circle
      return `<rect width="600" height="600" fill="${bg}"/>${Array.from({ length: 36 }, (_, i) => {
        const col = i % 6, row = Math.floor(i / 6);
        const r = 8 + ((col + row) % 4) * 5;
        return `<circle cx="${110 + col * 76}" cy="${110 + row * 76}" r="${r}" fill="${c1}"/>`;
      }).join('')}<circle cx="430" cy="410" r="118" fill="${c2}"/><circle cx="430" cy="410" r="44" fill="${bg}"/>`;
    case 4: // bauhaus quadrants
      return `<rect width="600" height="600" fill="${bg}"/><rect x="60" y="60" width="240" height="240" fill="${c1}"/><path d="M300 60 H540 V300 A240 240 0 0 1 300 60 Z" fill="${c2}"/><path d="M60 300 H300 V540 A240 240 0 0 1 60 300 Z" fill="${c3}"/><circle cx="420" cy="420" r="120" fill="${c1}"/>`;
    default: // horizon bands
      return `<rect width="600" height="600" fill="${bg}"/><rect x="0" y="140" width="600" height="70" fill="${c1}"/><rect x="0" y="230" width="600" height="24" fill="${c2}"/><rect x="0" y="275" width="600" height="110" fill="${c3}"/><circle cx="300" cy="330" r="92" fill="${bg}"/><circle cx="300" cy="330" r="64" fill="${c1}"/>`;
  }
}

function buildSvg(album: { id: string; title: string; art: { style: number; palette: number } }, index: number): string {
  const colors: RgbQuad = palettes[album.art.palette % palettes.length] ?? ['#ffffff', '#000000', '#333333', '#888888'];
  const code = `SA-${String(index + 1).padStart(3, '0')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600" role="img" aria-label="${album.title} cover">
  <title>${album.title}</title>
  ${renderStyle(album.art.style, colors)}
  <rect x="24" y="24" width="552" height="552" fill="none" stroke="${colors[0]}" stroke-opacity="0.14" stroke-width="2"/>
  <text x="48" y="566" font-family="'IBM Plex Mono', monospace" font-size="16" letter-spacing="2" fill="${colors[0]}">${code}</text>
</svg>
`;
}

const stale: string[] = [];
const manifest: Record<string, string> = {};
const catalog: { albums: Array<{ id: string; title: string; art: { style: number; palette: number } }> } = JSON.parse(readFileSync(catalogPath, 'utf-8'));
catalog.albums.forEach((album, index) => {
  const svg = buildSvg(album, index);
  const rel = `public/covers/${album.id}.svg`;
  const abs = join(appRoot, rel);
  if (check) {
    if (!existsSync(abs) || readFileSync(abs, 'utf-8') !== svg) stale.push(rel);
  } else {
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, svg);
  }
  manifest[album.id] = sha256(svg);
});
function sha256(s: string): string { return createHash('sha256').update(s).digest('hex'); }

const manifestRel = 'public/covers/manifest.json';
const manifestContent = JSON.stringify(manifest, null, 2) + '\n';
if (check) {
  const abs = join(appRoot, manifestRel);
  if (!existsSync(abs) || readFileSync(abs, 'utf-8') !== manifestContent) stale.push(manifestRel);
  if (stale.length > 0) {
    console.error(`Cover artwork stale:\n  ${stale.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`cover artwork fresh (${catalog.albums.length} sleeves, sha256 manifest verified)`);
} else {
  writeFileSync(join(appRoot, manifestRel), manifestContent);
  console.log(`generated ${catalog.albums.length} record sleeves into public/covers/`);
}
