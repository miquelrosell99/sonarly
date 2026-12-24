#!/usr/bin/env node
/**
 * audit.mjs — the executable half of the audit (machinery/audit.md documents
 * WHY each check exists; this script EXECUTES it against a project).
 *
 *   node scripts/audit.mjs --root /path/to/app --tokens src/styles/variables.css[,src/styles/app-tokens.css] \
 *     [--register .agents/design-overrides.md] [--out audit-report.md]
 *
 * Runs dependency-free. Emits a markdown report skeleton with every finding
 * pre-placed, each finding ROUTED to its owner (law/generator vs shared
 * template vs app code vs registered identity), and the mandatory "Visual
 * evidence" block. The agent's job after this script is the JUDGMENT half:
 * captures (machinery/visual-qa.md) and the critique walk — never claim
 * visual verification without them.
 *
 * Checks (mirroring machinery/audit.md Part 1):
 *   1 undefined tokens      var(--x) in CSS must be defined in the token file
 *   2 color literals        no #hex / rgb() outside the token file
 *   3 px font-size          the scale is rem-token based
 *   4 px border-radius      the --shape scale owns corners
 *   5 var() fallback colors a fallback that always wins is a hardcoded color
 *   6 em font-size          walks past the px ban (warn; allowlist is judgment)
 *   7 canvas paint          fillStyle/strokeStyle hits need manual token review
 *   8 appearance seam       exactly ONE runtime writer of data-theme/data-accent
 *   9 shadcn bridge         alias layer present and mapping to defined tokens
 *  10 behavior rules       bare-dialog (critical); paste-blocked, outline-none,
 *                          transition-all, viewport-zoom-locked (warnings)
 */
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i === -1 ? d : args[i + 1]; };
const projectRoot = opt('root', process.cwd());
const tokenPaths = opt('tokens', 'src/styles/variables.css').split(',').map((p) => p.trim()).filter(Boolean);
const registerPath = opt('register', null);
const outPath = opt('out', null);

const missingTokens = tokenPaths.filter((p) => !existsSync(join(projectRoot, p)));
if (missingTokens.length > 0) {
  console.error(`token file not found: ${missingTokens.map((p) => join(projectRoot, p)).join(', ')}`);
  console.error('usage: node audit.mjs --root <project> --tokens <path-to-variables.css>[,<extra-token-css>] [--register <design-overrides.md>] [--out report.md]');
  process.exit(2);
}
const tokenPathSet = new Set(tokenPaths.map((p) => join(projectRoot, p)));

const registerContent = registerPath && existsSync(join(projectRoot, registerPath))
  ? readFileSync(join(projectRoot, registerPath), 'utf-8')
  : null;

// --- gather project source files ---------------------------------------------
// .worktrees: in-flight agent branches live here — machinery noise, not app
// drift. brand: vendored brand submodules carry their own token families.
// brand-identity / .work: brand-kit scratch (generated token files hold hexes
// BY DESIGN — they are identity source data, not app CSS).
const SKIP = new Set(['node_modules', 'dist', 'build', '.git', 'coverage', '.next', '.worktrees', 'brand', 'brand-identity', 'brand-identity.work']);
const files = [];
const componentsJsonPaths = []; // monorepo: the catalog config lives in the frontend package
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const p = join(dir, entry);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p);
    else if (entry === 'components.json') componentsJsonPaths.push(relative(projectRoot, p));
    else if (/\.(css|tsx?|jsx?)$/.test(entry) && !/\.test\.|\.spec\.|zz-dbg/.test(entry) && !tokenPathSet.has(p)) files.push(p);
  }
})(projectRoot);

// --- definitions: the token file PLUS every project source file --------------
// Matches the fleet gate's check #1 ("every var() names a token the project's
// stylesheets define"): component-scoped custom properties and self-contained
// artifacts (exports) legitimately define their own — the token file is not
// the only definition site. Dynamic template-literal prefixes (a captured
// name ending in '-') are not tokens; skip them.
const tokenFile = tokenPaths.map((p) => readFileSync(join(projectRoot, p), 'utf-8')).join('\n');
const defined = new Set();
function collectDefinitions(content) {
  for (const m of content.matchAll(/(--[a-z0-9-]+)\s*:/gi)) {
    if (!m[1].endsWith('-')) defined.add(m[1]);
  }
}
collectDefinitions(tokenFile);
for (const file of files) {
  try { collectDefinitions(readFileSync(file, 'utf-8')); } catch { /* unreadable — skip */ }
}

