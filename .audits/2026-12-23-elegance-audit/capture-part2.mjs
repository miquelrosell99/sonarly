import { chromium } from '../../scripts/screenshots/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const API = 'http://127.0.0.1:4535';
const WEB = 'http://127.0.0.1:5190';
const ROOT = path.resolve('.audits/2026-12-23-elegance-audit');
const OUT = path.join(ROOT, 'captures');
const PROBES_FILE = path.join(ROOT, 'probes.jsonl');
fs.mkdirSync(OUT, { recursive: true });

async function api(p, opts = {}) {
  const res = await fetch(API + p, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
}
const firstArray = (d) => Array.isArray(d) ? d : Object.values(d ?? {}).find(Array.isArray) ?? [];

const login = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: 'auditor', password: process.env.AUDIT_PASSWORD }) });
const sessionValue = login.headers.get('set-cookie').split(';')[0].split('=').slice(1).join('=');
const authed = (p, opts = {}) => api(p, { ...opts, headers: { cookie: `sessionId=${sessionValue}`, 'content-type': 'application/json' } });

const albums = firstArray((await authed('/api/albums?limit=50')).data);
const artists = firstArray((await authed('/api/artists?limit=50')).data);
const playlists = firstArray((await authed('/api/playlists')).data);
const smartPl = playlists.find((p) => /five.star/i.test(p.name));
const bigPl = [...playlists].filter((p) => !/five.star/i.test(p.name)).sort((a, b) => (b.songCount ?? 0) - (a.songCount ?? 0))[0] ?? playlists[0];
const playlistsRes = playlists.find((p) => p.name === 'Empty Shelf');

let currentBrowser = null;
async function freshBrowser() {
  if (currentBrowser) await currentBrowser.close().catch(() => {});
  currentBrowser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-dev-shm-usage'],
  });
  return currentBrowser;
}
await freshBrowser();

async function makeContext({ width, height, mode = 'dark', accent = 'copper', touch = false }) {
  const ctx = await currentBrowser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1.5,
    colorScheme: mode === 'light' ? 'light' : 'dark',
    hasTouch: touch,
    isMobile: touch,
  });
  await ctx.addCookies([{ name: 'sessionId', value: sessionValue, domain: '127.0.0.1', path: '/' }]);
  await ctx.addInitScript(({ mode, accent }) => {
    localStorage.setItem('sonarly-theme', JSON.stringify({ mode, accent }));
  }, { mode, accent });
  return ctx;
}

async function settle(page, ms = 450) {
  await page.waitForTimeout(ms);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('img')).every((i) => i.complete), { timeout: 3500 }).catch(() => {});
  await page.waitForTimeout(250);
}

async function probe(page, name, meta) {
  try {
    const p = await page.evaluate(() => {
      const resolveVar = (v) => {
        const el = document.createElement('div');
        el.style.position = 'fixed'; el.style.visibility = 'hidden';
        el.style.background = v;
        document.body.appendChild(el);
        const c = getComputedStyle(el).backgroundColor;
        el.remove();
        return c;
      };
      const sizes = {}; const fonts = {}; const radii = {};
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight) continue;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        const br = s.borderTopLeftRadius;
        if (br !== '0px') radii[br] = (radii[br] || 0) + 1;
        if (el.children.length === 0 && el.textContent.trim()) {
          sizes[s.fontSize] = (sizes[s.fontSize] || 0) + 1;
          fonts[`${s.fontFamily.split(',')[0]} ${s.fontWeight}`] = (fonts[`${s.fontFamily.split(',')[0]} ${s.fontWeight}`] || 0) + 1;
        }
      }
      const unnamedBtns = [...document.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return !(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent.trim());
      }).length;
      const smallButtons = [...document.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const aft = getComputedStyle(b, '::after');
        const effW = Math.max(r.width, parseFloat(aft.width) || 0);
        const effH = Math.max(r.height, parseFloat(aft.height) || 0);
        return effW < 47.5 || effH < 47.5;
      }).map((b) => (b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 30)).slice(0, 15);
      const chrome = {};
      for (const sel of ['header', 'aside', 'footer', 'main']) {
        const el = document.querySelector(sel);
        if (el) {
          const s = getComputedStyle(el);
          chrome[sel] = { bg: s.backgroundColor, borderRight: s.borderRightWidth, borderBottom: s.borderBottomWidth, borderTop: s.borderTopWidth };
        }
      }
      return {
        attrs: { theme: document.documentElement.dataset.theme, oled: document.documentElement.dataset.oled, accent: document.documentElement.dataset.accent },
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bgMd: resolveVar('hsl(var(--md-sys-color-background))'),
        surfMd: resolveVar('hsl(var(--md-sys-color-surface))'),
        cardAlias: resolveVar('var(--card)'),
        bgAlias: resolveVar('var(--background)'),
        primaryBg: resolveVar('hsl(var(--md-sys-color-primary))'),
        onPrimaryBg: resolveVar('hsl(var(--md-sys-color-on-primary))'),
        primaryContainer: resolveVar('var(--md-sys-color-primary-container)'),
        chrome, sizes, fonts, radii,
        overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        mainScrollW: (() => { const m = document.querySelector('main'); return m ? m.scrollWidth - m.clientWidth : 0; })(),
        title: document.title,
        h1s: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()).slice(0, 4),
        unnamedBtns, smallButtons,
        footerHeight: (() => { const f = document.querySelector('footer'); return f ? Math.round(f.getBoundingClientRect().height) : 0; })(),
      };
    });
    fs.appendFileSync(PROBES_FILE, JSON.stringify({ name, ...meta, ...p }) + '\n');
  } catch (e) {
    console.warn('probe failed', name, e.message);
  }
}

