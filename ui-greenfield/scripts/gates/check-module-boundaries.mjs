#!/usr/bin/env node
/**
 * Structure and module-boundary gate for the Vite React app (app-development
 * modularity/codebase-organizer + Sonarly module boundary model):
 *
 *  1. Feature dirs belong to exactly one MODULES context; layer-first dumping
 *     directories (api/, domain/, utils/, app/, screens/, services/...) are
 *     forbidden directly under src/, and src/ contains no empty directories.
 *  2. Imports into src/ never use barrels: no index.ts(x) files in src/ and no
 *     import resolving to an index module or kit directory.
 *  3. Headless foundation (react-aria, react-stately, lucide-react) may only be
 *     imported inside components/ui/kit/; Radix/Base UI are banned everywhere.
 *  4. Imports under components/ may only land on concrete kit leaf files.
 *  5. Dependency direction is shared -> features -> root composition:
 *     files in lib/, components/, stores/, styles/, test/ never import features
 *     at runtime (type-only imports from PUBLIC_LEAVES allowed for contracts).
 *     Only root src/App.tsx and src/main.tsx compose arbitrary features.
 *  6. Cross-context feature imports require an ALLOWED_CROSS pair and an
 *     explicit PUBLIC_LEAVES target (including shell -> other context edges).
 *
 * Run: node scripts/gates/check-module-boundaries.mjs [--root <app-dir>]
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const MODULES = {
  playback: ['library', 'player'],
  curation: ['playlists'],
  system: ['settings', 'shell', 'command-palette'],
};

export const ALLOWED_CROSS = [
  ['curation', 'playback'],
  ['playback', 'curation'],
  ['system', 'playback'],
  ['system', 'curation'],
];

/** Public cross-context leaves, paths relative to src with .js suffix (like Sonarly web gate). */
export const PUBLIC_LEAVES = [
  'features/library/api/catalogQueries.js',
  'features/library/components/TrackTable.js',
  'features/library/domain/format.js',
  'features/library/domain/types.js',
  'features/player/PlayerBar.js',
  'features/playlists/api/playlistQueries.js',
  'features/playlists/components/PlaylistDialogs.js',
  'features/settings/api/profileQueries.js',
];

export const ALLOWED_TOP_LEVEL_DIRS = new Set(['components', 'features', 'lib', 'stores', 'styles', 'test']);
export const FORBIDDEN_TOP_LEVEL_DIRS = new Set(['api', 'domain', 'utils', 'hooks', 'app', 'screens', 'services', 'models', 'widgets']);

const FOUNDATION_PKG_RE = /^(?:react-aria-components|react-aria|react-stately|lucide-react)(?:\/|$)/;
const BANNED_FOUNDATION_RE = /^(?:@radix-ui\/|@base-ui\/|@base-ui-components\/)/;
const ROOT_COMPOSITION_FILES = new Set(['App.tsx', 'main.tsx']);

const ctxOf = (dir) => {
  for (const [ctx, dirs] of Object.entries(MODULES)) if (dirs.includes(dir)) return ctx;
  return null;
};

const walkFiles = (dir, out = []) => {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walkFiles(p, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(p);
  }
  return out;
};

const walkDirs = (dir, out = []) => {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      out.push(p);
      walkDirs(p, out);
    }
  }
  return out;
};

const hasAnyFile = (dir) => {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory() ? hasAnyFile(p) : true) return true;
  }
  return false;
};

const withJsExt = (relPath) => `${relPath.replace(/\.(ts|tsx|js)$/, '')}.js`;