const tokenRel = tokenPaths.map((p) => relative(projectRoot, join(projectRoot, p))).join(', ');
const findings = []; // { severity, check, file, detail, target, identity? }
const rel = (p) => relative(projectRoot, p);

/**
 * FIX ROUTING — the audit names the OWNER of every failure so the fix goes
 * to the right layer (machinery/audit.md): the token file is GENERATED
 * (never edit the output), templates are copied (re-copy at the stamped
 * version), and a value matching the app's REGISTERED identity is
 * PASS-with-note, not a violation.
 */
function fixTarget(file) {
  if (tokenPathSet.has(join(projectRoot, file))) return 'TOKEN REGISTER — token definition file (excluded from component-literal rules; edit via its generator or registered override rules)';
  if (/templates[\\/]/.test(file)) return 'SHARED TEMPLATE — re-copy from the skill at its stamped VERSION and re-apply the register’s registered exceptions';
  if (/components[\\/]ui[\\/]/.test(file)) return 'OWNED KIT — re-run the shadcn React Aria normalization bridge and preserve the single public component layer';
  return 'APP CODE — fix here';
}
function identityNote(detail) {
  if (!registerContent) return null;
  const hex = /#[0-9a-fA-F]{6}\b/i.exec(detail)?.[0];
  return hex && registerContent.includes(hex)
    ? `value ${hex} appears in ${registerPath} — if cited as an identity decision this is PASS-with-note, not a violation`
    : null;
}
const add = (severity, check, file, detail) => {
  const f = { severity, check, file, detail, target: fixTarget(file) };
  const note = check === 'color-literal' ? identityNote(detail) : null;
  if (note) { f.severity = 'note'; f.detail = `${detail} — ${note}`; }
  findings.push(f);
};

