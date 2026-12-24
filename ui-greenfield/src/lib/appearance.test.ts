import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { resolveAppearanceAttributes, resolveAppearanceSelection, type AppearanceAttributes } from './appearance';
import { APPEARANCE_STORAGE_KEY } from '@/styles/generated/appearance-meta';

function extractBootstrapScript(): string {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf-8');
  const match = html.match(/<!-- GENERATED:BOOTSTRAP:START[^>]*-->\s*<script>([\s\S]*?)<\/script>\s*<!-- GENERATED:BOOTSTRAP:END -->/);
  const script = match?.[1];
  if (!script) throw new Error('Pre-paint bootstrap block missing from index.html');
  return script;
}

function runBootstrap(rawStorage: string | null, search: string, systemDark: boolean) {
  const root = {
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
    attrs: {} as Record<string, string>,
    setAttribute(name: string, value: string) {
      this.attrs[name] = value;
      if (name === 'data-theme') this.dataset.theme = value;
      if (name === 'data-accent') this.dataset.accent = value;
    },
  };
  const sandbox = {
    window: {
      location: { search },
      localStorage: {
        getItem: (key: string) => (key === APPEARANCE_STORAGE_KEY ? rawStorage : null),
      },
      matchMedia: () => ({ matches: systemDark }),
    },
    document: { documentElement: root },
    URLSearchParams,
    JSON,
  };
  vm.runInNewContext(extractBootstrapScript(), sandbox);
  return { theme: root.dataset.theme, accent: root.dataset.accent, colorScheme: root.style.colorScheme };
}

describe('appearance bootstrap parity (constitution law)', () => {
  const storedCases: (string | null)[] = [
    null,
    '',
    'not-json',
    'null',
    '"dark"',
    JSON.stringify({ mode: 'weird', accent: 'unknown' }),
    JSON.stringify({ mode: 'dark', accent: 'purple' }),
    JSON.stringify({ mode: 'oled', accent: 'green' }),
    JSON.stringify({ mode: 'system', accent: 'monochrome' }),
    JSON.stringify({ mode: 'light', accent: 'blue' }),
    JSON.stringify({ mode: 'dark', accent: 'copper', extra: 123 }),
  ];
  const searches = [
    '',
    '?theme=oled',
    '?theme=light&accent=blue',
    '?theme=bogus&accent=nope',
    '?accent=green',
  ];
  const systemModes = [false, true];

  it('pre-paint bootstrap mirror matches pure resolver across the full scenario matrix', () => {
    for (const raw of storedCases) {
      for (const search of searches) {
        for (const systemDark of systemModes) {
          const boot = runBootstrap(raw, search, systemDark);
          const expected: AppearanceAttributes = resolveAppearanceAttributes(raw, systemDark, search);
          expect(boot.theme, `raw=${raw} search=${search} dark=${systemDark}`).toBe(expected.theme);
          expect(boot.accent, `raw=${raw} search=${search} dark=${systemDark}`).toBe(expected.accent);
          expect(boot.colorScheme).toBe(expected.theme === 'light' ? 'light' : 'dark');
        }
      }
    }
  });

  it('defaults to system mode and Echo Copper when storage is missing or corrupt', () => {
    expect(resolveAppearanceSelection(null)).toEqual({ mode: 'system', accent: 'copper' });
    expect(resolveAppearanceSelection('{broken')).toEqual({ mode: 'system', accent: 'copper' });
    expect(resolveAppearanceSelection(JSON.stringify({ mode: 'oled', accent: 'invalid' }))).toEqual({ mode: 'oled', accent: 'copper' });
  });
});
