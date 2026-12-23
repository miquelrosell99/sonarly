#!/usr/bin/env node
// Design-token drift gate (RosellRamos DS audit 2026-10-15; namespace
// checks recast for the canonical --md-sys-color-* architecture in the
// 2026-10-19 single-track migration). Zero baseline — any
// drift fails immediately, no grandfathering. The web UI is class-driven
// (Tailwind tokens in tailwind.config.js + web/src/index.css), so the gate
// has two halves:
//
//   CSS (web/src/**/*.css):
//     1. every var(--token) resolves to a custom property defined in a stylesheet
//        (plus a JS-scoped allowlist for properties set via inline style from TS,
//        each entry self-checking that its owner file still sets it);
//     2. no bare color literal (#hex, rgb()/rgba(), hsl() with numeric args) —
//        comments are stripped first, so prose may mention hexes freely;
//     3. no px font-size;
//     4. no px border-radius except the 9999px full pill;
//     5. no color literal inside a var() fallback (var(--x, 0%) is honest;
//        var(--x, #fff) is a hardcoded color);
//     6. every --md-sys-color-* definition is a canonical Material You role
//        (law/spec.md §2 family + the registered fleet semantic trio) —
//        namespace hygiene per law/spec.md §1;
//     7. no legacy pre-migration token names survive (full alignment, no legacy-name aliases): the old role
//        vars (--bg-primary, --fg-primary/--fg-secondary, --surface-hover,
//        --rule, --danger), the old class stems (bg-bg-primary, text-muted,
//        border-rule, bg-accent, …), and the .theme-*/.accent-* class seam.
//        --accent/--muted themselves are canonical now (the shadcn alias
//        layer: hover surface / container).
//
//   TS/TSX (web/src/**/*.{ts,tsx}):
//     8. no raw Tailwind radii (rounded-sm/md/lg/xl/2xl/3xl and bare rounded,
//        directional variants included) — the rounded-* token family owns corners;
//     9. no default Tailwind palette hues (bg-slate-900, text-red-500, …);
//    10. no arbitrary color literals in class values (bg-[#fff]), no arbitrary
//        px/rem/em font sizes (text-[11px]);
//    11. no hardcoded canvas paint: fillStyle/strokeStyle assigned a plain
//        string literal (template literals interpolating token-derived values
//        are allowed — see SyncedLyricsEditor);
//    12. off-grid breakpoint variants (min-[640px]:) only at registered owner
//        files — the register entry must still exist (self-check);
//    13. the legacy class stems and theme/accent class seam from rule 7.
//
// The gate enforces token/shape/elevation-token values, alias color types,
// sourcing/hover/touch/appearance-seam rules statically. Judging composed
// visual appearance (which surfaces carry static shadows) stays an audit duty.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CSS_VAR_DEF_RE = /(--[a-z0-9-]+)\s*:/gi;
export const CSS_VAR_REF_RE = /var\(\s*(--[a-z0-9-]+)/gi;
export const CSS_COMMENT_RE = /\/\*[\s\S]*?\*\//g;

export const HEX_RE = /#[0-9a-fA-F]{3,8}\b/;
export const RGB_FN_RE = /\brgba?\(\s*\d/;
export const HSL_LITERAL_RE = /\bhsla?\(\s*\d/;
/** The tinted-alias seam (ruling 2026-12-09 "one seed, whole scheme"):
 *  surface aliases defined as color-mix tints of the accent seed over the
 *  palette's REGISTERED identity bases, plus the OLED untinted statics.
 *  The seed side is var-driven; the base literal is the palette data (the
 *  fleet recipe bases) — the one place a color literal is law, not drift. */
export const TINTED_ALIAS_RE =
  /^\s*--(background|foreground|card|card-foreground|popover|popover-foreground|muted|muted-foreground|accent-foreground|secondary-foreground|border|input|primary-foreground|destructive-foreground)\s*:\s*(color-mix\(in oklab,|hsl\()/;
export const PX_FONT_SIZE_RE = /font-size\s*:\s*-?[\d.]+px\b/i;
export const PX_BORDER_RADIUS_RE = /border-radius\s*:\s*([^;]*?)(-?[\d.]+px)\b/i;
export const VAR_FALLBACK_RE = /var\(([^)]*)\)/g;

// The canonical --md-sys-color-* role family (law/spec.md §2) plus the
// registered fleet semantic trio (success/warning/info — a documented
// namespace extension; the app's register records the decision) and the
// soft status-wash family added by rulings v2.0.4 (: {error,warning,success,info}-soft, the translucent rest fill
// of the soft-danger register. Definitions outside this set fail the gate
// (rule 6).
export const MD_SYS_COLOR_ROLES = new Set([
  'background', 'on-background', 'surface', 'on-surface',
  'surface-variant', 'on-surface-variant',
  'surface-dim', 'surface-bright',
  'surface-container-lowest', 'surface-container-low', 'surface-container',
  'surface-container-high', 'surface-container-highest',
  'inverse-surface', 'inverse-on-surface', 'inverse-primary',
  'primary', 'on-primary', 'primary-container', 'on-primary-container',
  'primary-hover', 'primary-pressed', 'primary-fixed', 'primary-fixed-dim',
  'on-primary-fixed', 'on-primary-fixed-variant',
  'secondary', 'on-secondary', 'secondary-container', 'on-secondary-container',
  'tertiary', 'on-tertiary', 'tertiary-container', 'on-tertiary-container',
  'error', 'on-error', 'error-container', 'on-error-container',
  'error-soft', 'success-soft', 'warning-soft', 'info-soft',
  'outline', 'outline-variant', 'scrim', 'shadow', 'surface-tint',
  'hover-overlay', 'focus-overlay', 'pressed-overlay',
  'success', 'warning', 'info',
]);

// Legacy pre-migration names — banned by the 2026-10-19 single-track
// migration (rule 7/13). The old role vars…
export const LEGACY_VAR_RE =
  /--(?:bg-primary|fg-primary|fg-secondary|surface-hover|rule|danger)\b/;
// …the old Tailwind class stems (bg-bg-primary, text-muted, border-rule,
// bg-accent, …)…
export const LEGACY_CLASS_RE =
  /\b(?:bg|text|border|ring|fill|stroke|divide|ring-offset)-(?:bg-primary|fg-primary|fg-secondary|surface-hover|rule|muted|accent|danger)\b/;
// …and the .theme-*/.accent-* class seam. The (?<!-) lookbehind spares the
// curated picker ramp vars (--accent-copper, registered identity values).
export const LEGACY_THEME_CLASS_RE =
  /(?<!-)\b(?:theme-(?:light|dark|oled)|accent-(?:copper|green|purple|blue|monochrome|cyan))\b/g;

// …and runtime token reads via getComputedStyle(...).getPropertyValue():
// the read string must cite a canonical role, not a legacy name.
export const LEGACY_TOKEN_READ_RE =
  /getPropertyValue\(\s*['"]--(?:bg-primary|fg-primary|fg-secondary|surface-hover|rule|danger)\b['"]\)/g;

// Raw Tailwind radii outside the token family (rounded-card/sheet/button/
// input/item/popover/full/none are the allowed vocabulary). Bare `rounded`
// (4px) is forbidden too — the item token is the smallest step.
export const RAW_RADIUS_RE =
  /(?<![\w/-])rounded(?:(?:-(?:t|b|l|r|s|e|tl|tr|bl|br))?-(?:sm|md|lg|xl|2xl|3xl))(?![\w/-])|(?<![\w/-])rounded(?![\w/-])/g;

// Default Tailwind palette hues with a numeric step. Canonical role names
// (background, surface, on-surface, outline, primary, error, …) deliberately
// do not collide with these.
export const PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke|from|to|via|divide|outline|decoration|placeholder|caret|accent|shadow)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?:\.\d)?\b/g;

// Arbitrary class values smuggling a color, or a px/rem/em font size.
export const ARBITRARY_COLOR_CLASS_RE = /\[[^]\s"'`]*(?:#[0-9a-fA-F]{3,8}\b|rgba?\()/g;
export const ARBITRARY_FONT_SIZE_RE = /\btext-\[[\d.]+(?:px|rem|em)\]/g;

// Canvas paint assigned a string. Template literals that interpolate a
// token-derived variable (e.g. `hsl(${fg} / 0.3)`) are allowed.
export const CANVAS_PAINT_RE = /\b(fillStyle|strokeStyle)\s*=\s*(`[^`]*`|'[^']*'|"[^"]*")/g;

// Breakpoint variants outside the spec grid (480/768/1024/1440 in
// tailwind.config.js). Off-grid boundaries survive only at the owner files
// registered in .agents/design-overrides.md (self-checked below).
export const OFFGRID_VARIANT_RE = /(?:^|[\s"'`(])((?:min|max)-\[(\d+)px\]):/g;

// CSS custom properties set from TS via inline style — allowed, but each
// entry self-checks that its owner file still sets the property.
export const JS_SET_VARS = {
  '--stagger': ['MonthlyActivityChart.tsx', 'format.ts'],
  '--now-playing-color': ['Layout.tsx'],
  '--slider-fill': ['AutoDjTunePopover.tsx', 'SettingsPlayback.tsx', 'PlayerControls.tsx'],
};

// Off-grid breakpoint boundary → owner files (mirrors the register entry
// "Off-grid breakpoint usages" in .agents/design-overrides.md).
export const OFFGRID_ALLOWLIST = {
  '420': ['TopBar.tsx', 'HeroStats.tsx'],
  '640': ['TopBar.tsx', 'StatisticsView.tsx'],
  '1280': ['StatisticsView.tsx'],
};

// Canonical M3 elevation shadows (law/spec.md §5, rulings.mjs SCALES.elevation).
// Theme-independent; must be defined in index.css verbatim so every shadow-*
// token resolves to the law's recipe and never to a Tailwind default shadow.
export const ELEVATION_VALUES = {
  '--elevation-0': 'none',
  '--elevation-1': '0 1px 2px 0 rgb(0 0 0 / 30%), 0 1px 3px 1px rgb(0 0 0 / 15%)',
  '--elevation-2': '0 1px 2px 0 rgb(0 0 0 / 30%), 0 2px 6px 2px rgb(0 0 0 / 15%)',
  '--elevation-3': '0 1px 3px 0 rgb(0 0 0 / 30%), 0 4px 8px 3px rgb(0 0 0 / 15%)',
  '--elevation-4': '0 2px 3px 0 rgb(0 0 0 / 30%), 0 6px 10px 4px rgb(0 0 0 / 15%)',
  '--elevation-5': '0 4px 4px 0 rgb(0 0 0 / 30%), 0 8px 12px 6px rgb(0 0 0 / 15%)',
};

// Shape tokens asserted in tailwind.config.js (law/spec.md §5 shape scale).
export const EXPECTED_RADII = {
  card: '20px',
  sheet: '28px',
  dialog: '16px',
  button: '9999px',
  input: '12px',
  item: '8px',
  popover: '4px',
};

// Self-hover scale on interactive controls is banned by the hover register
// (law/spec.md §4: state layer / brightness hover, press scale only). Cover
// zoom rides group-hover/card on Card.tsx and never matches HOVER_SCALE_RE.
// Every allowlisted exception must also be named (file + token) in
// .agents/design-overrides.md — verified in the self-checks below.
export const HOVER_SCALE_ALLOWLIST = {};

// Tailwind default shadows + arbitrary box-shadow utilities bypass the
// --elevation-* tokens (shadow-card/popover/modal/overlay/none are allowed).
export const RAW_SHADOW_RE =
  /(?<![\w-])shadow-(?:sm|md|lg|xl|2xl|inner)(?![\w-])|(?<![\w-])shadow-\[[^\]]*\]/g;
export const HOVER_SHADOW_RE = /(?<![\w-])hover:shadow-(?!none\b)[\w-]+/g;
export const ARBITRARY_RADIUS_RE = /(?<![\w-])rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br))?-\[[^\]]*\]/g;
export const BARE_DIALOG_RE =
  /\bwindow\.(?:confirm|alert|prompt)\s*\(|(?<![.\w])(?:confirm|alert|prompt)\s*\(/g;
export const BANNED_UI_IMPORT_RE =
  /(?:\bfrom|\bimport)\s*\(?\s*['"](?:@mui(?:\/[^'"]*)?|antd(?:\/[^'"]*)?|@chakra-ui(?:\/[^'"]*)?|react-bootstrap)['"]/g;
export const APPEARANCE_WRITE_RE =
  /setAttribute\(\s*['"]data-(?:theme|accent|oled)['"]|dataset\.(?:theme|accent|oled)\s*=/g;
export const HOVER_SCALE_RE = /(?<![\w-])hover:scale-(?!100\b)[\w.[\]]+/g;
export const ACCENT_HOVER_FILL_RE = /(?<![\w-])hover:bg-primary(?:\/[\d.]+)?(?![\w-])/g;

export const EXPECTED_SHADOWS = {
  card: 'var(--elevation-1)',
  popover: 'var(--elevation-2)',
  modal: 'var(--elevation-3)',
  overlay: 'var(--elevation-3)',
  none: 'var(--elevation-0)',
};

// Canonical static card components must carry level-1 shadow-card at rest
// (law/spec.md §5 owner ruling: M3 level-1 on static cards/rails, never
// growing on hover — hover growth is already banned by tsx/hover-shadow).
export const STATIC_CARD_OWNERS = [
  'src/features/entities/Card.tsx',
  'src/features/settings/components/SettingsCard.tsx',
  'src/features/admin/components/StatCard.tsx',
  'src/features/statistics/components/statistics-view/SectionCard.tsx',
  'src/features/statistics/components/MonthlyActivityChart.tsx',
  'src/features/statistics/components/statistics-view/HeroStats.tsx',
];
export const SUB48_MIN_SIZE_RE = /\bmin-(?:h|w)-\[(\d+(?:\.\d+)?)(px|rem)\]/g;
export const COARSE_44_RE =
  /pointer:coarse\)\]:(?:min-)?[hw]-11\b|(?<![\w-])coarse:(?:min-)?[hw]-11\b/g;

export const APPEARANCE_WRITER_FILE = 'src/stores/themeStore.ts';

const COLOR_FN_RE = /^(?:color-mix|hsl|rgb|oklch|oklab|lab|lch)\(/i;


// Extract raw <button ...> opening tags (quote- and brace-aware so className
// expressions spanning quotes or nested JSX braces are captured whole).
export function buttonOpeningTags(source) {
  const out = [];
  const re = /<button(?=[\s>])/g;
  for (const m of source.matchAll(re)) {
    let i = m.index + m[0].length, depth = 0, quote = null;
    for (; i < source.length; i++) {
      const c = source[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) { i++; break; }
    }
    out.push({ text: source.slice(m.index, i), index: m.index });
  }
  return out;
}

function lastVariantBase(token) {
  let depth = 0, lastColon = -1;
  for (let i = 0; i < token.length; i++) {
    if (token[i] === '[') depth++;
    else if (token[i] === ']') depth--;
    else if (token[i] === ':' && depth === 0) lastColon = i;
  }
  return token.slice(lastColon + 1);
}

function normalizeCssValue(value) {
  return value.trim().replace(/\s+/g, ' ');
}

function isColorValue(value) {
  const v = normalizeCssValue(value);
  return COLOR_FN_RE.test(v) || HEX_RE.test(v);
}

// Collect every custom-property definition value in CSS (comments stripped).
function collectVarDefinitions(cssTexts) {
  const defs = new Map();
  for (const text of cssTexts) {
    const clean = text.replace(CSS_COMMENT_RE, '');
    for (const m of clean.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      const val = normalizeCssValue(m[2]);
      if (!defs.has(m[1])) defs.set(m[1], new Set());
      defs.get(m[1]).add(val);
    }
  }
  return defs;
}

// Resolve pure var(--x) chains to their terminal definition values across
// all theme/accent branches so Tailwind color-expression types can be checked.
export function resolveVarValues(defs, name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  const next = new Set(seen).add(name);
  const out = new Set();
  for (const val of defs.get(name) ?? []) {
    const wrapMatch = /^var\((--[a-z0-9-]+)\)$/i.exec(val);
    if (wrapMatch) {
      for (const terminal of resolveVarValues(defs, wrapMatch[1], next)) out.add(terminal);
    } else {
      out.add(val);
    }
  }
  return out;
}

function expandVarChain(value, defs) {
  let current = value;
  for (let depth = 0; depth < 10 && current.includes('var('); depth++) {
    current = current.replace(/var\((--[\w-]+)\)/g, (_, name) => {
      const vals = [...resolveVarValues(defs, name)];
      return vals[0] ?? '';
    });
  }
  return current;
}

const GENERATED_DIRS = new Set(['contract']);

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!GENERATED_DIRS.has(entry.name)) yield* walk(path);
    } else {
      yield path;
    }
  }
}

export function collectDrift(webRoot, options = {}) {
  const root = resolve(webRoot);
  const srcDir = join(root, 'src');
  const violations = [];
  const stats = { tsFiles: 0, cssFiles: 0, cssVars: 0 };

  const files = [...walk(srcDir)].filter((f) => /\.(ts|tsx|css)$/.test(f) && !f.endsWith('.d.ts'));
  const cssFiles = files.filter((f) => f.endsWith('.css'));
  const tsFiles = files.filter((f) => /\.tsx?$/.test(f));
  stats.tsFiles = tsFiles.length;
  stats.cssFiles = cssFiles.length;

  const sources = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
  const rel = (f) => relative(root, f);

  const eachLine = (file, source, check) => {
    let offset = 0;
    for (const [index, line] of source.split('\n').entries()) {
      check(line, index + 1, offset);
      offset += line.length + 1;
    }
  };

  // ---- CSS half -----------------------------------------------------------

  const definedVars = new Set();
  for (const file of cssFiles) {
    for (const match of sources.get(file).matchAll(CSS_VAR_DEF_RE)) {
      definedVars.add(match[1]);
    }
  }
  stats.cssVars = definedVars.size;

  for (const file of cssFiles) {
    // Comments stripped: prose may document spec hexes freely.
    const source = sources.get(file).replace(CSS_COMMENT_RE, '');
    const fileRel = rel(file);

    for (const match of source.matchAll(CSS_VAR_REF_RE)) {
      const name = match[1];
      if (!definedVars.has(name) && !(name in JS_SET_VARS)) {
        violations.push({
          rule: 'css/unresolved-var',
          file: fileRel,
          line: lineNumberAt(source, match.index),
          snippet: name,
        });
      }
    }

    // Rule 6: --md-sys-color-* definitions must be canonical roles.
    for (const match of source.matchAll(CSS_VAR_DEF_RE)) {
      const name = match[1];
      if (!name.startsWith('--md-sys-color-')) continue;
      const role = name.slice('--md-sys-color-'.length);
      if (!MD_SYS_COLOR_ROLES.has(role)) {
        violations.push({
          rule: 'css/md-sys-namespace',
          file: fileRel,
          line: lineNumberAt(source, match.index),
          snippet: name,
        });
      }
    }

    // Rule 7: legacy pre-migration names must not survive in CSS.
    for (const match of source.matchAll(new RegExp(LEGACY_VAR_RE.source, 'g'))) {
      violations.push({
        rule: 'css/legacy-token',
        file: fileRel,
        line: lineNumberAt(source, match.index),
        snippet: match[0],
      });
    }
    for (const match of source.matchAll(new RegExp(LEGACY_CLASS_RE.source, 'g'))) {
      violations.push({
        rule: 'css/legacy-class',
        file: fileRel,
        line: lineNumberAt(source, match.index),
        snippet: match[0],
      });
    }
    for (const match of source.matchAll(LEGACY_THEME_CLASS_RE)) {
      violations.push({
        rule: 'css/legacy-class',
        file: fileRel,
        line: lineNumberAt(source, match.index),
        snippet: match[0],
      });
    }

    eachLine(file, source, (line, lineNo) => {
      const tintedAlias = TINTED_ALIAS_RE.test(line);
      const elevMatch = /--elevation-(\d)\s*:\s*([^;]+);/.exec(line);
      const canonicalElevation =
        elevMatch && ELEVATION_VALUES[`--elevation-${elevMatch[1]}`] === elevMatch[2].trim().replace(/\s+/g, ' ');
      if (
        !tintedAlias &&
        !canonicalElevation &&
        (HEX_RE.test(line) || RGB_FN_RE.test(line) || HSL_LITERAL_RE.test(line))
      ) {
        violations.push({ rule: 'css/color-literal', file: fileRel, line: lineNo, snippet: line });
      }
      for (const bs of line.matchAll(/box-shadow\s*:\s*([^;}]+)/gi)) {
        const val = bs[1].trim();
        if (val !== 'none' && !/^var\(--elevation-\d\)$/.test(val)) {
          violations.push({
            rule: 'css/raw-box-shadow',
            file: fileRel,
            line: lineNo,
            snippet: bs[0],
          });
        }
      }
      if (PX_FONT_SIZE_RE.test(line)) {
        violations.push({ rule: 'css/px-font-size', file: fileRel, line: lineNo, snippet: line });
      }
      const radius = PX_BORDER_RADIUS_RE.exec(line);
      if (radius && radius[2] !== '9999px' && radius[2] !== '0px') {
        violations.push({ rule: 'css/px-border-radius', file: fileRel, line: lineNo, snippet: line });
      }
      for (const match of line.matchAll(VAR_FALLBACK_RE)) {
        if (HEX_RE.test(match[1]) || RGB_FN_RE.test(match[1]) || HSL_LITERAL_RE.test(match[1])) {
          violations.push({
            rule: 'css/color-literal-in-fallback',
            file: fileRel,
            line: lineNo,
            snippet: match[0],
          });
        }
      }
    });
  }

  // Canonical --elevation-* definitions + 48px hit-area floor in CSS.
  const defs = collectVarDefinitions(cssFiles.map((f) => sources.get(f)));
  for (const [name, expected] of Object.entries(ELEVATION_VALUES)) {
    const values = defs.get(name);
    if (!values || values.size !== 1 || !values.has(expected)) {
      violations.push({
        rule: 'css/elevation-token-value',
        file: 'src/index.css',
        line: 0,
        snippet: `${name} must be defined as ${expected}`,
      });
    }
  }
  const combinedCss = cssFiles.map((f) => sources.get(f).replace(CSS_COMMENT_RE, '')).join('\n');
  const hitAreaBlock = /\.hit-area::after\s*\{([^}]*)\}/.exec(combinedCss)?.[1] ?? '';
  if (!/width\s*:\s*3rem\b/.test(hitAreaBlock) || !/height\s*:\s*3rem\b/.test(hitAreaBlock)) {
    violations.push({
      rule: 'css/hit-area-floor',
      file: 'src/index.css',
      line: 0,
      snippet: '.hit-area::after must keep width: 3rem and height: 3rem (48px floor)',
    });
  }
  const touch48Block = /\.touch-48\s*\{([^}]*)\}/.exec(combinedCss.replace(/@media\s*\(pointer:\s*coarse\)\s*\{/g, ''))?.[1] ?? '';
  if (!/height\s*:\s*3rem\b/.test(touch48Block) || !/width\s*:\s*3rem\b/.test(touch48Block)) {
    violations.push({
      rule: 'css/touch-48-floor',
      file: 'src/index.css',
      line: 0,
      snippet: '.touch-48 must keep height: 3rem and width: 3rem on coarse pointers',
    });
  }

  const themePath = join(root, 'src/styles/generated/tailwind-theme.css');
  if (existsSync(themePath)) {
    const themeCss = readFileSync(themePath, 'utf8').replace(CSS_COMMENT_RE, '');
    const themeBlock = /@theme\s*\{([\s\S]*?)\n\}/.exec(themeCss)?.[1] ?? '';
    const decls = [...themeBlock.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]);
    const radii = Object.fromEntries(
      decls.filter(([k]) => k.startsWith('--radius-')).map(([k, v]) => [k.slice('--radius-'.length), v]),
    );
    for (const [key, expected] of Object.entries(EXPECTED_RADII)) {
      if (radii[key] !== expected) {
        violations.push({
          rule: 'tailwind/radius-token',
          file: 'src/styles/generated/tailwind-theme.css',
          line: 0,
          snippet: `--radius-${key} must be '${expected}' (got ${radii[key] ?? 'missing'})`,
        });
      }
    }
    const shadows = Object.fromEntries(
      decls.filter(([k]) => k.startsWith('--shadow-')).map(([k, v]) => [k.slice('--shadow-'.length), v]),
    );
    for (const [key, expected] of Object.entries(EXPECTED_SHADOWS)) {
      if (shadows[key] !== expected) {
        violations.push({
          rule: 'tailwind/elevation-mapping',
          file: 'src/styles/generated/tailwind-theme.css',
          line: 0,
          snippet: `--shadow-${key} must be '${expected}' (got ${shadows[key] ?? 'missing'})`,
        });
      }
    }
    for (const [name, expr] of decls) {
      if (!name.startsWith('--color-')) continue;
      const expanded = expandVarChain(expr, defs);
      if (!expanded || expanded.includes('var(') || expr.includes('<alpha-value>') || !isColorValue(expanded)) {
        violations.push({
          rule: 'css/tailwind-color-type',
          file: 'src/styles/generated/tailwind-theme.css',
          line: 0,
          snippet: `${name}: ${expr} did not resolve to a full <color> (got ${expanded})`,
        });
      }
    }
  } else {
    violations.push({
      rule: 'tailwind/theme-missing',
      file: 'src/styles/generated/tailwind-theme.css',
      line: 0,
      snippet: 'generated Tailwind v4 @theme file missing — run pnpm brand:gen',
    });
  }

  // ---- TS/TSX half --------------------------------------------------------

  for (const file of tsFiles) {
    const source = sources.get(file);
    const fileRel = rel(file);
    const base = file.split('/').pop();

    for (const match of source.matchAll(new RegExp(RAW_RADIUS_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/raw-radius', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(PALETTE_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/default-palette', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(ARBITRARY_COLOR_CLASS_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/arbitrary-color-class', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(ARBITRARY_FONT_SIZE_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/arbitrary-font-size', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(CANVAS_PAINT_RE.source, 'g'))) {
      const value = match[2];
      if (value.startsWith('`') && value.includes('${')) continue;
      violations.push({ rule: 'tsx/canvas-paint-literal', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(OFFGRID_VARIANT_RE.source, 'g'))) {
      const [, variant, boundary] = match;
      const allowed = OFFGRID_ALLOWLIST[boundary]?.some((owner) => base === owner);
      if (!allowed) {
        violations.push({ rule: 'tsx/off-grid-breakpoint', file: fileRel, line: lineNumberAt(source, match.index), snippet: variant });
      }
    }

    // Rule 13: legacy class stems and the .theme-*/.accent-* class seam.
    for (const match of source.matchAll(new RegExp(LEGACY_CLASS_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/legacy-class', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(LEGACY_THEME_CLASS_RE)) {
      violations.push({ rule: 'tsx/legacy-class', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    // Rule 13: runtime getPropertyValue reads must cite canonical roles.
    for (const match of source.matchAll(LEGACY_TOKEN_READ_RE)) {
      violations.push({ rule: 'tsx/legacy-token-read', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }

    const isTest = /\.(?:test|spec)\.[jt]sx?$/.test(file);
    for (const [re, rule] of [
      [RAW_SHADOW_RE, 'tsx/raw-shadow'],
      [HOVER_SHADOW_RE, 'tsx/hover-shadow'],
      [ARBITRARY_RADIUS_RE, 'tsx/arbitrary-radius'],
    ]) {
      for (const match of source.matchAll(new RegExp(re.source, 'g'))) {
        violations.push({ rule, file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
      }
    }
    for (const match of source.matchAll(new RegExp(HOVER_SCALE_RE.source, 'g'))) {
      if (HOVER_SCALE_ALLOWLIST[base]?.includes(match[0])) continue;
      violations.push({ rule: 'tsx/hover-scale', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(ACCENT_HOVER_FILL_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/accent-hover-fill', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const match of source.matchAll(new RegExp(SUB48_MIN_SIZE_RE.source, 'g'))) {
      const px = match[2] === 'rem' ? Number(match[1]) * 16 : Number(match[1]);
      if (px < 48) {
        violations.push({ rule: 'tsx/sub-48-min-size', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
      }
    }
    for (const match of source.matchAll(new RegExp(COARSE_44_RE.source, 'g'))) {
      violations.push({ rule: 'tsx/coarse-sub-48-size', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
    }
    for (const tag of buttonOpeningTags(source)) {
      if (/\bhit-area\b/.test(tag.text)) continue;
      const badTokens = (tag.text.match(/[^\s"'`]+/g) ?? []).filter((t) => /^(min-)?[hw]-11$/.test(lastVariantBase(t)));
      for (const tok of new Set(badTokens)) {
        violations.push({ rule: 'tsx/button-44px-box', file: fileRel, line: lineNumberAt(source, tag.index), snippet: tok });
      }
    }
    if (!isTest) {
      for (const match of source.matchAll(new RegExp(BARE_DIALOG_RE.source, 'g'))) {
        violations.push({ rule: 'tsx/bare-dialog', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
      }
      if (!fileRel.split('\\').join('/').startsWith('src/components/ui/kit/')) {
        for (const m of source.matchAll(/(?:from|import)\s*\(?\s*['"](react-aria-components|lucide-react)['"]/g)) {
          violations.push({ rule: 'tsx/kit-foundation-import', file: fileRel, line: lineNumberAt(source, m.index), snippet: m[1] });
        }
      }
      for (const m of source.matchAll(/['"]mdi-[a-z0-9-]+['"]/g)) {
        violations.push({ rule: 'tsx/legacy-mdi-icon', file: fileRel, line: lineNumberAt(source, m.index), snippet: m[0] });
      }
      for (const match of source.matchAll(new RegExp(BANNED_UI_IMPORT_RE.source, 'g'))) {
        violations.push({ rule: 'tsx/banned-ui-lib', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
      }
      if (fileRel.split('\\').join('/') !== APPEARANCE_WRITER_FILE) {
        for (const match of source.matchAll(new RegExp(APPEARANCE_WRITE_RE.source, 'g'))) {
          violations.push({ rule: 'tsx/appearance-writer', file: fileRel, line: lineNumberAt(source, match.index), snippet: match[0] });
        }
      }
    }
  }

  // Single runtime appearance writer must still exist and write the seam.
  const writerFile = tsFiles.find((f) => rel(f) === APPEARANCE_WRITER_FILE);
  if (!writerFile || !new RegExp(APPEARANCE_WRITE_RE.source).test(sources.get(writerFile))) {
    violations.push({
      rule: 'appearance/orphaned-writer',
      file: APPEARANCE_WRITER_FILE,
      line: 0,
      snippet: 'single runtime appearance writer not found — update the canonical owner deliberately',
    });
  }
  if (!tsFiles.some((f) => rel(f) === 'src/appearance-bootstrap-parity.test.ts')) {
    violations.push({
      rule: 'appearance/parity-test-missing',
      file: 'src/appearance-bootstrap-parity.test.ts',
      line: 0,
      snippet: 'appearance bootstrap parity test missing (seam law requires parity proof)',
    });
  }

  // Catalog Button keeps its invisible 48px touch overlay (after:h-12 w-12).
  const catalogButton = tsFiles.find((f) => rel(f) === 'src/components/ui/kit/buttonVariants.ts');
  if (!catalogButton || !sources.get(catalogButton).includes('after:h-12') || !sources.get(catalogButton).includes('after:w-12')) {
    violations.push({
      rule: 'catalog/button-touch-overlay',
      file: 'src/components/ui/kit/buttonVariants.ts',
      line: 0,
      snippet: 'catalog Button lost its after:h-12 after:w-12 (48px) touch overlay',
    });
  }

  for (const owner of STATIC_CARD_OWNERS) {
    const ownerFile = tsFiles.find((f) => rel(f) === owner);
    if (!ownerFile || !sources.get(ownerFile).includes('shadow-card')) {
      violations.push({
        rule: 'tsx/static-card-elevation',
        file: owner,
        line: 0,
        snippet: 'canonical static card must keep level-1 shadow-card at rest (law/spec.md §5)',
      });
    }
  }

  if (!existsSync(join(root, 'components.json'))) {
    violations.push({
      rule: 'catalog/components-json-missing',
      file: 'components.json',
      line: 0,
      snippet: 'components.json missing — shadcn catalog adoption is required',
    });
  }

  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of Object.keys(deps)) {
      if (name === 'shadcn' || name === 'antd' || name === 'react-bootstrap' || name.startsWith('@mui/') || name.startsWith('@chakra-ui/')) {
        violations.push({
          rule: 'pkg/banned-dependency',
          file: 'package.json',
          line: 0,
          snippet: `${name} — shadcn is copy-in only; MUI/Ant/Chakra/banned libs are forbidden`,
        });
      }
    }
  }

  // ---- Allowlist self-checks ----------------------------------------------

  // A JS-set var's owner file must still set the property.
  for (const [prop, owners] of Object.entries(JS_SET_VARS)) {
    for (const owner of owners) {
      const ownerPath = tsFiles.find((f) => f.endsWith(`/${owner}`));
      if (!ownerPath || !sources.get(ownerPath).includes(prop)) {
        violations.push({
          rule: 'allowlist/orphaned-js-var',
          file: `(allowlist) ${prop} → ${owner}`,
          line: 0,
          snippet: 'owner file no longer sets this property — remove the entry from JS_SET_VARS',
        });
      }
    }
  }

  // An off-grid boundary must still be registered.
  const registerPath =
    options.registerPath ?? join(resolve(root, '..'), '.agents', 'design-overrides.md');
  const register = existsSync(registerPath) ? readFileSync(registerPath, 'utf8') : '';
  for (const boundary of Object.keys(OFFGRID_ALLOWLIST)) {
    if (!register.includes(`min-[${boundary}px]`)) {
      violations.push({
        rule: 'allowlist/orphaned-breakpoint',
        file: `(allowlist) min-[${boundary}px]`,
        line: 0,
        snippet: 'boundary missing from .agents/design-overrides.md — re-register or remove from OFFGRID_ALLOWLIST',
      });
    }
  }

  // Hover-scale allowlist entries must still be used and named in the register.
  for (const [fileName, tokens] of Object.entries(HOVER_SCALE_ALLOWLIST)) {
    const owners = tsFiles.filter((f) => f.split(/[\\/]/).pop() === fileName);
    for (const token of tokens) {
      const stillUsed = owners.some((f) => sources.get(f).includes(token));
      if (!stillUsed || !register.includes(fileName) || !register.includes(token)) {
        violations.push({
          rule: 'allowlist/orphaned-hover-scale',
          file: `(allowlist) ${fileName} → ${token}`,
          line: 0,
          snippet: 'hover-scale exception needs a live owner usage AND a register entry citing both',
        });
      }
    }
  }

  return { ok: violations.length === 0, violations, stats };
}

function lineNumberAt(source, index) {
  return source.slice(0, index).split('\n').length;
}

export function formatReport(result) {
  const lines = ['Design-token drift check:'];
  lines.push(
    `  ${result.stats.tsFiles} TS/TSX files, ${result.stats.cssFiles} CSS files, ${result.stats.cssVars} custom properties scanned`,
  );
  if (result.violations.length === 0) {
    lines.push('  no drift — all checks pass');
    return lines.join('\n');
  }
  lines.push('');
  lines.push(`  ${result.violations.length} violation(s):`);
  for (const v of result.violations) {
    const loc = v.line > 0 ? `${v.file}:${v.line}` : v.file;
    lines.push(`  ✗ [${v.rule}] ${loc} — ${v.snippet.trim().slice(0, 120)}`);
  }
  return lines.join('\n');
}

const invokedDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const webRoot = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const result = collectDrift(webRoot);
    console.log(formatReport(result));
    if (!result.ok) {
      console.error('\ntoken-drift: drift detected.');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`token-drift: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  }
}
