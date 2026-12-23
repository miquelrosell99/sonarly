import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Audit F10: the semantic error/success text colors must meet WCAG AA
// (>= 4.5:1) for the 14px text they render as, on every surface they appear
// on, in all three themes. The audit's figures were computed from these same
// token HSL values; this test recomputes the ratios from index.css so the
// tokens cannot silently regress. Tokens are canonical Material You roles
// (--md-sys-color-*) generated from brand kit B via the Signal Archive adapter.

const css = readFileSync(resolve(process.cwd(), 'src/styles/generated/signal-archive.css'), 'utf8');

type Hsl = [number, number, number];

function themeBlock(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`theme block ${selector} not found in index.css`);
  const end = css.indexOf('}', start);
  return css.slice(start, end);
}

// Light rides :root (the first theme block; the alias-layer and picker-ramp
// :root blocks come later and carry no theme roles).
function lightBlock(): string {
  return themeBlock(':root');
}

function token(block: string, name: string): Hsl {
  const match = block.match(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`));
  if (!match) throw new Error(`token --${name} not found in theme block`);
  return [Number(match[1]), Number(match[2]) / 100, Number(match[3]) / 100];
}

function channelLuminance(value: number): number {
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function relativeLuminance([h, s, l]: Hsl): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return (
    0.2126 * channelLuminance(r + m) +
    0.7152 * channelLuminance(g + m) +
    0.0722 * channelLuminance(b + m)
  );
}

function contrast(a: Hsl, b: Hsl): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const AA_TEXT = 4.5;

const THEMES: [string, () => string][] = [
  ['light', lightBlock],
  ['dark', () => themeBlock("[data-theme='dark']")],
  ['oled', () => themeBlock("[data-oled='true']")],
];

for (const [theme, blockFor] of THEMES) {
  describe(`${theme} semantic token contrast`, () => {
    const block = blockFor();
    const error = token(block, 'md-sys-color-error');
    const success = token(block, 'md-sys-color-success');
    const surface = token(block, 'md-sys-color-surface');
    const background = token(block, 'md-sys-color-background');

    // text-error / text-success bodies: toasts, .btn-danger labels,
    // role="alert" paragraphs, on both card and page backgrounds.
    it.each([
      ['error', error],
      ['success', success],
    ] as const)('%s text on --md-sys-color-surface meets AA for 14px text', (_name, fg) => {
      expect(contrast(fg, surface)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it.each([
      ['error', error],
      ['success', success],
    ] as const)('%s text on --md-sys-color-background meets AA for 14px text', (_name, fg) => {
      expect(contrast(fg, background)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    // The .btn-danger hover inversion paints the button --md-sys-color-error
    // and the label --md-sys-color-on-primary (bound to the background role).
    it('--md-sys-color-background text on --md-sys-color-error (btn-danger hover inversion) meets AA', () => {
      expect(contrast(background, error)).toBeGreaterThanOrEqual(AA_TEXT);
    });
  });
}

// Regression: commit 4e0a81b placed the dark tinted shadcn surface aliases
// in [data-theme='dark'] before the light ones in a second :root block.
// Both have specificity (0,1,0) inside @layer base, so the later light
// aliases won in dark mode — painting near-white dark-mode text on the
// light cream ground. Per-block checks above missed the cross-block cascade;
// these resolve custom properties the way the browser does (unlayered beats
// layered, then specificity, then source order) and check the real surfaces.
const strippedCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

type CssRule = { selector: string; declarations: Map<string, string>; specificity: number; layered: boolean; order: number };

function parseRules(source: string): CssRule[] {
  const rules: CssRule[] = [];
  const tokenRe = /\/\*[\s\S]*?\*\/|@layer\s+([\w-]+)\s*\{|[{}]|[^{}]+/g;
  const layerStack: boolean[] = [];
  let braceDepth = 0;
  let pendingHeader: string | null = null;
  let order = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(source))) {
    const [token, layerName] = match;
    if (layerName) {
      layerStack[braceDepth] = true;
      braceDepth++;
      pendingHeader = null;
    } else if (token === '{') {
      if (pendingHeader && !pendingHeader.startsWith('@')) {
        const declarations = new Map<string, string>();
        for (const decl of source.slice(tokenRe.lastIndex, source.indexOf('}', tokenRe.lastIndex)).split(';')) {
          const colon = decl.indexOf(':');
          if (colon !== -1) declarations.set(decl.slice(0, colon).trim(), decl.slice(colon + 1).trim());
        }
        if (declarations.size > 0) {
          const selector = pendingHeader.trim();
          const ids = (selector.match(/#[\w-]+/g) ?? []).length;
          const classesAndAttrs = (selector.match(/\.[\w-]+|\[[^\]]+\]/g) ?? []).length;
          const specificity = ids * 100 + classesAndAttrs * 10 + (selector === ':root' ? 10 : 0);
          rules.push({ selector, declarations, specificity, layered: layerStack.some(Boolean), order: order++ });
        }
      }
      braceDepth++;
      pendingHeader = null;
    } else if (token === '}') {
      braceDepth--;
      pendingHeader = null;
    } else {
      pendingHeader = token;
    }
  }
  return rules;
}

const allRules = parseRules(strippedCss);

function matchesSelector(selector: string, attrs: Record<string, string>): boolean {
  return selector.split(',').some((part) => {
    const s = part.trim();
    if (s === ':root') return true;
    const tokens = s.match(/\[data-(theme|oled|accent)='([^']+)'\]/g) ?? [];
    return tokens.length > 0 && tokens.every((t) => {
      const [, key, val] = t.match(/\[data-(theme|oled|accent)='([^']+)'\]/)!;
      return attrs[key] === val;
    });
  });
}

function cascade(attrs: Record<string, string>): Map<string, string> {
  const applicable = allRules
    .filter((r) => matchesSelector(r.selector, attrs))
    .sort((a, b) => Number(a.layered) - Number(b.layered) || a.specificity - b.specificity || a.order - b.order);
  const vars = new Map<string, string>();
  for (const rule of applicable) {
    for (const [k, v] of rule.declarations) vars.set(k, v);
  }
  return vars;
}

function expandVars(value: string, vars: Map<string, string>, seen = new Set<string>()): string {
  return value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
    if (seen.has(name)) throw new Error(`cycle resolving ${name}`);
    const raw = vars.get(name);
    if (raw === undefined) throw new Error(`unresolved custom property ${name}`);
    return expandVars(raw, vars, new Set(seen).add(name));
  });
}

function hslToSrgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100, ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = ln - c / 2;
  const rgb = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [rgb[0] + m, rgb[1] + m, rgb[2] + m];
}

function srgbToOklab([r, g, b]: [number, number, number]): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToSrgb([L, a, b]: [number, number, number]): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function parseColor(raw: string): [number, number, number] {
  const str = raw.trim();
  if (str === 'white') return [1, 1, 1];
  if (str === 'black') return [0, 0, 0];
  const hsl = str.match(/^(?:hsl\(\s*)?([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)?$/);
  if (hsl) return hslToSrgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));
  const mix = str.match(/^color-mix\(in (oklab|srgb),\s*(.+?)\s+([\d.]+)%,\s*(.+?)\)$/);
  if (mix) {
    const p = Number(mix[3]) / 100;
    const c1 = parseColor(mix[2]);
    const c2 = parseColor(mix[4]);
    if (mix[1] === 'srgb') {
      return [c1[0] * p + c2[0] * (1 - p), c1[1] * p + c2[1] * (1 - p), c1[2] * p + c2[2] * (1 - p)];
    }
    const l1 = srgbToOklab(c1), l2 = srgbToOklab(c2);
    return oklabToSrgb([
      l1[0] * p + l2[0] * (1 - p),
      l1[1] * p + l2[1] * (1 - p),
      l1[2] * p + l2[2] * (1 - p),
    ]);
  }
  throw new Error(`cannot parse color: ${raw}`);
}

function resolveColor(vars: Map<string, string>, name: string): [number, number, number] {
  const raw = vars.get(name);
  if (raw === undefined) throw new Error(`missing custom property ${name}`);
  return parseColor(expandVars(raw, vars));
}

function srgbContrast(a: [number, number, number], b: [number, number, number]): number {
  const lum = (rgb: [number, number, number]) =>
    0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('resolved theme cascade', () => {
  const accents = ['copper', 'green', 'purple', 'blue', 'monochrome'];
  const modes: Record<string, string>[] = [
    { theme: 'light' },
    { theme: 'dark' },
    { theme: 'dark', oled: 'true' },
  ];

  for (const mode of modes) {
    const label = mode.oled ? 'oled' : mode.theme;
    it(`${label}: page and card grounds match the mode's surface ladder`, () => {
      const vars = cascade({ ...mode, accent: 'copper' });
      const bg = resolveColor(vars, '--background');
      const card = resolveColor(vars, '--card');
      if (mode.oled) {
        expect(bg).toEqual([0, 0, 0]);
        // Untinted OLED card (30 6% 7%) — identical under every accent.
        const greenCard = resolveColor(cascade({ ...mode, accent: 'green' }), '--card');
        expect(greenCard).toEqual(card);
      } else if (mode.theme === 'dark') {
        expect(Math.max(...bg)).toBeLessThan(0.12);
        expect(Math.max(...card)).toBeLessThan(0.25);
      } else {
        expect(Math.min(...bg)).toBeGreaterThan(0.8);
      }
    });

    it.each(accents)('accent %s: on-surface and foreground meet WCAG AA on background and card', (accent) => {
      const vars = cascade({ ...mode, accent });
      const bg = resolveColor(vars, '--background');
      const card = resolveColor(vars, '--card');
      expect(srgbContrast(resolveColor(vars, '--md-sys-color-on-surface'), bg)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(srgbContrast(resolveColor(vars, '--md-sys-color-on-surface'), card)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(srgbContrast(resolveColor(vars, '--foreground'), bg)).toBeGreaterThanOrEqual(AA_TEXT);
    });
  }
});