async function snap(page, name, meta = {}, opts = {}) {
  try {
    if (!opts.keepFocus) {
      await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }).catch(() => {});
    }
    if (!opts.keepMouse) await page.mouse.move(1, 1).catch(() => {});
    await page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 90, fullPage: false });
    await probe(page, name, meta);
    console.log('ok', name);
  } catch (e) {
    console.log('FAIL', name, e.message.slice(0, 120));
  }
}

async function startPlayback(page, albumId) {
  await page.goto(`${WEB}/albums/${albumId}`, { waitUntil: 'domcontentloaded' });
  await settle(page, 500);
  try {
    await page.locator('main button:has-text("Play")').first().click({ timeout: 3500 });
    await page.waitForTimeout(900);
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  } catch {}
}

async function runPass(label, fn) {
  try {
    console.log('=== PASS', label);
    await fn();
  } catch (e) {
    console.error('PASS ERROR', label, e.message);
  } finally {
    if (currentBrowser) await currentBrowser.close().catch(() => {});
  }
}

const coreRoutes = [
  ['home', '/home'], ['albums', '/albums'], ['tracks', '/tracks'], ['album-artists', '/album-artists'],
  ['album-detail', `/albums/${albums[0]?.id}`], ['artist-detail', `/artists/${artists[0]?.id}`],
  ['playlists', '/playlists'], ['playlist-detail', `/playlists/${bigPl?.id}`],
  ['smart-playlist', `/playlists/${smartPl?.id}`], ['statistics', '/statistics'],
  ['settings-appearance', '/settings/appearance'], ['settings-playback', '/settings/playback'],
  ['admin-libraries', '/admin/libraries'], ['admin-users', '/admin/users'],
  ['search', '/search?q=velvet&type=songs'],
];

