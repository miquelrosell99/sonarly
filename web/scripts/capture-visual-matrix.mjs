#!/usr/bin/env node
/**
 * Visual matrix capture & probe script against the real Go backend.
 * Spawns an isolated full-server instance on a free port, performs setup,
 * triggers a real scan, and captures the plan §4.3 matrix into
 * .audits/2026-12-23-react-aria-migration/captures/ (gitignored evidence).
 *
 * States: populated, empty, delayed (>300ms) skeleton, error/retry (transport
 * fault injection on real API URLs, real recovery after clearing fault),
 * background refresh (delayed real response with content preserved), worst-case
 * long content. Data flows are never mocked with synthetic payloads.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(webDir, '..');
const PORT = Number(process.env.CAPTURE_PORT ?? 3111);
const BASE = `http://127.0.0.1:${PORT}`;
const EVIDENCE = path.join(repoRoot, '.audits', '2026-12-23-react-aria-migration');
const CAP_DIR = path.join(EVIDENCE, 'captures');
const GAL_DIR = path.join(EVIDENCE, 'gallery-reference');
mkdirSync(CAP_DIR, { recursive: true });
mkdirSync(GAL_DIR, { recursive: true });

const ACCENTS = ['copper', 'monochrome', 'green', 'purple', 'blue'];
const THEMES = ['light', 'dark', 'oled'];
const VIEWPORTS = {
  '1440': { width: 1440, height: 900 },
  '768': { width: 768, height: 1024 },
  '390': { width: 390, height: 844 },
};

const report = {
  startedAt: new Date().toISOString(),
  captures: [],
  checks: {
    overlayChecks: [],
    oledGroundExactBlack: [],
    contrast: [],
    reducedMotion: [],
    overflowProbes: [],
    pageErrors: [],
    consoleErrors: [],
  },
  failures: [],
  notes: [
    'All surfaces backed by the real Go server and seed-library.sh catalog; no mocked catalog/player/share payloads.',
    'Delayed skeleton states delay real API responses by 1.8s; error/retry uses transport abort on first attempt then real retry; background refresh delays filter response while keepPreviousData content stays visible.',
  ],
};

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function makeJar() {
  const cookies = new Map();
  const cookieHeader = () => [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  async function req(method, pathname, body) {
    const headers = { cookie: cookieHeader() };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(BASE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const pair = sc.split(';')[0];
      const i = pair.indexOf('=');
      cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    let data = null;
    try { data = await res.json(); } catch { /* binary */ }
    return { status: res.status, data };
  }
  return { req, cookies, cookieList() { return [...cookies.entries()].map(([name, value]) => ({ name, value, domain: '127.0.0.1', path: '/', sameSite: 'Strict' })); } };
}

function firstArray(data, key) {
  if (Array.isArray(data)) return data;
  if (key && data && Array.isArray(data[key])) return data[key];
  for (const v of Object.values(data ?? {})) if (Array.isArray(v)) return v;
  return [];
}