const VAR_FALLBACK_COLOR = /var\(\s*--[\w-]+\s*,\s*(#[0-9a-fA-F]{3,8}|rgba?\()/;

for (const file of files) {
  const content = readFileSync(file, 'utf-8');
  const isCss = extname(file) === '.css';
  const lines = content.split('\n');

  lines.forEach((line, i) => {
    const where = `${rel(file)}:${i + 1}`;
    // 2 — color literals (allowed inside the token file only)
    if (isCss && /(#[0-9a-fA-F]{3,8}\b|rgba?\()/i.test(line) && !/^\s*\*/.test(line)) {
      add('critical', 'color-literal', where, line.trim().slice(0, 120));
    }
    if (isCss) {
      // 3/4 — px font-size & border-radius
      let m = /font-size\s*:\s*([0-9.]+)px/.exec(line);
      if (m) add('critical', 'px-font-size', where, m[0]);
      m = /border-radius\s*:\s*([0-9.]+)px/.exec(line);
      if (m && m[1] !== '0') add('critical', 'px-border-radius', where, m[0]);
      // 6 — em font-size (walks past the px ban)
      if (/font-size\s*:\s*[0-9.]+em/.test(line)) add('warning', 'em-font-size', where, line.trim().slice(0, 120));
    }
    // 5 — color literal inside a var() fallback
    if (VAR_FALLBACK_COLOR.test(line)) add('critical', 'var-fallback-color', where, line.trim().slice(0, 120));
  });

  // 1 — undefined tokens (defined nowhere in the project's own sources)
  for (const m of content.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)) {
    if (!m[1].endsWith('-') && !defined.has(m[1])) {
      const registered = registerContent && registerContent.includes(m[1].split('-').slice(0, 2).join('-'));
      add(registered ? 'note' : 'critical', 'undefined-token', rel(file),
        `${m[1]}${registered ? ' — family cited in the register (PASS-with-note)' : ''}`);
    }
  }
  // 7 — canvas paint (manual review duty)
  if (/fillStyle|strokeStyle/.test(content)) {
    for (const m of content.matchAll(/(fillStyle|strokeStyle)\s*=\s*([^;\n]+)/g)) {
      const resolved = /getComputedStyle|resolveToken|theme\./.test(m[0]);
      add(resolved ? 'note' : 'warning', 'canvas-paint', rel(file),
        `${m[1]} = ${m[2].trim().slice(0, 80)}${resolved ? ' (token-resolved ✓)' : ' — verify it resolves a token'}`);
    }
  }
  // 11 — web-behavior rules (law/web-behavior.md): heuristic warnings + zero-fp critical
  if (/onPaste\s*=\s*\{[^}]*preventDefault/.test(content)) {
    add('warning', 'paste-blocked', rel(file), 'onPaste preventDefault — never block paste (law/web-behavior.md §1)');
  }
  if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/i.test(content)) {
    add('warning', 'viewport-zoom-locked', rel(file), 'maximum-scale=1 / user-scalable=no disables pinch zoom (law/web-behavior.md §4)');
  }
  for (const m of content.matchAll(/\bwindow\.(confirm|alert|prompt)\s*\(/g)) {
    add('critical', 'bare-dialog', rel(file), `window.${m[1]}() is banned — use ConfirmationModal / normalized alert-dialog`);
  }
  lines.forEach((line, i) => {
    const t = line.trim();
    if (isCss && /outline\s*:\s*(none|0)\b/.test(t) && !t.startsWith('/*') && !t.startsWith('*')) {
      add('warning', 'outline-none', `${rel(file)}:${i + 1}`, 'verify an accent :focus-visible replacement is present (law/web-behavior.md §3)');
    }
    if (/\btransition-all\b/.test(t) || (isCss && /transition\s*:\s*all\b/.test(t))) {
      add('warning', 'transition-all', `${rel(file)}:${i + 1}`, 'list explicit transition properties, never transition: all (law/web-behavior.md §6)');
    }
  });
}

// 8 — appearance seam: RUNTIME writers of data-theme / data-accent.
// Only writer APIs count — JSX attributes (data-theme={...}) and test files
// (already excluded from `files`) are not seam writers.
const writers = [];
for (const file of files) {
  const content = readFileSync(file, 'utf-8');
  if (/setAttribute\(\s*['"]data-(theme|accent)['"]|dataset\.(theme|accent)\s*=/.test(content)) {
    writers.push(rel(file));
  }
}
// The pre-paint inline bootstrap is expected as the MIRROR writer — in a
// monorepo it lives in the frontend package, not the project root: find every
// index.html outside skipped dirs.
const bootstraps = [];
(function findHtml(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const p = join(dir, entry);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) findHtml(p);
    else if (entry === 'index.html' && /data-theme|data-accent|dataset\.theme/.test(readFileSync(p, 'utf-8'))) bootstraps.push(rel(p));
  }
})(projectRoot);

// 9 — shadcn bridge
const hasComponentsJson = componentsJsonPaths.length > 0;
if (hasComponentsJson) {
  for (const key of ['background', 'foreground', 'primary', 'ring', 'accent']) {
    if (!new RegExp(`--${key}\\s*:`).test(tokenFile)) {
      add('critical', 'shadcn-bridge', tokenRel, `--${key} missing from the token file (components/shadcn-bridge.md alias layer)`);
    }
  }
}

// 10 — React Aria foundation and one owned kit. shadcn must use an aria-*
// style; only React Aria is permitted.
if (!hasComponentsJson) {
  add('critical', 'react-aria-adoption', '(project root)',
    'no components.json — initialize shadcn with --base aria and absorb normalized components into the app-owned kit');
}
for (const configPath of componentsJsonPaths) {
  const config = JSON.parse(readFileSync(join(projectRoot, configPath), 'utf-8'));
  if (typeof config.style !== 'string' || !config.style.startsWith('aria-')) {
    add('critical', 'react-aria-adoption', configPath,
      `style ${JSON.stringify(config.style)} — expected an aria-* shadcn style`);
  }
}
for (const file of files) {
  const source = readFileSync(file, 'utf-8');
  for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*)['"](@radix-ui\/[^'"]+|@base-ui\/react|@base-ui-components\/react)['"]/g)) {
    add('critical', 'forbidden-headless-foundation', rel(file), `${match[1]} — replace with react-aria-components and delete the old path`);
  }
}

