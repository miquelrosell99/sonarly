import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { checkBrandArtifacts } from '../../scripts/generate-brand.mjs';
import { loadSignalArchiveAdapter } from '../../brand/signal-archive.adapter.mjs';

const webRoot = process.cwd();
const repoRoot = resolve(webRoot, '..');
const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

describe('Signal Archive generated brand pipeline', () => {
  it('generated token, theme, parity, provenance, and asset outputs match adapter + kit B byte-for-byte', () => {
    const result = checkBrandArtifacts(repoRoot);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('provenance records source hashes and output hashes that match files on disk', () => {
    const provenance = JSON.parse(
      readFileSync(join(webRoot, 'src/brand/generated/provenance.json'), 'utf8'),
    );
    expect(provenance.adapterVersion).toBe('1.0.0');
    for (const [rel, hash] of Object.entries(provenance.outputs)) {
      const buf = readFileSync(join(webRoot, rel));
      expect(sha256(buf)).toBe(hash);
    }
    const adapter = loadSignalArchiveAdapter(repoRoot);
    expect(provenance.kit.sourceHashes).toEqual(adapter.sourceHashes);
    expect(provenance.brandColors.paper.toLowerCase()).toBe('#eeece6');
    expect(provenance.brandColors.archiveInk.toLowerCase()).toBe('#171513');
  });

  it('parity matrix covers light/dark/OLED × all five accents with AA on-accent contrast and pure-black OLED', () => {
    const parity = JSON.parse(readFileSync(join(webRoot, 'src/brand/generated/parity.json'), 'utf8'));
    for (const mode of ['light', 'dark', 'oled']) {
      expect(Object.keys(parity.modes[mode]).sort()).toEqual(
        ['blue', 'copper', 'green', 'monochrome', 'purple'].sort(),
      );
      for (const accent of Object.keys(parity.modes[mode])) {
        const entry = parity.modes[mode][accent];
        expect(entry.contrastOnPrimary).toBeGreaterThanOrEqual(4.5);
        if (mode === 'oled') {
          expect(entry.background).toBe('0 0% 0%');
          expect(entry.untintedSurfaceAliases).toBe(true);
        }
      }
    }
  });

  it('index.css consumes Tailwind v4 and generated theme without JS config or PostCSS pipeline', () => {
    const indexCss = readFileSync(join(webRoot, 'src/index.css'), 'utf8');
    expect(indexCss).toContain('@import "tailwindcss"');
    expect(indexCss).toContain('tailwind-theme.css');
    expect(indexCss).toContain('signal-archive.css');
    expect(existsSync(join(webRoot, 'tailwind.config.js'))).toBe(false);
    expect(existsSync(join(webRoot, 'postcss.config.js'))).toBe(false);
    for (const name of ['favicon.svg', 'favicon-32.png', 'app-icon-512.png', 'manifest.json']) {
      expect(existsSync(join(webRoot, 'public/brand', name))).toBe(true);
    }
  });
});
