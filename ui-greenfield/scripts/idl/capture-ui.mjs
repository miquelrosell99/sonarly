#!/usr/bin/env node
/**
 * capture-ui.mjs — fleet screenshot helper for the visual-QA loop
 * (machinery/visual-qa.md). Copy into a project, or run from the skill:
 *
 *   node scripts/capture-ui.mjs --url http://localhost:5173 --out /tmp/shots/app
 *
 * Playwright resolution: `PLAYWRIGHT_PATH` env var (path to an installed
 * `playwright` package folder) first if set, then cwd's dependencies, then
 * npx cache entries with an installed chromium build.
 *
 * Captures FULL-PAGE screenshots at the three fleet viewports (1440/768/390)
 * unless --viewports overrides. Requires playwright + chromium on the host
 * (preinstalled on fleet machines). Exits non-zero if any capture fails, so
 * it is safe as a CI step.
 *
 * Options:
 *   --url <url>            (repeatable) page to capture; routes may be paths
 *                          on one origin instead: --url http://host --route /a --route /b
 *   --route <path>         additional path on the last --url's origin
 *   --out <dir>            output directory (default ./ui-captures)
 *   --viewports <list>     e.g. "1440x900,768x1024,390x844"
 *   --wait <ms>            extra settle time after load (default 500)
 *   --full-page <0|1>      full-page capture (default 1)
 *   --clicks <selector>    (repeatable) click before capturing each viewport
 *   --name <slug>          base name (default: last url path segment or "page")
 *   --reduced-motion       emulate prefers-reduced-motion: reduce
 *   --touch                emulate touch device (hasTouch + isMobile, coarse pointer)
 *   --rtl                  set <html dir="rtl"> before capturing
 *
 * Naming: <out>/<name>--<viewport>[--reduced-motion][--touch][--rtl].png
 * e.g. settings--390x844.png, settings--390x844--touch.png
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? def : args[i + 1];
}
function optAll(name) {
  const out = [];
  for (let i = 0; i < args.length - 1; i++) if (args[i] === `--${name}`) out.push(args[i + 1]);
  return out;
}
const flag = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);

const urls = optAll('url');
const routes = optAll('route');
const outDir = opt('out', './ui-captures');
const waitMs = Number(opt('wait', '500'));
const fullPage = flag('full-page', '1') !== '0';
const clicks = optAll('clicks');
const reducedMotion = args.includes('--reduced-motion');
const touch = args.includes('--touch');
const rtl = args.includes('--rtl');
const tagSuffix = `${reducedMotion ? '--reduced-motion' : ''}${touch ? '--touch' : ''}${rtl ? '--rtl' : ''}`;
const viewports = (opt('viewports', '1440x900,768x1024,390x844')).split(',').map((v) => {
  const [width, height] = v.split('x').map(Number);
  return { width, height };
});

if (urls.length === 0) {
  console.error('usage: node capture-ui.mjs --url <url> [--route /path ...] [--out dir]');
  process.exit(2);
}
const base = new URL(urls[urls.length - 1]);
const targets = urls.map((u) => new URL(u));
for (const r of routes) targets.push(new URL(r, base));

const slug = opt('name') ||
  (targets.length === 1 ? (targets[0].pathname.split('/').filter(Boolean).pop() ?? 'page') : 'page');

// --- playwright resolution ---------------------------------------------------
// The skill repo ships no node_modules, and npx-cache playwright entries can
// pin browser builds that are not installed (e.g. playwright 1.64 wanting
// chromium-1248 while only -1243 exists). Resolve in order: the current
// project's dependencies, then every npx-cache playwright newest-first —
// accepting only a candidate whose chromium binary is actually present.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

function npxCandidates() {
  const out = [];
  let entries = [];
  try {
    entries = readdirSync(join(homedir(), '.npm', '_npx'));
  } catch {
    return out;
  }
  for (const entry of entries) {
    const pkgDir = join(homedir(), '.npm', '_npx', entry, 'node_modules', 'playwright');
    try {
      const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf-8'));
      out.push({ label: `npx cache playwright@${version}`, pkgDir });
    } catch {
      /* incomplete cache entry */
    }
  }
  return out.sort((a, b) =>
    b.label.localeCompare(a.label, undefined, { numeric: true })
  );
}

async function loadPlaywright() {
  const tried = [];
  const attempts = [
    ...(process.env.PLAYWRIGHT_PATH
      ? [{ label: `PLAYWRIGHT_PATH (${process.env.PLAYWRIGHT_PATH})`, explicit: process.env.PLAYWRIGHT_PATH }]
      : []),
    { label: `project dependency (from ${process.cwd()})` },
    ...npxCandidates(),
  ];
  for (const attempt of attempts) {
    try {
      const resolved = createRequire(join(attempt.explicit ?? attempt.pkgDir ?? process.cwd(), 'package.json')).resolve('playwright');
      const mod = await import(pathToFileURL(resolved).href);
      const pw = mod.chromium ? mod : mod.default;
      if (!pw?.chromium) throw new Error('module has no chromium export');
      const executable = pw.chromium.executablePath();
      if (!existsSync(executable)) {
        tried.push(`${attempt.label}: browser not installed (${executable})`);
        continue;
      }
      return pw;
    } catch (err) {
      tried.push(`${attempt.label}: ${String(err.message).split('\n')[0]}`);
    }
  }
  console.error(
    'playwright could not be resolved with an installed chromium browser.\nTried:\n  ' +
      tried.join('\n  ') +
      '\nFix: npm i playwright && npx playwright install chromium (in the project or a scratch dir).'
  );
  process.exit(2);
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
mkdirSync(outDir, { recursive: true });

let failures = 0;
for (const target of targets) {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport,
      ...(touch ? { hasTouch: true, isMobile: true } : {}),
      ...(reducedMotion ? { reducedMotion: 'reduce' } : {}),
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const label = `${slug}--${viewport.width}x${viewport.height}${tagSuffix}`;
    try {
      await page.goto(target.href, { waitUntil: 'networkidle', timeout: 30_000 });
      if (rtl) await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
      for (const sel of clicks) await page.click(sel, { timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(waitMs);
      const file = join(outDir, `${label}.png`);
      await page.screenshot({ path: file, fullPage });
      console.log(`captured ${target.href} @ ${viewport.width}x${viewport.height} -> ${file}`);
      if (errors.length > 0) console.log(`  (page errors: ${errors.join(' | ')})`);
    } catch (err) {
      failures++;
      console.error(`FAILED ${target.href} @ ${viewport.width}x${viewport.height}: ${err.message}`);
    } finally {
      await context.close();
    }
  }
}
await browser.close();
process.exit(failures > 0 ? 1 : 0);