/** Match import statements, recording whether they are type-only. */
function findImports(src) {
  const out = [];
  const re = /(?:import\s+(?:type\s+)?[^;'"]*?\s+from\s*|export\s+(?:type\s+)?[^;'"]*?\s+from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
  for (const m of src.matchAll(re)) {
    const full = m[0];
    const isTypeOnly = /^import\s+type\b/.test(full.trim()) || /^export\s+type\b/.test(full.trim());
    out.push({ spec: m[1], index: m.index, isTypeOnly });
  }
  return out;
}

/** Returns { violations, unassigned } for app root (containing src/). */
export function checkModuleBoundaries(appRoot) {
  const srcRoot = join(appRoot, 'src');
  const featuresRoot = join(srcRoot, 'features');
  const violations = [];
  const unassigned = new Set();

  if (!existsSync(srcRoot)) return { violations: ['src/ missing'], unassigned: [] };

  for (const entry of readdirSync(srcRoot)) {
    const p = join(srcRoot, entry);
    if (!statSync(p).isDirectory()) continue;
    if (FORBIDDEN_TOP_LEVEL_DIRS.has(entry) || !ALLOWED_TOP_LEVEL_DIRS.has(entry)) {
      violations.push(`src/${entry} layer-bucket-dir (Vite src allows only ${[...ALLOWED_TOP_LEVEL_DIRS].join(', ')})`);
    }
  }
  for (const d of walkDirs(srcRoot)) {
    if (!hasAnyFile(d)) {
      violations.push(`${relative(appRoot, d).replace(/\\/g, '/')}/ empty-dir`);
    }
  }

  if (existsSync(featuresRoot)) {
    for (const dir of readdirSync(featuresRoot)) {
      if (!statSync(join(featuresRoot, dir)).isDirectory()) continue;
      if (ctxOf(dir) === null) unassigned.add(dir);
    }
  }

  const files = walkFiles(srcRoot);
  const publicLeaves = new Set(PUBLIC_LEAVES);
  const allowed = new Set(ALLOWED_CROSS.map(([a, b]) => `${a}->${b}`));
  const allRelFiles = files.map((f) => relative(srcRoot, f).replace(/\\/g, '/'));
  const fileSet = new Set(allRelFiles);

  for (const relFile of files) {
    const relSrc = relative(srcRoot, relFile).replace(/\\/g, '/');
    const relApp = `src/${relSrc}`;
    const isKit = relSrc.startsWith('components/ui/kit/');
    const src = readFileSync(relFile, 'utf8');

    if (/(^|\/)index\.tsx?$/.test(relSrc)) {
      violations.push(`${relApp} barrel-file (import concrete leaves; no index.ts(x) modules in src/)`);
    }

    for (const imp of findImports(src)) {
      const { spec, isTypeOnly } = imp;
      const lineNo = src.slice(0, imp.index).split('\n').length;
      const where = `${relApp}:${lineNo}`;

      if (BANNED_FOUNDATION_RE.test(spec)) {
        violations.push(`${where} forbidden-headless-foundation (${spec})`);
        continue;
      }
      if (FOUNDATION_PKG_RE.test(spec) && !isKit) {
        violations.push(`${where} foundation-outside-kit (${spec} — import kit leaves)`);
      }

      if (spec.includes('components/ui')) {
        const uiIdx = spec.indexOf('components/ui');
        const tail = spec.slice(uiIdx + 'components/ui'.length);
        if (tail === '' || tail === '/kit' || (tail.startsWith('/') && !tail.startsWith('/kit/'))) {
          violations.push(`${where} non-kit-leaf-import (${spec} — import concrete leaves from components/ui/kit/)`);
        }
      }

      let target = null;
      if (spec.startsWith('@/')) target = normalize(join(srcRoot, spec.slice(2)));
      else if (spec.startsWith('.')) target = normalize(join(dirname(relFile), spec));
      if (target === null) continue;

      const relTarget = relative(srcRoot, target).replace(/\\/g, '/');
      const specStem = (spec.split('/').pop() ?? '').replace(/\.(js|ts|tsx)$/, '');
      const targetRelWithExt = `${relTarget.replace(/\.(js|ts|tsx|css)$/, '')}`;
      const resolvesToIndex = targetRelWithExt.endsWith('/index') || targetRelWithExt === 'index' ||
        fileSet.has(`${targetRelWithExt}/index.ts`) || fileSet.has(`${targetRelWithExt}/index.tsx`);
      const isCssSpec = spec.endsWith('.css');
      const isBarrelSpec = !isCssSpec && (specStem === 'index' || resolvesToIndex);
      if (isBarrelSpec) {
        violations.push(`${where} barrel-import (${spec} — import a concrete leaf module)`);
        continue;
      }

      if (target.startsWith(featuresRoot + '/')) {
        const toDir = target.slice(featuresRoot.length + 1).split('/')[0];
        const toCtx = ctxOf(toDir);
        if (toCtx === null) {
          unassigned.add(toDir);
          continue;
        }

        const fromMatch = relSrc.match(/^features\/([^/]+)\//);
        const fromDir = fromMatch ? fromMatch[1] : null;
        const fromCtx = fromDir ? ctxOf(fromDir) : null;

        if (fromDir === null) {
          if (ROOT_COMPOSITION_FILES.has(relSrc)) continue;
          if (isTypeOnly && publicLeaves.has(withJsExt(relTarget))) continue;
          violations.push(`${where} shared-imports-feature (${relSrc} -> ${spec} — shared code must not depend on features)`);
          continue;
        }

        if (fromCtx === toCtx) continue;
        if (toDir === 'shell' && fromCtx === null) continue;
        if (!allowed.has(`${fromCtx}->${toCtx}`)) {
          violations.push(`${where} cross-context-edge ${fromCtx} -> ${toCtx} (${spec} not in ALLOWED_CROSS)`);
          continue;
        }
        const targetRelJs = withJsExt(relTarget);
        if (!publicLeaves.has(targetRelJs)) {
          violations.push(`${where} non-public-leaf ${fromCtx} -> ${toCtx} (${targetRelJs} not in PUBLIC_LEAVES)`);
        }
      }
    }
  }
  return { violations, unassigned: [...unassigned].sort() };
}

/** Extra guard: PUBLIC_LEAVES entries must exist on disk and be consumed from outside their feature. */
export function auditPublicLeaves(appRoot) {
  const srcRoot = join(appRoot, 'src');
  const issues = [];
  const files = walkFiles(srcRoot);
  for (const leaf of PUBLIC_LEAVES) {
    const base = join(srcRoot, leaf.replace(/\.js$/, ''));
    const exists = ['.ts', '.tsx'].some((ext) => existsSync(base + ext));
    if (!exists) {
      issues.push(`${leaf} PUBLIC_LEAVES entry points to a missing module`);
      continue;
    }
    const leafFeature = leaf.split('/')[1];
    let consumed = false;
    for (const f of files) {
      const relF = relative(srcRoot, f).replace(/\\/g, '/');
      if (relF.startsWith(`features/${leafFeature}/`)) continue;
      for (const imp of findImports(readFileSync(f, 'utf8'))) {
        let target = null;
        if (imp.spec.startsWith('@/')) target = relative(srcRoot, normalize(join(srcRoot, imp.spec.slice(2)))).replace(/\\/g, '/');
        else if (imp.spec.startsWith('.')) target = relative(srcRoot, normalize(join(dirname(f), imp.spec))).replace(/\\/g, '/');
        if (target && withJsExt(target) === leaf) consumed = true;
      }
    }
    if (!consumed) issues.push(`${leaf} PUBLIC_LEAVES entry is unused across modules — prune or use it`);
  }
  return issues;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const root = resolve(values.root ?? join(dirname(fileURLToPath(import.meta.url)), '../..'));
  const { violations, unassigned } = checkModuleBoundaries(root);
  const leafIssues = auditPublicLeaves(root);
  for (const dir of unassigned) console.error(`UNASSIGNED features/${dir}: not in MODULES — assign a context deliberately`);
  for (const v of [...violations, ...leafIssues]) console.error(`VIOLATION ${v}`);
  if (unassigned.length > 0 || violations.length > 0 || leafIssues.length > 0) process.exit(1);
  console.log('ui-greenfield structure and module boundaries: clean');
}
