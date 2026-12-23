import { chromium } from '../../scripts/screenshots/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';

const API = 'http://127.0.0.1:4535';
const WEB = 'http://127.0.0.1:5190';
const ROOT = path.resolve('.audits/2026-12-23-elegance-audit');
const OUT = path.join(ROOT, 'captures');
fs.mkdirSync(OUT, { recursive: true });

async function api(p, opts = {}) {
  const res = await fetch(API + p, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
}
const firstArray = (d) => Array.isArray(d) ? d : Object.values(d ?? {}).find(Array.isArray) ?? [];

const login = await api('/api/login', { method: 'POST', body: JSON.stringify({ username: 'auditor', password: process.env.AUDIT_PASSWORD }) });
const setCookie = login.headers.get('set-cookie');
const sessionValue = setCookie.split(';')[0].split('=').slice(1).join('=');
const authed = async (p, opts = {}) => api(p, { ...opts, headers: { cookie: `sessionId=${sessionValue}`, 'content-type': 'application/json' } });

const albums = firstArray((await authed('/api/albums?limit=50')).data);
const artists = firstArray((await authed('/api/artists?limit=50')).data);
const plRes = await authed('/api/playlists');
const playlists = firstArray(plRes.data);
const smartPl = playlists.find((p) => /five.star/i.test(p.name));
const bigPl = [...playlists].filter((p) => !/five.star/i.test(p.name)).sort((a, b) => (b.songCount ?? b.songsCount ?? 0) - (a.songCount ?? a.songsCount ?? 0))[0] ?? playlists[0];
const emptyPlRes = await authed('/api/playlists', { method: 'POST', body: JSON.stringify({ name: 'Empty Shelf', description: 'A playlist with nothing on it yet.', songIds: [] }) });
const emptyPlId = emptyPlRes.data?.playlist?.id;
console.log({ albums: albums.length, artists: artists.length, bigPl: bigPl?.id, smartPl: smartPl?.id, emptyPlId });

const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
});

const probes = [];
const failures = [];

async function makeContext({ width, height, mode = 'dark', accent = 'copper', touch = false }) {
  const ctx = await browser.newContext({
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

async function settle(page, ms = 550) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => Array.from(document.querySelectorAll('img')).every((i) => i.complete), { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(ms);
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
      const cs = getComputedStyle(document.documentElement);
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const bgMd = resolveVar('var(--md-sys-color-background)');
      const surfMd = resolveVar('var(--md-sys-color-surface)');
      const cardAlias = resolveVar('var(--card)');
      const bgAlias = resolveVar('var(--background)');
      const text = [];
      const sizes = {};
      const fonts = {};
      const radii = {};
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
          if (text.length < 12) text.push(`${el.textContent.trim().slice(0, 30)} [${s.fontSize}/${s.fontWeight}]`);
        }
      }
      const unnamedBtns = [...document.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const label = b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent.trim();
        return !label;
      }).length;
      const smallButtons = [...document.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const aft = getComputedStyle(b, '::after');
        const aw = parseFloat(aft.width) || 0, ah = parseFloat(aft.height) || 0;
        const effW = Math.max(r.width, aw), effH = Math.max(r.height, ah);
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
        bodyBg, bgMd, surfMd, cardAlias, bgAlias,
        primaryBg: resolveVar('var(--md-sys-color-primary)'),
        onPrimaryBg: resolveVar('var(--md-sys-color-on-primary)'),
        primaryContainer: resolveVar('var(--md-sys-color-primary-container)'),
        chrome, sizes, fonts, radii,
        overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        title: document.title,
        h1s: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()).slice(0, 4),
        unnamedBtns, smallButtons,
        hasAudioPlaying: (() => { const a = document.querySelector('audio'); return a ? { paused: a.paused, t: a.currentTime } : null; })(),
      };
    });
    probes.push({ name, ...meta, ...p });
  } catch (e) {
    console.warn('probe failed', name, e.message);
  }
}

async function snap(page, name, meta = {}, opts = {}) {
  try {
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }).catch(() => {});
    if (!opts.keepMouse) await page.mouse.move(1, 1).catch(() => {});
    await page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 90, fullPage: false });
    await probe(page, name, meta);
    console.log('ok', name);
  } catch (e) {
    failures.push({ name, error: e.message });
    console.log('FAIL', name, e.message);
  }
}