function luminance(rgb) {
  const m = rgb.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map(Number).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = luminance(a); const lb = luminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

let activeServer = null;

async function main() {
  const server = spawn('node', [path.join(webDir, 'e2e/support/full-server.mjs'), String(PORT)], {
    cwd: webDir,
    env: { ...process.env, PATH: process.env.PATH },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => process.stdout.write(`[full-server] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`[full-server] ${d}`));

  activeServer = server;
  const cleanup = async () => {
    server.kill('SIGTERM');
    await Promise.race([new Promise((r) => server.once('exit', r)), sleep(8000)]);
  };
  process.on('SIGINT', () => { void cleanup().then(() => process.exit(130)); });
  process.on('SIGTERM', () => { void cleanup().then(() => process.exit(143)); });

  for (let i = 0; i < 600; i++) {
    try { const r = await fetch(`${BASE}/healthz`); if (r.ok) break; } catch { /* retry */ }
    await sleep(300);
  }

  const admin = makeJar();
  const setup = await admin.req('POST', '/api/setup', {
    username: 'visual_admin', password: 'VisualAdmin!2026', name: 'Visual', surname: 'Admin',
  });
  if (setup.status !== 201) {
    admin.cookies.clear();
    const login = await admin.req('POST', '/api/login', { username: 'visual_admin', password: 'VisualAdmin!2026' });
    if (login.status !== 200) throw new Error(`visual setup failed: ${setup.status} and login failed ${login.status}`);
  }
  await admin.req('POST', '/api/scans', {});

  let albums = [];
  let songs = [];
  for (let i = 0; i < 150; i++) {
    albums = firstArray((await admin.req('GET', '/api/albums?limit=50')).data, 'albums');
    if (albums.length >= 12) break;
    await sleep(1000);
  }
  songs = firstArray((await admin.req('GET', '/api/songs?limit=500')).data, 'songs');
  if (songs.length < 20) throw new Error(`catalog scan too small: ${songs.length} songs`);

  for (const s of songs.slice(0, 12)) await admin.req('POST', `/api/songs/${s.id}/scrobble`, {});
  const plRes = await admin.req('POST', '/api/playlists', { name: 'Visual Copper Mix', description: 'Seeded capture playlist', songIds: songs.slice(0, 10).map((s) => s.id) });
  const playlistId = (plRes.data?.playlist ?? plRes.data)?.id;
  const emptyPl = await admin.req('POST', '/api/playlists', { name: 'Empty Visual Playlist', songIds: [] });
  const emptyPlaylistId = (emptyPl.data?.playlist ?? emptyPl.data)?.id;
  await admin.req('POST', '/api/playlists', {
    name: 'Worst Case Very Long Playlist Name With UnbrokenSegmentsABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    songIds: songs.slice(10, 14).map((s) => s.id),
  });

  // Long title on one non-primary song for worst-case truncation probe.
  const longTarget = songs[songs.length - 1];
  if (longTarget) {
    await admin.req('PUT', `/api/songs/${longTarget.id}/tags`, {
      title: 'Extremely Long Track Title Designed To Overflow Narrow Columns And Verify Ellipsis Behavior Across Breakpoints 2026',
    });
  }

  const shareLink = await admin.req('POST', `/api/playlists/${playlistId}/share-link`, { allowDownload: true });
  const shareToken = shareLink.data.shareToken;

  let browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });

  async function ensureBrowser() {
    if (!browser.isConnected()) {
      browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'] });
    }
  }
  async function safe(label, fn) {
    try { await ensureBrowser(); await fn(); } catch (err) { console.warn(`step failed ${label}: ${err.message || err}`); report.failures.push({ label, error: String(err.message || err).slice(0, 300) }); }
  }

  async function newSession({ vp = '1440', theme = 'light', accent = 'copper', touch = false, reducedMotion = 'no-preference' } = {}) {
    const size = VIEWPORTS[vp] ?? vp;
    const mode = theme === 'oled' ? 'oled' : theme;
    const context = await browser.newContext({
      viewport: size,
      deviceScaleFactor: 1,
      hasTouch: touch,
      isMobile: touch,
      colorScheme: mode === 'oled' ? 'dark' : mode,
      reducedMotion,
    });
    await context.addCookies(admin.cookieList());
    await context.addInitScript(({ m, a }) => {
      window.localStorage.setItem('sonarly-theme', JSON.stringify({ mode: m, accent: a }));
      window.localStorage.setItem('sonarly-view-mode', JSON.stringify({}));
    }, { m: mode, a: accent });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (err) => report.checks.pageErrors.push(String(err.message || err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') report.checks.consoleErrors.push(msg.text().slice(0, 300));
    });
    return { context, page };
  }

  async function settle(page, ms = 500) {
    // Never wait on networkidle: /api/events SSE stream stays open permanently.
    await page.waitForTimeout(ms);
  }

  async function shot(page, surface, vp, theme, accent, state) {
    const name = `${surface}--${vp}--${theme}--${accent}--${state}.png`;
    await page.screenshot({ path: path.join(CAP_DIR, name), fullPage: false });
    report.captures.push(name);
    console.log(`captured ${name}`);
  }

  async function checkGround(page, label) {
    const colors = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
    }));
    const ok = colors.html === 'rgb(0, 0, 0)' || colors.body === 'rgb(0, 0, 0)';
    report.checks.oledGroundExactBlack.push({ label, ok, ...colors });
  }

  async function checkContrast(page, label) {
    const sample = await page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body);
      const effBg = (node) => {
        let el = node;
        while (el && el !== document.documentElement) {
          const bg = getComputedStyle(el).backgroundColor;
          if (bg && !bg.endsWith(', 0)') && bg !== 'transparent') return bg;
          el = el.parentElement;
        }
        return getComputedStyle(document.body).backgroundColor;
      };
      const textEl = document.querySelector('main td a, main td:not(.truncate), main h1, main h2, main p, h1');
      const textStyle = textEl ? getComputedStyle(textEl) : bodyStyle;
      const primaryBtn = document.querySelector('button.bg-primary, button[class*="bg-primary"]:not([class*="primary-container"])');
      const btnStyle = primaryBtn ? getComputedStyle(primaryBtn) : null;
      return {
        bodyBg: textEl ? effBg(textEl) : bodyStyle.backgroundColor,
        textColor: textStyle.color,
        btnBg: btnStyle?.backgroundColor ?? null,
        btnColor: btnStyle?.color ?? null,
        bodyFontSize: bodyStyle.fontSize,
      };
    });
    const ratio = contrastRatio(sample.textColor, sample.bodyBg);
    const btnRatio = sample.btnBg && sample.btnColor ? contrastRatio(sample.btnColor, sample.btnBg) : null;
    report.checks.contrast.push({ label, ratio: ratio ? Number(ratio.toFixed(2)) : null, primaryButtonRatio: btnRatio ? Number(btnRatio.toFixed(2)) : null, ...sample });
  }

  async function checkOverflow(page, label) {
    const o = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    report.checks.overflowProbes.push({ label, ...o, ok: o.scrollWidth <= o.innerWidth + 2 });
  }

  // 1. Theme × viewport matrix on key surfaces with Echo Copper.
  const surfaceDefs = [
    { name: 'shell-library-list', route: (c) => '/tracks', prep: async (p) => { await p.getByRole('button', { name: 'List view' }).first().click().catch(() => {}); await settle(p, 200); } },
    { name: 'library-grid', route: () => '/albums', prep: async (p) => { await p.getByRole('button', { name: /grid view/i }).first().click().catch(() => {}); await settle(p, 200); } },
    { name: 'library-list', route: () => '/albums', prep: async (p) => { await p.getByRole('button', { name: 'List view' }).first().click().catch(() => {}); await settle(p, 200); } },
    { name: 'album-detail', route: () => `/albums/${albums[0].id}`, prep: async (p) => settle(p, 300) },
    { name: 'artist-detail', route: () => (albums[0].artistId ? `/artists/${albums[0].artistId}` : '/artists'), prep: async (p) => settle(p, 300) },
    { name: 'playlist-detail', route: () => `/playlists/${playlistId}`, prep: async (p) => settle(p, 300) },
    { name: 'search', route: () => '/search?q=Velvet&type=songs', prep: async (p) => settle(p, 300) },
    { name: 'queue-now-playing', route: () => '/now-playing', prep: async (p) => { await p.getByRole('tab', { name: /queue/i }).first().click().catch(() => {}); await settle(p, 300); } },
    { name: 'metadata-editor', route: () => '/tracks', prep: async (p) => {
        await settle(p, 300);
        const row = p.locator('tbody tr').first();
        if (await row.count()) {
          await row.click({ button: 'right' });
          await p.getByRole('menuitem', { name: /^Edit/i }).first().click().catch(() => {});
          await settle(p, 400);
        }
      } },
    { name: 'statistics', route: () => '/statistics', prep: async (p) => settle(p, 500) },
    { name: 'settings', route: () => '/settings/appearance', prep: async (p) => settle(p, 300) },
    { name: 'admin', route: () => '/admin/libraries', prep: async (p) => settle(p, 300) },
    { name: 'sharing', route: () => `/playlists/${playlistId}?shareToken=${shareToken}`, prep: async (p) => settle(p, 300) },
  ];

  for (const vp of ['1440', '768', '390']) {
    for (const theme of THEMES) {
      for (const def of surfaceDefs) {
        await safe(`${def.name}-${vp}-${theme}`, async () => {
          const touch = vp === '390';
          const { context, page } = await newSession({ vp, theme, accent: 'copper', touch });
          try {
            await page.goto(BASE + def.route(), { waitUntil: 'domcontentloaded' });
            await settle(page, 350);
            await def.prep(page);
            await shot(page, def.name, vp, theme, 'copper', 'populated');
            if (theme === 'oled') await checkGround(page, `${def.name}--${vp}--oled`);
            if (vp === '390') await checkOverflow(page, `${def.name}--390--${theme}`);
            if (def.name === 'shell-library-list' || def.name === 'settings') {
              await checkContrast(page, `${def.name}--${vp}--${theme}`);
            }
          } finally {
            await context.close().catch(() => {});
          }
        });
      }
    }
  }

  // 2. Accent matrix: all 5 accents at 1440 light/dark/OLED on Settings + representative library/dialog, plus 390 touch per accent.
  for (const accent of ACCENTS) {
    for (const theme of THEMES) {
      for (const surface of [{ name: 'settings-accent', route: '/settings/appearance' }, { name: 'library-accent', route: '/albums' }]) {
        await safe(`accent-${accent}-${theme}-${surface.name}`, async () => {
        const { context, page } = await newSession({ vp: '1440', theme, accent });
        await page.goto(BASE + surface.route, { waitUntil: 'domcontentloaded' });
        await settle(page, 400);
        await shot(page, surface.name, '1440', theme, accent, 'populated');
        await checkContrast(page, `${surface.name}--${theme}--${accent}`);
        if (theme === 'oled') await checkGround(page, `${surface.name}--${theme}--${accent}`);
        // Dialog surface with accent.
        if (surface.name === 'library-accent') {
          await page.getByRole('button', { name: 'List view' }).first().click().catch(() => {});
          await settle(page, 250);
          const row = page.locator('tbody tr').first();
          if (await row.count()) {
            await row.click({ button: 'right' });
            const edit = page.getByRole('menuitem', { name: /^Edit/i }).first();
            if (await edit.isVisible().catch(() => false)) {
              await edit.click();
              await settle(page, 300);
              await shot(page, 'dialog-accent', '1440', theme, accent, 'populated');
            }
          }
        }
        await context.close();
        });
      }
    }
    const { context: tc, page: tp } = await newSession({ vp: '390', theme: 'light', accent, touch: true });
    await tp.goto(BASE + '/albums', { waitUntil: 'domcontentloaded' });
    await settle(tp, 400);
    await shot(tp, 'touch-accent', '390', 'light', accent, 'populated');
    await checkOverflow(tp, `touch-${accent}-390`);
    await tc.close();
  }

  // 3. States per applicable surfaces: empty, delayed skeleton, error/retry, background refresh, hover/focus/selected/pending, long content.
  // Empty playlist & empty search.
  for (const [label, route] of [
    ['empty-playlist', `/playlists/${emptyPlaylistId}`],
    ['empty-search', '/search?q=zzzznotfoundquery&type=songs'],
  ]) {
    for (const theme of THEMES) {
      const { context, page } = await newSession({ vp: '1440', theme });
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      await settle(page, 400);
      await shot(page, label, '1440', theme, 'copper', 'empty');
      await context.close();
    }
  }

  // Delayed >300ms skeleton on list and grid at all viewports & themes.
  for (const vp of ['1440', '768', '390']) {
    for (const theme of THEMES) {
      const { context, page } = await newSession({ vp, theme });
      await page.route('**/api/songs*', async (route) => {
        await sleep(1800);
        await route.continue();
      });
      await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(650);
      const statusVisible = await page.getByRole('status').first().isVisible().catch(() => false);
      await shot(page, 'library-list', vp, theme, 'copper', 'delayed-skeleton');
      report.checks.reducedMotion.push({ probe: `delayed-status-visible-${vp}-${theme}`, ok: statusVisible });
      await page.unroute('**/api/songs*');
      await settle(page, 300);
      await context.close();
    }
  }

  // Error / retry state on library with transport abort then real retry recovery.
  for (const theme of THEMES) {
    const { context, page } = await newSession({ vp: '1440', theme });
    await page.route('**/api/songs*', (route) => route.abort('failed'));
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const alertVisible = await page.getByRole('alert').first().isVisible().catch(() => false);
    await shot(page, 'library-list', '1440', theme, 'copper', 'error-retry');
    report.checks.overflowProbes.push({ label: `error-alert-visible-${theme}`, ok: alertVisible });
    await page.unroute('**/api/songs*');
    const retry = page.getByRole('button', { name: /Try again/i }).first();
    if (await retry.isVisible().catch(() => false)) {
      await retry.click();
      await settle(page, 400);
    }
    await context.close();
  }

  // Background refresh with content preserved (keepPreviousData) on /tracks filter change with delayed response.
  for (const theme of ['light', 'dark']) {
    const { context, page } = await newSession({ vp: '1440', theme });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 500);
    let delayedOnce = false;
    await page.route('**/api/songs*', async (route) => {
      if (!delayedOnce) { delayedOnce = true; await sleep(1600); }
      await route.continue();
    });
    // Trigger filter refetch via Show filters or search filter input.
    const filterToggle = page.getByRole('button', { name: /Show filters/i }).first();
    if (await filterToggle.isVisible().catch(() => false)) {
      await filterToggle.click();
      await page.waitForTimeout(200);
    }
    const beforeCount = await page.locator('tbody tr').count();
    await shot(page, 'library-list', '1440', theme, 'copper', 'background-refresh-content-preserved');
    const afterCount = await page.locator('tbody tr').count();
    report.checks.overflowProbes.push({ label: `background-refresh-preserved-${theme}`, ok: beforeCount > 0 && afterCount > 0, beforeCount, afterCount });
    await page.unroute('**/api/songs*');
    await context.close();
  }

  // Worst-case long content at 1440 and 390.
  for (const vp of ['1440', '390']) {
    const { context, page } = await newSession({ vp });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 500);
    await page.getByRole('button', { name: 'List view' }).first().click().catch(() => {});
    await settle(page, 200);
    await shot(page, 'worst-case-long', vp, 'light', 'copper', 'populated');
    await checkOverflow(page, `worst-case-long-${vp}`);
    await context.close();
  }

  // Interaction states: hover, focus-visible, selected, pressed/pending buttons.
  {
    const { context, page } = await newSession({ vp: '1440', theme: 'light' });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 500);
    const row = page.locator('tbody tr').first();
    await row.hover();
    await shot(page, 'interaction-hover', '1440', 'light', 'copper', 'hover');
    await page.keyboard.press('Tab');
    await shot(page, 'interaction-focus', '1440', 'light', 'copper', 'focus-visible');
    await context.close();
  }

  // 4. Overlays: dialog + confirmation sibling, menu, Select, ComboBox, popover, context menu.
  async function closeAllOverlays(page) {
    for (let i = 0; i < 8; i++) {
      const n = (await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count())
        + (await page.locator('[role="menu"]:visible').count())
        + (await page.locator('[role="listbox"]:visible').count());
      if (n === 0) break;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    if (await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count() > 0) {
      await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').last().getByRole('button', { name: /Cancel|Close/i }).first().click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(250);
    }
  }

  await safe('overlay-context-menu-and-menu', async () => {
    const { context, page } = await newSession({ vp: '1440', theme: 'dark' });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 400);
    const row = page.locator('tbody tr').first();
    await row.click({ button: 'right' });
    await page.waitForTimeout(300);
    await shot(page, 'overlay-context-menu', '1440', 'dark', 'copper', 'open');
    await closeAllOverlays(page);

    await page.getByRole('button', { name: 'Account menu', exact: true }).first().click();
    await page.waitForTimeout(300);
    await shot(page, 'overlay-menu', '1440', 'dark', 'copper', 'open');
    await closeAllOverlays(page);

    await page.getByRole('button', { name: /Library:/ }).first().click();
    await page.waitForTimeout(300);
    await shot(page, 'overlay-popover', '1440', 'dark', 'copper', 'open');
    await closeAllOverlays(page);
    await context.close();
  });

  await safe('overlay-dialog-combobox-sibling-select', async () => {
    const { context, page } = await newSession({ vp: '1440', theme: 'dark' });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 400);
    const row = page.locator('tbody tr').first();
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit/i }).first().click();
    const editDialog = page.getByRole('dialog', { name: /Edit song/i });
    await editDialog.waitFor({ state: 'visible' });
    await settle(page, 300);
    await shot(page, 'overlay-dialog', '1440', 'dark', 'copper', 'open');

    const comboInput = editDialog.locator('input[role="combobox"], [role="combobox"]').first();
    if (await comboInput.isVisible().catch(() => false)) {
      await comboInput.click();
      await comboInput.fill('a');
      await page.waitForTimeout(900);
      await shot(page, 'overlay-combobox', '1440', 'dark', 'copper', 'open');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const expandedAfterEsc = await comboInput.getAttribute('aria-expanded');
      report.checks.overlayChecks.push({
        probe: 'combobox-escape-closes-popup-keeps-dialog',
        ok: expandedAfterEsc === 'false' && (await editDialog.isVisible()),
        expandedAfterEsc,
        dialogVisible: await editDialog.isVisible(),
      });
    }

    const delBtn = editDialog.getByRole('button', { name: /Delete/i }).first();
    if (await delBtn.isVisible().catch(() => false)) {
      await delBtn.click();
      await page.waitForTimeout(400);
      const dialogsNow = await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count();
      await shot(page, 'overlay-sibling-confirmation', '1440', 'dark', 'copper', 'open');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      const remainingAfterEsc = await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count();
      report.checks.overlayChecks.push({
        probe: 'sibling-confirmation-escape-closes-only-child',
        ok: dialogsNow >= 2 && remainingAfterEsc === 1 && (await editDialog.isVisible()),
        dialogsNow,
        remainingAfterEsc,
      });
    }
    await closeAllOverlays(page);

    const filterBtn = page.getByRole('button', { name: /Show filters/i }).first();
    await filterBtn.click({ timeout: 8000 });
    await page.waitForTimeout(250);
    const selBtn = page.locator('button#filter-artist, button[aria-label="Artist"]').first();
    if (await selBtn.isVisible().catch(() => false)) {
      await selBtn.click();
      await page.waitForTimeout(350);
      await shot(page, 'overlay-select', '1440', 'dark', 'copper', 'open');
      report.checks.overlayChecks.push({
        probe: 'select-listbox-open-in-filter-overlay',
        ok: (await page.locator('[role="listbox"]:visible').count()) >= 1,
      });
      await closeAllOverlays(page);
    }
    report.checks.overlayChecks.push({
      probe: 'overlays-closed-background-interactive',
      ok: (await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count()) === 0,
    });
    await context.close();
  });

  // 5. Reduced motion, 200% text, RTL, gallery reference comparison captures.
  {
    const { context, page } = await newSession({ vp: '1440', theme: 'light', reducedMotion: 'reduce' });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 400);
    await shot(page, 'reduced-motion', '1440', 'light', 'copper', 'populated');
    await context.close();
  }
  {
    const { context, page } = await newSession({ vp: '1440', theme: 'light' });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page, 400);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(400);
    await shot(page, 'text-200pct', '1440', 'light', 'copper', 'probe');
    await checkOverflow(page, 'text-200pct-1440');
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; document.documentElement.dir = 'rtl'; });
    await page.waitForTimeout(300);
    await shot(page, 'rtl', '1440', 'light', 'copper', 'probe');
    await context.close();
  }

  // Reduced motion skeleton animation computed check (during real delayed load).
  {
    const { context, page } = await newSession({ vp: '1440', reducedMotion: 'reduce' });
    await page.route('**/api/songs*', async (route) => { await sleep(1500); await route.continue(); });
    await page.goto(BASE + '/tracks', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    const anims = await page.evaluate(() => Array.from(document.querySelectorAll('.kit-skeleton')).slice(0, 5).map((el) => {
      const cs = getComputedStyle(el);
      return { animationName: cs.animationName, animationDuration: cs.animationDuration };
    }));
    for (const a of anims) {
      report.checks.reducedMotion.push({ probe: 'skeleton-shimmer-reduced-motion', ok: a.animationName === 'none' || parseFloat(a.animationDuration) === 0, ...a });
    }
    await context.close();
  }

  // Design-system gallery reference captures for canonical comparison.
  const galleryPath = path.join(os.homedir(), '.agents/skills/interface-design-library/examples/gallery.html');
  if (existsSync(galleryPath)) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto('file://' + galleryPath, { waitUntil: 'load' }).catch(() => {});
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.dataset.accent = 'copper';
      }, theme);
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(GAL_DIR, `gallery--1440--${theme}--copper.png`), fullPage: false });
      await page.close();
    }
  }

  report.finishedAt = new Date().toISOString();
  report.summary = {
    totalCaptures: report.captures.length,
    oledFailures: report.checks.oledGroundExactBlack.filter((x) => !x.ok).length,
    stepFailures: report.failures.length,
    contrastFailuresAA: report.checks.contrast.filter((x) => x.ratio !== null && x.ratio < 4.5).length,
    overflowFailures: report.checks.overflowProbes.filter((x) => x.ok === false).length,
    reducedMotionFailures: report.checks.reducedMotion.filter((x) => x.ok === false).length,
    overlayFailures: report.checks.overlayChecks.filter((x) => x.ok === false).length,
    pageErrorCount: report.checks.pageErrors.length,
    consoleErrorCount: report.checks.consoleErrors.length,
  };
  writeFileSync(path.join(EVIDENCE, 'capture-report.json'), JSON.stringify(report, null, 2));
  console.log('VISUAL SUMMARY', JSON.stringify(report.summary));
  await browser.close().catch(() => {});
  await cleanup();
}

void main().catch(async (err) => {
  console.error('capture-visual-matrix failed:', err);
  if (activeServer && !activeServer.killed) activeServer.kill('SIGTERM');
  process.exit(1);
});