// --- report -------------------------------------------------------------------
const bySev = (s) => findings.filter((f) => f.severity === s);
const lines = [];
lines.push(`## UI Audit: ${projectRoot}`);
lines.push('');
lines.push(`Token file: ${tokenRel} (${defined.size} tokens defined) · source files scanned: ${files.length}${registerContent ? ` · register: ${registerPath}` : ' · no register provided (identity findings cannot be downgraded to PASS-with-note)'}`);
lines.push('');
lines.push(`### Critical (must fix) — ${bySev('critical').length}`);
for (const f of bySev('critical')) lines.push(`- [ ] \`${f.file}\` — ${f.check}: ${f.detail}`);
lines.push('  → ' + 'Each finding names its owner below; fix the owner, not the symptom.');
lines.push('');
lines.push(`### Warnings (should fix) — ${bySev('warning').length}`);
for (const f of bySev('warning')) lines.push(`- [ ] \`${f.file}\` — ${f.check}: ${f.detail}`);
lines.push('');
lines.push(`### Notes — ${bySev('note').length}`);
for (const f of bySev('note')) lines.push(`- ${f.file} — ${f.check}: ${f.detail}`);
lines.push('');
lines.push('### Fix routing — law vs template vs identity vs app');
lines.push('Every finding belongs to exactly one owner; fixing the wrong layer re-creates v1 drift:');
const targets = [...new Set(findings.map((f) => f.target))];
if (targets.length === 0) lines.push('- no findings — nothing to route.');
for (const t of targets) lines.push(`- ${t}`);
lines.push('');
lines.push('- **Registered identity is not a violation.** When a value matches an entry in the');
lines.push('  app’s design-overrides register (cited as palette/accent/type identity), the');
lines.push('  finding is PASS-with-note. Verify the citation; never "fix" a registered decision.');
lines.push('- **Version stamps are a hint, not proof.** A stale stamp → diff against the skill’s');
lines.push('  current template, re-copy, re-apply registered exceptions. A current stamp does NOT');
lines.push('  exempt a file from the drift gate — the gate decides compliance, the stamp only');
lines.push('  says which version the copy started from.');
lines.push('');
lines.push('### Appearance seam');
lines.push(`- runtime writers of data-theme/data-accent: ${writers.length === 1 ? '1 ✓' : writers.length === 0 ? 'NONE FOUND — investigate' : `${writers.length} (must be ONE + the pre-paint mirror)`}`);
for (const w of writers) lines.push(`  - ${w}`);
lines.push(`- pre-paint bootstrap: ${bootstraps.length > 0 ? `present (${bootstraps.join(', ')}) — must mirror the runtime resolver exactly (parity test, components/web-patterns.md)` : 'none found — if the app pre-paints a theme, the mirror is missing; if it does not, note why'}`);
lines.push('');
lines.push('### Visual evidence (mandatory — machinery/audit.md §11)');
lines.push('- captures: <paths — one per surface × viewport 1440/768/390>');
lines.push('- surfaces exercised: <names>');
lines.push('- states exercised: <hover/focus/loading/empty/error — initial renders alone are false confidence>');
lines.push('- reference-gallery comparison: <which canonical surfaces, or "n/a">');
lines.push('- cognitive load & anti-slop pass: <machinery/critique.md failed items count and P0–P3 findings fixed>');
lines.push('- worst-case & extra environments: <machinery/worst-case.md fixtures; reduced-motion/touch/RTL captures or "not run — reason">');
lines.push('- limitations: <what could not be rendered, and why — or "none">');
lines.push('');
lines.push('A visual claim without captures is a Critical. A capture of the happy path alone is half');
lines.push('the evidence — interactions, overflow, focus visibility, and empty/error states are');
lines.push('where drift actually lives. Static findings above are only half the audit.');

const report = lines.join('\n') + '\n';
if (outPath) {
  writeFileSync(outPath, report);
  console.log(`report written: ${outPath}`);
} else {
  process.stdout.write(report);
}
console.error(`\nfindings: ${bySev('critical').length} critical, ${bySev('warning').length} warning, ${bySev('note').length} note`);
process.exit(bySev('critical').length > 0 ? 1 : 0);