async function startPlayback(page, albumId) {
  await page.goto(`${WEB}/albums/${albumId}`, { waitUntil: 'load' });
  await settle(page, 500);
  try {
    await page.locator('main button:has-text("Play")').first().click({ timeout: 4000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  } catch { console.warn('could not click Play on', albumId); }
}

const viewports = [
  { tag: '1440', width: 1440, height: 900, touch: false },
  { tag: '768', width: 768, height: 1024, touch: true },
  { tag: '390', width: 390, height: 844, touch: true },
];

const coreRoutes = [
  ['home', '/home'],
  ['albums', '/albums'],
  ['tracks', '/tracks'],
  ['album-artists', '/album-artists'],
  ['album-detail', `/albums/${albums[0]?.id}`],
  ['artist-detail', `/artists/${artists[0]?.id}`],
  ['playlists', '/playlists'],
  ['playlist-detail', `/playlists/${bigPl?.id}`],
  ['smart-playlist', `/playlists/${smartPl?.id}`],
  ['statistics', '/statistics'],
  ['settings-appearance', '/settings/appearance'],
  ['settings-playback', '/settings/playback'],
  ['admin-libraries', '/admin/libraries'],
  ['admin-users', '/admin/users'],
  ['search', '/search?q=velvet&type=songs'],
];

// Pass 1: core surfaces at 1440/768/390 in light and dark (playback running)
for (const mode of ['light', 'dark']) {
  for (const vp of viewports) {
    const ctx = await makeContext({ width: vp.width, height: vp.height, mode, touch: vp.touch });
    const page = await ctx.newPage();
    await startPlayback(page, albums[0]?.id);
    for (const [slug, route] of coreRoutes) {
      try {
        await page.goto(WEB + route, { waitUntil: 'load' });
        await page.addStyleTag({ content: '::-webkit-scrollbar{display:none}' }).catch(() => {});
        await settle(page);
        // keep playback alive: if audio ended, restart on tracks page rows only when needed
        await snap(page, `${slug}--${mode}--${vp.tag}`, { surface: slug, mode, vp: vp.tag });
      } catch (e) { failures.push({ name: `${slug}--${mode}--${vp.tag}`, error: e.message }); }
    }
    await ctx.close();
  }
}

// Pass 2: 1440 dark & light extras + interactions + OLED + accents
for (const mode of ['dark', 'light']) {
  const ctx = await makeContext({ width: 1440, height: 900, mode, touch: false });
  const page = await ctx.newPage();
  const extraRoutes = [
    ['genres', '/genres'], ['years', '/years'], ['labels', '/labels'], ['organize', '/organize'],
    ['settings-profile', '/settings/profile'], ['settings-library', '/settings/library'], ['settings-about', '/settings/about'],
    ['admin-status', '/admin/status'], ['admin-system-tasks', '/admin/system-tasks'],
    ['playlist-empty', `/playlists/${emptyPlId}`], ['track-detail', `/tracks`],
  ];
  await startPlayback(page, albums[1]?.id);
  for (const [slug, route] of extraRoutes) {
    await page.goto(WEB + route, { waitUntil: 'load' }).catch(() => {});
    await settle(page);
    await snap(page, `${slug}--${mode}--1440`, { surface: slug, mode, vp: '1440' });
  }

  // Interactions on dark/light 1440
  await page.goto(WEB + '/albums', { waitUntil: 'load' }); await settle(page);
  const cardHoverTarget = page.locator('a[href^="/albums/"]').filter({ has: page.locator('img') }).nth(3);
  if (await cardHoverTarget.count()) {
    await cardHoverTarget.hover().catch(() => {});
    await page.waitForTimeout(450);
    await snap(page, `albums-hover--${mode}--1440`, { surface: 'albums', mode, vp: '1440', state: 'card-hover' }, { keepMouse: true });
  }
  // Context menu on track row
  await page.goto(WEB + '/tracks', { waitUntil: 'load' }); await settle(page);
  const row = page.locator('main table tbody tr, main [role="row"]').nth(3);
  if (await row.count()) {
    await row.click({ button: 'right' }).catch(() => {});
    await page.waitForTimeout(500);
    await snap(page, `tracks-context-menu--${mode}--1440`, { surface: 'tracks', mode, vp: '1440', state: 'context-menu' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  // Filter panel on tracks
  const filterBtn = page.getByRole('button', { name: /filter/i }).first();
  if (await filterBtn.count()) {
    await filterBtn.click().catch(() => {});
    await page.waitForTimeout(400);
    await snap(page, `tracks-filter--${mode}--1440`, { surface: 'tracks', mode, vp: '1440', state: 'filter-open' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  // User menu
  const userMenu = page.getByRole('button', { name: /account|miquel|profile|user menu/i }).last();
  if (await userMenu.count()) {
    await userMenu.click().catch(() => {});
    await page.waitForTimeout(400);
    await snap(page, `topbar-menu--${mode}--1440`, { surface: 'shell', mode, vp: '1440', state: 'user-menu' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  // Search dropdown
  await page.goto(WEB + '/home', { waitUntil: 'load' }); await settle(page);
  const searchInput = page.locator('header input[type="search"], header input[placeholder*="Search" i]').first();
  if (await searchInput.count()) {
    await searchInput.click().catch(() => {});
    await searchInput.fill('velvet').catch(() => {});
    await page.waitForTimeout(900);
    await snap(page, `search-dropdown--${mode}--1440`, { surface: 'shell', mode, vp: '1440', state: 'search-dropdown' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  // Playlists create modal
  await page.goto(WEB + '/playlists', { waitUntil: 'load' }); await settle(page);
  const createBtn = page.getByRole('button', { name: /^create|^new playlist/i }).first();
  if (await createBtn.count()) {
    await createBtn.click().catch(() => {});
    await page.waitForTimeout(600);
    await snap(page, `playlist-create-modal--${mode}--1440`, { surface: 'playlists', mode, vp: '1440', state: 'modal' }, { keepMouse: true });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  // Now Playing overlay + Lyrics tab (restart playback right before)
  await startPlayback(page, albums[0]?.id);
  await page.goto(WEB + '/now-playing', { waitUntil: 'load' }).catch(() => {});
  await settle(page, 900);
  // try opening overlay via cover click if not already open
  if (!(await page.locator('#now-playing-panel-queue, #now-playing-tab-queue').count())) {
    await page.locator('footer button, [class*="player"] button').first().click().catch(() => {});
    await page.waitForTimeout(800);
  }
  await snap(page, `now-playing-queue--${mode}--1440`, { surface: 'now-playing', mode, vp: '1440' }, { keepMouse: true });
  const lyricsTab = page.locator('#now-playing-tab-lyrics');
  if (await lyricsTab.count()) {
    await lyricsTab.click().catch(() => {});
    await page.waitForTimeout(700);
    await snap(page, `now-playing-lyrics--${mode}--1440`, { surface: 'now-playing', mode, vp: '1440', state: 'lyrics' }, { keepMouse: true });
  }

  // Focus-visible ring via native Tab on home
  await page.goto(WEB + '/home', { waitUntil: 'load' }); await settle(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await page.screenshot({ path: path.join(OUT, `home-focus-visible--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });

  // Loading skeleton (delay API)
  await page.route('**/api/albums**', async (route) => { await new Promise((r) => setTimeout(r, 3500)); await route.continue(); });
  await page.goto(WEB + '/albums', { waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, `albums-loading--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });
  await page.unroute('**/api/albums**');

  // Error state (abort API)
  await page.route('**/api/albums**', (route) => route.abort('failed'));
  await page.goto(WEB + '/albums', { waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(OUT, `albums-error--${mode}--1440.jpg`), type: 'jpeg', quality: 90 });
  await page.unroute('**/api/albums**');

  await ctx.close();
}

// Pass 3: OLED and alternate accents at 1440
for (const [mode, accent] of [['oled', 'copper'], ['dark', 'green'], ['dark', 'purple'], ['dark', 'monochrome'], ['light', 'green'], ['light', 'monochrome']]) {
  const ctx = await makeContext({ width: 1440, height: 900, mode, accent, touch: false });
  const page = await ctx.newPage();
  await startPlayback(page, albums[2]?.id);
  for (const [slug, route] of [['home', '/home'], ['albums', '/albums'], ['settings-appearance', '/settings/appearance']]) {
    await page.goto(WEB + route, { waitUntil: 'load' }); await settle(page);
    await snap(page, `${slug}--${mode}-${accent}--1440`, { surface: slug, mode, accent, vp: '1440' });
  }
  await ctx.close();
}

// Pass 4: 390 dark OLED + mobile drawer + mobile Now Playing + mobile album detail
{
  const ctx = await makeContext({ width: 390, height: 844, mode: 'dark', touch: true });
  const page = await ctx.newPage();
  await startPlayback(page, albums[0]?.id);
  await page.goto(WEB + '/home', { waitUntil: 'load' }); await settle(page);
  const menuBtn = page.getByRole('button', { name: /open navigation|menu/i }).first();
  if (await menuBtn.count()) {
    await menuBtn.click().catch(() => {});
    await page.waitForTimeout(500);
    await snap(page, 'mobile-drawer--dark--390', { surface: 'shell', mode: 'dark', vp: '390', state: 'drawer' }, { keepMouse: true });
    await page.keyboard.press('Escape');
  }
  await page.goto(WEB + '/now-playing', { waitUntil: 'load' }); await settle(page, 900);
  await snap(page, 'now-playing--dark--390', { surface: 'now-playing', mode: 'dark', vp: '390' }, { keepMouse: true });
  const ctxOled = await makeContext({ width: 390, height: 844, mode: 'oled', touch: true });
  const pageO = await ctxOled.newPage();
  await pageO.goto(WEB + '/home', { waitUntil: 'load' }); await settle(pageO);
  await snap(pageO, 'home--oled--390', { surface: 'home', mode: 'oled', vp: '390' });
  await ctxOled.close();
  await ctx.close();
}

fs.writeFileSync(path.join(ROOT, 'probes.json'), JSON.stringify(probes, null, 2));
fs.writeFileSync(path.join(ROOT, 'failures.json'), JSON.stringify(failures, null, 2));
await browser.close();
console.log('DONE captures:', probes.length, 'failures:', failures.length);