// Probe-only pass to recover computed metrics for Pass 1 surfaces that lack probes
for (const mode of (process.env.RUN_PROBES === '1' ? ['light', 'dark'] : [])) {
  for (const vp of [{ tag: '1440', width: 1440, height: 900, touch: false }, { tag: '768', width: 768, height: 1024, touch: true }, { tag: '390', width: 390, height: 844, touch: true }]) {
    await runPass(`probes-${mode}-${vp.tag}`, async () => {
      await freshBrowser();
      const ctx = await makeContext({ width: vp.width, height: vp.height, mode, touch: vp.touch });
      const page = await ctx.newPage();
      await startPlayback(page, albums[0]?.id);
      for (const [slug, route] of coreRoutes) {
        await page.goto(WEB + route, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForTimeout(650);
        await probe(page, `${slug}--${mode}--${vp.tag}`, { surface: slug, mode, vp: vp.tag, probeOnly: true });
      }
    });
  }
}

// Remaining dark captures at 768 and 390
for (const vp of [{ tag: '768', width: 768, height: 1024, touch: true }, { tag: '390', width: 390, height: 844, touch: true }]) {
  await runPass(`dark-captures-${vp.tag}`, async () => {
    await freshBrowser();
    const ctx = await makeContext({ width: vp.width, height: vp.height, mode: 'dark', touch: vp.touch });
    const page = await ctx.newPage();
    await startPlayback(page, albums[0]?.id);
    for (const [slug, route] of coreRoutes) {
      await page.goto(WEB + route, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await settle(page);
      await snap(page, `${slug}--dark--${vp.tag}`, { surface: slug, mode: 'dark', vp: vp.tag });
    }
  });
}

// Extras + interactions + overlays at 1440
for (const mode of ['dark', 'light']) {
  await runPass(`extras-${mode}`, async () => {
    await freshBrowser();
    const ctx = await makeContext({ width: 1440, height: 900, mode, touch: false });
    const page = await ctx.newPage();
    const extraRoutes = [
      ['genres', '/genres'], ['years', '/years'], ['labels', '/labels'], ['organize', '/organize'],
      ['settings-profile', '/settings/profile'], ['settings-library', '/settings/library'], ['settings-about', '/settings/about'],
      ['admin-status', '/admin/status'], ['admin-system-tasks', '/admin/system-tasks'],
      ['playlist-empty', `/playlists/${playlistsRes?.id}`],
    ];
    for (const [slug, route] of extraRoutes) {
      await page.goto(WEB + route, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await settle(page);
      await snap(page, `${slug}--${mode}--1440`, { surface: slug, mode, vp: '1440' });
    }

    await page.goto(WEB + '/albums', { waitUntil: 'domcontentloaded' }); await settle(page);
    const cardHoverTarget = page.locator('main a[href^="/albums/"]').filter({ has: page.locator('img') }).nth(5);
    if (await cardHoverTarget.count()) {
      await cardHoverTarget.hover().catch(() => {});
      await page.waitForTimeout(400);
      await snap(page, `albums-hover--${mode}--1440`, { surface: 'albums', mode, vp: '1440', state: 'card-hover' }, { keepMouse: true });
    }
    // Album context menu (card right click)
    if (await cardHoverTarget.count()) {
      await cardHoverTarget.click({ button: 'right' }).catch(() => {});
      await page.waitForTimeout(400);
      await snap(page, `albums-context-menu--${mode}--1440`, { surface: 'albums', mode, vp: '1440', state: 'context-menu' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }
    // Tracks list view + context menu on a song row
    await page.goto(WEB + '/tracks', { waitUntil: 'domcontentloaded' }); await settle(page);
    const row = page.locator('main table tbody tr').nth(3);
    if (await row.count()) {
      await row.click({ button: 'right' }).catch(() => {});
      await page.waitForTimeout(400);
      await snap(page, `tracks-context-menu--${mode}--1440`, { surface: 'tracks', mode, vp: '1440', state: 'context-menu' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }
    // Filter panel from TopBar
    const filterBtn = page.locator('header button').filter({ has: page.locator('svg, use') }).nth(2);
    const headerFilter = page.getByRole('button', { name: /filters?/i }).first();
    if (await headerFilter.count()) {
      await headerFilter.click().catch(() => {});
      await page.waitForTimeout(400);
      await snap(page, `tracks-filter--${mode}--1440`, { surface: 'tracks', mode, vp: '1440', state: 'filter-open' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }
    // User menu
    await page.goto(WEB + '/home', { waitUntil: 'domcontentloaded' }); await settle(page);
    const userMenu = page.getByRole('button', { name: /miquel rosell/i }).first();
    if (await userMenu.count()) {
      await userMenu.click().catch(() => {});
      await page.waitForTimeout(400);
      await snap(page, `topbar-menu--${mode}--1440`, { surface: 'shell', mode, vp: '1440', state: 'user-menu' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }
    // Search dropdown
    const searchInput = page.locator('header input').first();
    if (await searchInput.count()) {
      await searchInput.click().catch(() => {});
      await searchInput.fill('velvet').catch(() => {});
      await page.waitForTimeout(800);
      await snap(page, `search-dropdown--${mode}--1440`, { surface: 'shell', mode, vp: '1440', state: 'search-dropdown' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }
    // Create playlist modal
    await page.goto(WEB + '/playlists', { waitUntil: 'domcontentloaded' }); await settle(page);
    const createBtn = page.getByRole('button', { name: /create/i }).first();
    if (await createBtn.count()) {
      await createBtn.click().catch(() => {});
      await page.waitForTimeout(600);
      await snap(page, `playlist-create-modal--${mode}--1440`, { surface: 'playlists', mode, vp: '1440', state: 'modal' }, { keepMouse: true });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    // Column config modal on Tracks
    await page.goto(WEB + '/tracks', { waitUntil: 'domcontentloaded' }); await settle(page);
    const gearBtn = page.locator('main button[aria-label*="olumn" i], main button[title*="olumn" i]').first();
    if (await gearBtn.count()) {
      await gearBtn.click().catch(() => {});
      await page.waitForTimeout(500);
      await snap(page, `columns-modal--${mode}--1440`, { surface: 'tracks', mode, vp: '1440', state: 'columns-modal' }, { keepMouse: true });
      await page.keyboard.press('Escape');
    }

    // Now Playing overlay via cover button
    await startPlayback(page, albums[0]?.id);
    await page.locator('button[aria-label="Open Now Playing"]').first().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await snap(page, `now-playing-queue--${mode}--1440`, { surface: 'now-playing', mode, vp: '1440' }, { keepMouse: true });
    const lyricsTab = page.locator('#now-playing-tab-lyrics');
    if (await lyricsTab.count()) {
      await lyricsTab.click().catch(() => {});
      await page.waitForTimeout(700);
      await snap(page, `now-playing-lyrics--${mode}--1440`, { surface: 'now-playing', mode, vp: '1440', state: 'lyrics' }, { keepMouse: true });
    }

    // Focus-visible ring via native Tab on home
    await page.goto(WEB + '/home', { waitUntil: 'domcontentloaded' }); await settle(page);
    for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
    await page.screenshot({ path: path.join(OUT, `home-focus-visible--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });

    // Loading skeleton
    await page.route('**/api/albums**', async (route) => { await new Promise((r) => setTimeout(r, 3500)); await route.continue(); });
    await page.goto(WEB + '/albums', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, `albums-loading--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });
    await page.unroute('**/api/albums**');

    // Error state
    await page.route('**/api/albums**', (route) => route.abort('failed'));
    await page.goto(WEB + '/albums', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(OUT, `albums-error--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });
    await page.unroute('**/api/albums**');
  });
}

// OLED and alternate accents at 1440
for (const [mode, accent] of [['oled', 'copper'], ['dark', 'green'], ['dark', 'purple'], ['dark', 'monochrome'], ['light', 'green'], ['light', 'monochrome']]) {
  await runPass(`accent-${mode}-${accent}`, async () => {
    await freshBrowser();
    const ctx = await makeContext({ width: 1440, height: 900, mode, accent, touch: false });
    const page = await ctx.newPage();
    await startPlayback(page, albums[2]?.id);
    for (const [slug, route] of [['home', '/home'], ['albums', '/albums'], ['settings-appearance', '/settings/appearance']]) {
      await page.goto(WEB + route, { waitUntil: 'domcontentloaded' }); await settle(page);
      await snap(page, `${slug}--${mode}-${accent}--1440`, { surface: slug, mode, accent, vp: '1440' });
    }
  });
}

// Mobile drawer + mobile Now Playing + OLED 390
await runPass('mobile-states', async () => {
  await freshBrowser();
  const ctx = await makeContext({ width: 390, height: 844, mode: 'dark', touch: true });
  const page = await ctx.newPage();
  await startPlayback(page, albums[0]?.id);
  await page.goto(WEB + '/home', { waitUntil: 'domcontentloaded' }); await settle(page);
  const menuBtn = page.getByRole('button', { name: /toggle navigation/i }).first();
  if (await menuBtn.count()) {
    await menuBtn.click().catch(() => {});
    await page.waitForTimeout(500);
    await snap(page, 'mobile-drawer--dark--390', { surface: 'shell', mode: 'dark', vp: '390', state: 'drawer' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  await page.locator('button[aria-label="Open Now Playing"]').first().click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(1000);
  await snap(page, 'now-playing--dark--390', { surface: 'now-playing', mode: 'dark', vp: '390' }, { keepMouse: true });
});

if (currentBrowser) await currentBrowser.close().catch(() => {});
console.log('ALL PART 2 DONE');
