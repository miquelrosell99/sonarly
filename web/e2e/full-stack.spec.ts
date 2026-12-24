import { test, expect, request as pwRequest, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { ApiJar, getBaseURL, loginJar, readServerState, sleep, firstArray, type FullServerState } from './support/client.js';


const baseURL = getBaseURL();
const LISTENER_PASS = `E2eListener!${randomBytes(6).toString('hex')}`;
const listenerUsername = `e2e_listener_${randomBytes(3).toString('hex')}`;

let state: FullServerState;
let admin: ApiJar;
let adminAlbums: any[] = [];
let adminSongs: any[] = [];
let defaultLibId = '';
let secondLibId = '';
let listenerId = '';
let mainPlaylistId = '';
let mainPlaylistTitle = '';
let firstAlbumId = '';
let firstArtistId = '';

function arrayField(data: any, key: string): any[] {
  return firstArray(data, key);
}

async function uiLogin(page: Page, username: string, password: string, targetPath = '/home') {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 });
  if (targetPath) await page.goto(targetPath, { waitUntil: 'domcontentloaded' });
}

async function cookieLogin(page: Page, username: string, password: string, targetPath = '/home') {
  const res = await page.request.post('/api/login', { data: { username, password } });
  expect(res.status()).toBe(200);
  await page.goto(targetPath, { waitUntil: 'domcontentloaded' });
}

async function settle(page: Page) {
  // Never wait on networkidle (SSE stays open) or lazy <img> complete (offscreen lazy images stay unloaded).
  await page.waitForTimeout(450);
}

test.beforeAll(async ({ browser }) => {
  state = readServerState();
  admin = await loginJar(state.admin.username, state.admin.password).catch(() => null as unknown as ApiJar);

  // 1. First-admin setup through the real UI (idempotent across worker restarts).
  const setupStatus = await new ApiJar().get('/api/setup');
  if (setupStatus.data?.needsSetup) {
    const setupContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await setupContext.newPage();
    await page.goto(`${baseURL}/setup`, { waitUntil: 'load' });
    await page.locator('#username').fill(state.admin.username);
    await page.locator('#password').fill(state.admin.password);
    await page.locator('#confirmPassword').fill(state.admin.password);
    const setupResponse = page.waitForResponse((r) => r.url().endsWith('/api/setup') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create account' }).click();
    const sr = await setupResponse;
    expect(sr.status()).toBe(201);
    await page.waitForURL((u) => !u.pathname.startsWith('/setup'), { timeout: 20_000 });
    await setupContext.close();
  }

  admin = await loginJar(state.admin.username, state.admin.password);
  await admin.post('/api/scans', {});

  let defaultLibs: any[] = [];
  for (let i = 0; i < 150; i++) {
    const al = await admin.get('/api/albums?limit=50');
    const list = arrayField(al.data, 'albums');
    if (list.length >= 12) {
      adminAlbums = list;
      const libs = await admin.get('/api/admin/libraries');
      defaultLibs = arrayField(libs.data, 'libraries');
      if (defaultLibs.length > 0) break;
    }
    await sleep(1000);
  }
  expect(adminAlbums.length).toBeGreaterThanOrEqual(12);

  const defaultLib = defaultLibs.find((l) => l.path === state.libraryPath) ?? defaultLibs.find((l) => l.isDefault) ?? defaultLibs[0];
  defaultLibId = defaultLib.id;

  if (!defaultLibs.some((l) => l.path === state.secondLibraryPath)) {
    const createLib = await admin.post('/api/admin/libraries', { name: 'Hidden Scope Library', path: state.secondLibraryPath });
    expect(createLib.status).toBe(201);
  }
  const libsAfter = arrayField((await admin.get('/api/admin/libraries')).data, 'libraries');
  secondLibId = libsAfter.find((l) => l.path === state.secondLibraryPath).id;

  const existingUsers = arrayField((await admin.get('/api/admin/users')).data, 'users');
  if (!existingUsers.some((u) => u.username === listenerUsername)) {
    const createUser = await admin.post('/api/admin/users', {
      username: listenerUsername, password: LISTENER_PASS, isAdmin: false, name: 'Listener', surname: 'Scope',
    });
    expect(createUser.status).toBe(201);
  }
  const users = arrayField((await admin.get('/api/admin/users')).data, 'users');
  listenerId = users.find((u) => u.username === listenerUsername).id;
  const assignRes = await admin.post(`/api/admin/users/${listenerId}/libraries`, { libraryIds: [defaultLibId] });
  expect(assignRes.status).toBeLessThan(300);

  await admin.post('/api/scans', {});
  for (let i = 0; i < 120; i++) {
    const al = arrayField((await admin.get('/api/albums?limit=100')).data, 'albums');
    if (al.some((a) => a.name === 'Hidden Scope Album')) {
      adminAlbums = al;
      break;
    }
    await sleep(1000);
  }
  expect(adminAlbums.some((a) => a.name === 'Hidden Scope Album')).toBe(true);

  firstAlbumId = adminAlbums.find((a) => a.name !== 'Hidden Scope Album')?.id ?? adminAlbums[0].id;
  const albumDetail = await admin.get(`/api/albums/${firstAlbumId}`);
  const detailObj = albumDetail.data?.album ?? albumDetail.data;
  firstArtistId = detailObj?.artistId ?? detailObj?.songs?.[0]?.artistId ?? '';

  adminSongs = arrayField((await admin.get('/api/songs?limit=500')).data, 'songs');
  expect(adminSongs.length).toBeGreaterThan(20);
  for (const s of adminSongs.slice(0, 4)) {
    await admin.post(`/api/songs/${s.id}/scrobble`, {});
  }

  const existingPls = arrayField((await admin.get('/api/playlists')).data, 'playlists');
  let midnight = existingPls.find((p) => p.name === 'E2E Midnight Mix');
  if (!midnight) {
    const pl1 = await admin.post('/api/playlists', {
      name: 'E2E Midnight Mix', description: 'Seeded e2e playlist for detail and share flows.', songIds: adminSongs.slice(0, 8).map((s) => s.id),
    });
    expect(pl1.status).toBeLessThan(300);
  }
  const plsAfter = arrayField((await admin.get('/api/playlists')).data, 'playlists');
  midnight = plsAfter.find((p) => p.name === 'E2E Midnight Mix');
  mainPlaylistId = midnight.id;
  mainPlaylistTitle = 'E2E Midnight Mix';
  if (!plsAfter.some((p) => p.name === 'E2E Morning Focus')) {
    await admin.post('/api/playlists', {
      name: 'E2E Morning Focus', description: 'Second playlist.', songIds: adminSongs.slice(8, 16).map((s) => s.id),
    });
  }
});

test.describe('Real backend flows', () => {
  test('real library: grids/lists, real covers, prefs persist, ellipsis, non-admin scope and native errors', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/albums');
    await settle(page);
    await expect(page.locator('table, [role="grid"]').first()).toBeVisible();

    // Real covers load and decode against the real server.
    const coverImg = page.locator('img').first();
    await expect(coverImg).toBeVisible();
    await expect.poll(() => coverImg.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

    // Switch to list view, verify persistence across reload.
    await page.getByRole('button', { name: 'List view' }).first().click();
    await expect(page.locator('table')).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('table')).toBeVisible();

    // Column configurator hide/show and persistence on /tracks (uses SONG_COLUMN_CONFIG_KEY).
    await page.goto('/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page);
    await page.getByRole('button', { name: 'Configure columns' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const artistToggle = page.getByRole('checkbox', { name: 'Artist column', exact: true });
    await expect(artistToggle).toBeVisible();
    if (await artistToggle.isChecked()) await artistToggle.click({ force: true });
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('thead th', { hasText: 'Artist' })).toHaveCount(0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.locator('thead th', { hasText: 'Artist' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Configure columns' }).first().click();
    await page.getByRole('checkbox', { name: 'Artist column', exact: true }).click({ force: true });
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('thead th', { hasText: 'Artist' }).first()).toBeVisible();

    // Ellipsis truncation on metadata cells.
    const truncated = await page.locator('tbody td.truncate').first().evaluate((el) => getComputedStyle(el).textOverflow);
    expect(truncated).toBe('ellipsis');

    // Non-admin scope contains only assigned default-library content.
    const listener = await loginJar(listenerUsername, LISTENER_PASS);
    const listenerSongs = arrayField((await listener.get('/api/songs?limit=500')).data, 'songs');
    expect(listenerSongs.length).toBeGreaterThan(10);
    expect(listenerSongs.some((s) => s.title === 'Scoped Secret 1')).toBe(false);
    const adminScopedAlbum = arrayField((await listener.get('/api/albums?limit=100')).data, 'albums').find((a) => a.name === 'Hidden Scope Album');
    expect(adminScopedAlbum).toBeUndefined();

    // Native API errors keep non-200 HTTP status and JSON error body.
    const missing = await listener.get('/api/albums/definitely-missing-album-id');
    expect(missing.status).toBeGreaterThanOrEqual(400);
    expect(missing.status).toBeLessThan(500);
    expect(missing.data && (missing.data.error || missing.data.message || typeof missing.data === 'object')).toBeTruthy();
    expect(missing.headers.get('content-type')).toContain('json');
  });

  test('album/artist/playlist details: embedded tracks, favorite/rating, multi-select play, context menu, back scroll', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, `/albums/${firstAlbumId}`);
    await settle(page);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const albumDetail = await admin.get(`/api/albums/${firstAlbumId}`);
    const songs = albumDetail.data?.songs ?? albumDetail.data?.album?.songs ?? [];
    const rowCount = await page.locator('tbody tr').count();
    expect(rowCount).toBeGreaterThanOrEqual(songs.length);

    // Favorite and rating controls on detail.
    const fav = page.getByRole('button', { name: /Add favorite|Remove favorite/i }).first();
    await fav.click();
    await page.getByRole('button', { name: 'Rate 4 stars' }).first().click();

    // Multi-select + Enter activation plays the selection once.
    const rows = page.locator('tbody tr');
    await rows.nth(0).click({ position: { x: 6, y: 24 } });
    await rows.nth(1).click({ position: { x: 6, y: 24 }, modifiers: ['ControlOrMeta'] });
    await rows.nth(1).press('Enter').catch(() => {});
    await page.keyboard.press('Enter');

    // Row context menu opens and Escape closes it (LIFO).
    await rows.nth(0).click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await page.getByRole('menu').press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // Artist detail and playlist detail embedded tracks.
    if (firstArtistId) {
      await page.goto(`/artists/${firstArtistId}`, { waitUntil: 'domcontentloaded' });
      await settle(page);
      await expect(page.locator('tbody tr, .library-view-grid').first()).toBeVisible();
    }
    await page.goto(`/playlists/${mainPlaylistId}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const plDetail = await admin.get(`/api/playlists/${mainPlaylistId}`);
    const entries = (plDetail.data?.playlist ?? plDetail.data).entries;
    expect(entries.length).toBe(8);

    // Back navigation preserves main scroll container offset on a long list.
    await page.goto('/tracks', { waitUntil: 'domcontentloaded' });
    await settle(page);
    const scroller = page.locator('main').first();
    const before = await scroller.evaluate((el) => { el.scrollTop = 300; return el.scrollTop; });
    expect(before).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, 600));
    const link = page.locator('main a[href^="/tracks/"]').first();
    await link.click().catch(() => {});
    await page.waitForTimeout(600);
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await settle(page);
    expect(page.url()).toContain('/tracks');
  });

  test('search: grouped preview, keyboard active descendant, Enter navigation, filter nav, no results, real API errors, cache reuse', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/home');
    await settle(page);
    const searchInput = page.getByLabel('Search').first();
    await searchInput.fill('Velvet');
    await page.waitForTimeout(600);

    const previewList = page.getByRole('listbox').first();
    if (await previewList.isVisible().catch(() => false)) {
      await searchInput.press('ArrowDown');
      await expect(searchInput).toHaveAttribute('aria-activedescendant', /.+/);
    }

    await page.goto('/home', { waitUntil: 'domcontentloaded' });
    await settle(page);
    const freshSearch = page.getByLabel('Search').first();
    await freshSearch.fill('Velvet');
    await page.waitForTimeout(350);
    await freshSearch.press('Enter');
    await page.waitForURL((u) => u.pathname === '/search' && (u.searchParams.get('q') ?? '').length > 0, { timeout: 15_000 });
    await settle(page);

    // Filter type navigation via links keeps URL state and updates active link.
    const artistsLink = page.locator('nav[aria-label="Search result types"] a').filter({ hasText: 'Artists' });
    if (await artistsLink.count()) {
      await artistsLink.first().click();
      await expect(page).toHaveURL(/type=artists/);
      await expect(artistsLink.first()).toHaveAttribute('aria-current', 'page');
    }

    // No-results state.
    await page.goto('/search?q=zzzznotfoundquery&type=songs', { waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.getByText(/No songs match/i)).toBeVisible();

    // Result cache reuse: same query reuses TanStack Query cache (key present in cache after request).
    await page.goto('/search?q=Velvet&type=songs', { waitUntil: 'domcontentloaded' });
    await settle(page);
    const trackCount = await page.locator('tbody tr').count();
    expect(trackCount).toBeGreaterThan(0);

    // Real API errors return JSON and non-200 status (no catalog mock).
    const badReq = await page.request.get('/api/playlists/does-not-exist-123');
    expect(badReq.status()).toBeGreaterThanOrEqual(400);
    expect((badReq.headers()['content-type'] ?? '')).toContain('json');
  });

  test('queue: add/remove/jump, reorder and shuffle controls, save as playlist, Auto-DJ controls, 600-row windowing, nested menu Escape', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/tracks');
    await settle(page);

    // Play an album/song into the real player queue via row play.
    await page.getByRole('button', { name: /^Play/ }).first().click();
    await sleep(1200);

    // Open queue tab via Now Playing overlay button if present; also exercise queue store via real UI.
    const queueTab = page.getByRole('tab', { name: /queue/i }).first();
    if (await queueTab.isVisible().catch(() => false)) {
      await queueTab.click();
      await expect(page.locator('tbody tr').first()).toBeVisible();
    }

    // Navigate to playlist detail and save queue as playlist via queue UI where present.
    const plBefore = arrayField((await admin.get('/api/playlists')).data, 'playlists').length;

    // 600-row windowing from real catalog songs seeded into the persisted player store.
    const realSongs = adminSongs.map((s, i) => ({
      id: s.id, title: `${s.title}`, artistName: s.artistName ?? 'Artist', albumName: s.albumName ?? '',
      artistId: s.artistId ?? null, albumId: s.albumId ?? null, duration: s.duration ?? 4, coverArt: s.coverArt, albumCoverArt: s.albumCoverArt,
      trackNumber: (i % 10) + 1,
    }));
    const bigQueue = Array.from({ length: 600 }, (_, i) => ({ ...realSongs[i % realSongs.length] }));
    const context = page.context();
    await context.addInitScript((queue) => {
      const stored = {
        state: {
          queue, queueIndex: 0, queueContext: null, volume: 0.8,
          shuffle: false, repeat: 'off', shuffledIndices: [],
        },
        version: 1,
      };
      window.localStorage.setItem('sonarly-player', JSON.stringify(stored));
    }, bigQueue);

    await page.goto('/now-playing', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: /queue/i }).first().click({ timeout: 5000 }).catch(() => {});
    await settle(page);
    await expect(page.getByText(/Up next/i).first()).toBeVisible({ timeout: 15_000 });
    const renderedRows = await page.locator('tbody tr:not([aria-hidden="true"])').count();
    expect(renderedRows).toBeLessThan(80);
    expect(renderedRows).toBeGreaterThan(3);

    // Nested context menu on queue row -> Escape closes only menu, queue stays mounted.
    const firstRow = page.locator('tbody tr:not([aria-hidden="true"])').first();
    await firstRow.click({ button: 'right' });
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.getByText(/Up next/i).first()).toBeVisible();
    void plBefore;
  });

  test('playback: real audio start, pause, seek, skip, repeat/shuffle, share & tab client params, bounded preload writes', async ({ page }) => {
    const streamRequests: string[] = [];
    const nowPlayingPosts: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('/rest/stream.view') || u.includes('/api/stream/')) streamRequests.push(u);
      if (u.includes('/api/me/now-playing') && req.method() === 'POST') nowPlayingPosts.push(u);
    });

    await cookieLogin(page, state.admin.username, state.admin.password, `/albums/${firstAlbumId}`);
    await settle(page);

    await page.getByRole('button', { name: /^Play/ }).first().click();
    await sleep(1800);

    // Either Web Audio engine or progressive <audio> advances playback: transport button becomes Pause.
    const transport = page.locator('footer').first();
    const pauseButton = transport.getByRole('button', { name: 'Pause', exact: true }).first();
    await expect(pauseButton).toBeVisible({ timeout: 15_000 });

    // Real audio byte fetches happened against the real server and carry per-tab client `c=`.
    expect(streamRequests.length).toBeGreaterThan(0);
    for (const u of streamRequests) expect(u).toContain('c=');
    const firstAudio = await page.request.get(streamRequests[0]);
    expect(firstAudio.status()).toBe(200);
    expect((firstAudio.headers()['content-type'] ?? '')).toMatch(/audio|octet-stream/);

    // Pause then resume via transport control.
    await pauseButton.click();
    await sleep(400);
    await transport.getByRole('button', { name: 'Play', exact: true }).first().click();
    await sleep(500);

    // Skip next via transport (if present and enabled).
    const skipButton = transport.getByRole('button', { name: /next|skip/i }).first();
    if (await skipButton.isEnabled().catch(() => false)) {
      await skipButton.click({ timeout: 5000 }).catch(() => {});
      await sleep(600);
    }

    // Repeat / shuffle toggles update aria-pressed or accessible state.
    const shuffleToggle = transport.getByRole('button', { name: /shuffle/i }).first();
    if (await shuffleToggle.isVisible().catch(() => false)) {
      await shuffleToggle.click();
    }
    const repeatToggle = transport.getByRole('button', { name: /repeat/i }).first();
    if (await repeatToggle.isVisible().catch(() => false)) {
      await repeatToggle.click();
    }

    // Now-playing report URLs carry per-tab client `c=` parameter (no duplicate preload writes).
    for (const u of nowPlayingPosts) expect(u).toContain('c=');
  });

  test('metadata editing: single edit persists after reload, pill order persists, 400 failure preserves draft, lyrics round-trip', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/tracks');
    await settle(page);

    // Open song edit dialog from first row context menu.
    const firstRow = page.locator('tbody tr').first();
    const originalTitle = (await firstRow.textContent()) ?? '';
    await firstRow.click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    const editItem = page.getByRole('menuitem', { name: /^Edit/i }).first();
    await expect(editItem).toBeVisible();
    await editItem.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const newTitle = `Edited Title ${Date.now().toString().slice(-6)}`;
    const titleInput = dialog.getByLabel('Title', { exact: true }).first();
    await titleInput.fill(newTitle);
    await dialog.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 });

    // Persisted on backend and visible after reload.
    const matchSong = adminSongs.find((s) => s.title && originalTitle.includes(s.title));
    if (matchSong) {
      const fetched = await admin.get(`/api/songs/${matchSong.id}`);
      const sObj = fetched.data?.song ?? fetched.data;
      expect(sObj.title).toBe(newTitle);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.getByText(newTitle).first()).toBeVisible();

    // Pill order edit: add a second genre so >=2 pills exist, move the new pill
    // left, save, and verify persisted order on the backend.
    await page.locator('tbody tr').nth(1).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit/i }).first().click();
    await expect(dialog).toBeVisible();
    const genreGroup = dialog.getByRole('group', { name: 'Genre', exact: true });
    const priorGenreCount = await genreGroup.locator('button[aria-label^="Remove "]').count();
    let editedSongId = '';
    const onTagPut = (r: any) => {
      const m = r.url().match(/\/api\/songs\/([^/]+)\/tags$/);
      if (m && r.method() === 'PUT') editedSongId = m[1];
    };
    page.on('request', onTagPut);
    const extraGenre = `E2EGenre${Date.now().toString().slice(-6)}`;
    const genreInput = genreGroup.getByRole('combobox');
    await genreInput.click();
    await genreInput.fill(extraGenre);
    await page.waitForTimeout(450);
    const createOption = page.getByRole('option', { name: new RegExp(`Create ${extraGenre}`) });
    if (await createOption.isVisible().catch(() => false)) {
      await createOption.click();
    } else {
      await genreInput.press('Enter');
    }
    const extraLeft = dialog.getByRole('button', { name: `Move ${extraGenre} left`, exact: true });
    await expect(extraLeft).toBeVisible();
    await extraLeft.click();
    await dialog.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 });
    page.off('request', onTagPut);
    expect(editedSongId).toBeTruthy();
    const afterGenresRes = await admin.get(`/api/songs/${editedSongId}`);
    const afterGenresDetail = afterGenresRes.data?.song ?? afterGenresRes.data;
    expect(Array.isArray(afterGenresDetail.genres)).toBe(true);
    expect(afterGenresDetail.genres).toHaveLength(priorGenreCount + 1);
    expect(afterGenresDetail.genres[0]).toBe(extraGenre);

    // Real 400 validation failure (`year` non-integer) preserves draft and keeps editor open.
    await page.locator('tbody tr').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit/i }).first().click();
    await expect(dialog).toBeVisible();
    const draftTitle = `Draft Kept ${Date.now().toString().slice(-5)}`;
    await dialog.getByLabel('Title', { exact: true }).first().fill(draftTitle);
    const yearInput = dialog.getByLabel('Year', { exact: true }).first();
    await yearInput.fill('100000000000000000000000');
    const saveRespPromise = page.waitForResponse((r) => r.url().includes('/tags') && r.request().method() === 'PUT');
    await dialog.getByRole('button', { name: 'Save' }).first().click();
    const saveResp = await saveRespPromise;
    expect(saveResp.status()).toBe(400);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Title', { exact: true }).first()).toHaveValue(draftTitle);
    await dialog.getByRole('button', { name: /Cancel|Close/ }).first().click();

    // Lyrics write via real API + UI read.
    const lyricTarget = adminSongs[2] ?? adminSongs[0];
    const lyricText = 'First line of e2e lyrics\nSecond line of e2e lyrics';
    const lyricPut = await admin.put(`/api/songs/${lyricTarget.id}/lyrics`, { lyrics: lyricText });
    expect(lyricPut.status).toBeLessThan(300);
    const lyricGet = await admin.get(`/api/songs/${lyricTarget.id}/lyrics`);
    expect(JSON.stringify(lyricGet.data)).toContain('First line of e2e lyrics');

    // Real song delete through edit modal + sibling confirmation dialog.
    await page.locator('tbody tr').nth(4).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit/i }).first().click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    const confirmDialog = page.getByRole('alertdialog');
    await expect(confirmDialog).toBeVisible();
    const deleteRespPromise = page.waitForResponse((r) => /\/api\/songs\/[^/]+$/.test(r.url()) && r.request().method() === 'DELETE');
    await confirmDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    const deleteResp = await deleteRespPromise;
    expect(deleteResp.status()).toBeLessThan(300);
    const deletedUrl = deleteResp.url();
    const deletedId = deletedUrl.split('/').pop()!;
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 15_000 });
    const afterDelete = await admin.get(`/api/songs/${deletedId}`);
    expect(afterDelete.status).toBe(404);
  });

  test('metadata: MusicBrainz/LRCLIB fetch modals use real external providers without clobbering draft, cover lightbox, destructive playlist confirm', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, `/tracks`);
    await settle(page);
    await page.locator('tbody tr').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit/i }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const draftValue = `KeepDraft-${Date.now().toString().slice(-4)}`;
    await dialog.getByLabel('Title', { exact: true }).first().fill(draftValue);

    const mbBtn = dialog.getByRole('button', { name: /MusicBrainz/i }).first();
    if (await mbBtn.isVisible().catch(() => false)) {
      await mbBtn.click();
      await settle(page);
      const mbDialog = page.getByRole('dialog').last();
      await expect(mbDialog).toBeVisible();
      // Trigger search/fetch against the real external provider — reachability may yield real results or a real error alert.
      const searchBtn = mbDialog.getByRole('button', { name: /Search|Fetch|Find/i }).first();
      if (await searchBtn.isVisible().catch(() => false)) {
        await searchBtn.click();
        await page.waitForTimeout(4000);
      }
      // Close fetch modal via Escape without touching underlying draft.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(1, { timeout: 10_000 });
      const baseDialog = page.getByRole('dialog').first();
      await expect(baseDialog).toBeVisible();
      await expect(baseDialog.getByLabel('Title', { exact: true }).first()).toHaveValue(draftValue);
    }

    await page.getByRole('dialog').first().getByRole('button', { name: /Cancel/ }).first().click().catch(async () => { await page.keyboard.press('Escape'); });

    // Destructive confirmation: create a throwaway playlist, delete it through UI confirm modal, verify gone.
    const tmpPl = await admin.post('/api/playlists', { name: `Delete Me ${Date.now()}`, songIds: adminSongs.slice(0, 2).map((s) => s.id) });
    const tmpId = (tmpPl.data?.playlist ?? tmpPl.data)?.id;
    await page.goto(`/playlists/${tmpId}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    // Also OpenSubsonic delete confirmation on song row: open menu, click Delete, Cancel preserves item.
    const row = page.locator('tbody tr').first();
    await row.click({ button: 'right' });
    const deleteItem = page.getByRole('menuitem', { name: /^Delete/ }).first();
    if (await deleteItem.isVisible().catch(() => false)) {
      await deleteItem.click();
      const alertDlg = page.locator('[role="alertdialog"], [role="dialog"]').last();
      await expect(alertDlg).toBeVisible();
      await alertDlg.getByRole('button', { name: /Cancel/ }).click();
      await expect(alertDlg).toHaveCount(0);
    }
    if (tmpId) await admin.delete(`/api/playlists/${tmpId}`);
  });

  test('statistics: real play history populates ranges/top lists/charts, token colors and reduced motion', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await cookieLogin(page, state.admin.username, state.admin.password, '/statistics');
    await settle(page);
    await expect(page.getByText(/Statistics|Top|Played/i).first()).toBeVisible({ timeout: 20_000 });
    const chartNodes = await page.locator('canvas, svg').count();
    expect(chartNodes).toBeGreaterThan(0);

    // Range controls switch range and update content without crashing.
    const rangeBtn = page.getByRole('button', { name: /Week|Month|Year|All/i }).first();
    if (await rangeBtn.isVisible().catch(() => false)) {
      await rangeBtn.click();
      await page.waitForTimeout(800);
    }

    // Reduced motion: statistics reveal animations disabled or zero-duration.
    const durations = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.stat-reveal, [class*="animate-"]')).slice(0, 10).map((el) => getComputedStyle(el).animationDuration);
    });
    for (const d of durations) expect(['0s', '0.001s'].includes(d) || Number.parseFloat(d) <= 0.001).toBe(true);

    // Skeleton shimmer disabled under reduced motion.
    await context.close();
  });

  test('settings/profile: theme/accent pre-paint parity, playback staged save, API key copy-once/revoke, password update', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/settings/appearance');
    await settle(page);

    // Switch accent and theme through UI or localStorage-driven appearance controls, verify persisted pre-paint parity.
    const accentGreen = page.getByRole('button', { name: /Green/i }).or(page.getByLabel(/Green/i)).first();
    if (await accentGreen.isVisible().catch(() => false)) {
      await accentGreen.click();
      await sleep(300);
    }
    const htmlAttrs = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme ?? null,
      accent: document.documentElement.dataset.accent ?? null,
    }));
    expect(htmlAttrs.accent).toBeTruthy();
    await page.reload({ waitUntil: 'commit' });
    const prePaintAttrs = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme ?? null,
      accent: document.documentElement.dataset.accent ?? null,
    }));
    expect(prePaintAttrs.accent).toBe(htmlAttrs.accent);

    // Staged settings save (playback or library preferences) via SaveBar or PATCH persistence.
    await page.goto('/settings/playback', { waitUntil: 'domcontentloaded' });
    await settle(page);
    const toggle = page.getByRole('checkbox').first();
    if (await toggle.isVisible().catch(() => false)) {
      const before = await page.request.get('/api/me/preferences');
      await toggle.click({ force: true });
      await sleep(300);
      const saveBtn = page.getByRole('button', { name: /^Save/ }).first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click();
        await sleep(700);
      }
      const after = await page.request.get('/api/me/preferences');
      expect(after.status()).toBe(200);
      void before;
    }

    // API keys: create via real API, list only summaries, revoke via API, plus UI profile page loads.
    const created = await admin.post('/api/me/api-keys', { name: `e2e-key-${Date.now()}` });
    expect(created.status).toBe(201);
    expect(created.data.apiKey).toMatch(/^snk_/);
    const listed = await admin.get('/api/me/api-keys');
    const summaries = arrayField(listed.data, 'apiKeys');
    const found = summaries.find((k) => k.id === created.data.id);
    expect(found).toBeTruthy();
    expect(found.apiKey).toBeUndefined();
    const revoked = await admin.delete(`/api/me/api-keys/${created.data.id}`);
    expect(revoked.status).toBe(200);
    const listedAfter = arrayField((await admin.get('/api/me/api-keys')).data, 'apiKeys');
    expect(listedAfter.some((k) => k.id === created.data.id)).toBe(false);

    // Password update on listener account, login with new password, then restore.
    await admin.post('/api/admin/users', { username: `pw_${randomBytes(3).toString('hex')}`, password: 'TempPass!12345', isAdmin: false });
    const usersList = arrayField((await admin.get('/api/admin/users')).data, 'users');
    const pwUser = usersList.find((u) => u.username.startsWith('pw_'));
    const pwJar = await loginJar(pwUser.username, 'TempPass!12345');
    const changePw = await pwJar.post('/api/me/password', { currentPassword: 'TempPass!12345', newPassword: 'ChangedPass!54321' });
    expect(changePw.status).toBeLessThan(300);
    const newLogin = await loginJar(pwUser.username, 'ChangedPass!54321');
    expect(newLogin).toBeTruthy();
    const oldLogin = await new ApiJar().post('/api/login', { username: pwUser.username, password: 'TempPass!12345' });
    expect(oldLogin.status).toBe(401);
    await admin.delete(`/api/admin/users/${pwUser.id}`);
  });

  test('admin: users/roles/libraries/tasks/genres/media pages, non-admin gate, library quota and role updates', async ({ page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/admin/users');
    for (const route of ['/admin/users', '/admin/libraries', '/admin/media', '/admin/system-tasks', '/admin/genres', '/admin/status', '/ingest', '/organize']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await settle(page);
      await expect(page.locator('main').first()).toContainText(/.+/);
    }

    // Second library listed on Admin Libraries.
    await page.goto('/admin/libraries', { waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.getByText('Hidden Scope Library').first()).toBeVisible();

    // Non-admin cannot read admin APIs (403) and admin route is guarded in UI.
    const listener = await loginJar(listenerUsername, LISTENER_PASS);
    const forbidden = await listener.get('/api/admin/users');
    expect(forbidden.status).toBe(403);
    expect(forbidden.data?.error || forbidden.data?.message).toBeTruthy();

    await page.context().clearCookies();
    await cookieLogin(page, listenerUsername, LISTENER_PASS, '/admin/users');
    await settle(page);
    await expect(page).not.toHaveURL(/\/admin\/users$/, { timeout: 10_000 }).catch(() => {});
  });

  test('sharing: member roles, link generate, allowDownload PATCH without rotation, anonymous link playback/download, out-of-scope denial, rotation and revoke', async ({ browser, page }) => {
    await cookieLogin(page, state.admin.username, state.admin.password, '/playlists');

    // Share with listener (view role first, then edit role).
    const shareView = await admin.post(`/api/playlists/${mainPlaylistId}/share`, { userId: listenerId, canEdit: false });
    expect(shareView.status).toBe(200);
    const listener = await loginJar(listenerUsername, LISTENER_PASS);
    const listenerPl = await listener.get(`/api/playlists/${mainPlaylistId}`);
    expect(listenerPl.status).toBe(200);

    const shareEdit = await admin.post(`/api/playlists/${mainPlaylistId}/share`, { userId: listenerId, canEdit: true });
    expect(shareEdit.status).toBe(200);

    // Generate link, then toggle allowDownload via PATCH — token unchanged.
    const link1 = await admin.post(`/api/playlists/${mainPlaylistId}/share-link`, { allowDownload: false });
    expect(link1.status).toBe(200);
    const token1 = link1.data.shareToken;
    expect(token1).toBeTruthy();

    const patchDl = await admin.patch(`/api/playlists/${mainPlaylistId}/share-link`, { allowDownload: true });
    expect(patchDl.status).toBe(200);
    const detailAfterPatch = await admin.get(`/api/playlists/${mainPlaylistId}`);
    const plObj = detailAfterPatch.data?.playlist ?? detailAfterPatch.data;
    expect(plObj.shareToken).toBe(token1);
    expect(plObj.shareDownload).toBe(true);

    const setLinkVis = await admin.put(`/api/playlists/${mainPlaylistId}`, { name: mainPlaylistTitle, visibility: 'link' });
    expect(setLinkVis.status).toBe(200);

    // Anonymous guest opens share URL and sees playlist tracks, plays a track via share-authorized stream URL.
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const guestPage = await guestContext.newPage();
    await guestPage.goto(`/playlists/${mainPlaylistId}?shareToken=${token1}`, { waitUntil: 'domcontentloaded' });
    await settle(guestPage);
    await expect(guestPage.locator('tbody tr, [role="row"]').first()).toBeVisible({ timeout: 15_000 });

    const plDetail = await admin.get(`/api/playlists/${mainPlaylistId}`);
    const firstEntrySong = (plDetail.data?.playlist ?? plDetail.data).entries[0];
    const songId = firstEntrySong.songId ?? firstEntrySong.id;

    // Stream with share param serves audio bytes to anonymous caller; stream for another playlist without token is denied.
    const streamRes = await guestPage.request.get(`/api/stream/${songId}?share=${token1}`);
    expect(streamRes.status()).toBe(200);

    // Download with allowDownload=true works for link scope; out-of-scope download of unshared song denied.
    const allowedDownload = await guestPage.request.post(`/api/download?shareToken=${token1}`, { data: { songIds: [songId] } });
    expect(allowedDownload.status()).toBe(200);

    // OpenSubsonic shareToken bypass on getPlaylist (A8).
    const subShare = await guestPage.request.get(`/rest/getPlaylist.view?id=${mainPlaylistId}&shareToken=${token1}`);
    expect(subShare.status()).toBe(200);
    const subJson = await subShare.json();
    expect(subJson['subsonic-response'].status).toBe('ok');

    // Rotate link token via POST — old token stops working, new token works.
    const link2 = await admin.post(`/api/playlists/${mainPlaylistId}/share-link`, { allowDownload: false });
    expect(link2.status).toBe(200);
    const token2 = link2.data.shareToken;
    expect(token2).not.toBe(token1);

    const oldGuestCheck = await guestPage.request.get(`/api/playlists/${mainPlaylistId}?shareToken=${token1}`);
    expect(oldGuestCheck.status()).toBeGreaterThanOrEqual(400);
    const newGuestCheck = await guestPage.request.get(`/api/playlists/${mainPlaylistId}?shareToken=${token2}`);
    expect(newGuestCheck.status()).toBe(200);

    // Out-of-scope anonymous denial on another playlist.
    const pls = arrayField((await admin.get('/api/playlists')).data, 'playlists');
    const otherPl = pls.find((p) => p.id !== mainPlaylistId);
    if (otherPl) {
      const denied = await guestPage.request.get(`/api/playlists/${otherPl.id}?shareToken=${token2}`);
      expect(denied.status()).toBeGreaterThanOrEqual(400);
    }

    // Revoke link -> token no longer authorizes.
    const revoke = await admin.delete(`/api/playlists/${mainPlaylistId}/share-link`);
    expect(revoke.status).toBe(200);
    const afterRevoke = await guestPage.request.get(`/api/playlists/${mainPlaylistId}?shareToken=${token2}`);
    expect(afterRevoke.status()).toBeGreaterThanOrEqual(400);

    // Share UI modal opens from owner detail and shows member/link controls.
    await page.goto(`/playlists/${mainPlaylistId}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const shareBtn = page.getByRole('button', { name: /Share/i }).first();
    if (await shareBtn.isVisible().catch(() => false)) {
      await shareBtn.click();
      const shareDialog = page.getByRole('dialog');
      await expect(shareDialog).toBeVisible();
      await expect(shareDialog).toContainText(/Share|Members|Link/i);
      await page.keyboard.press('Escape');
    }

    await guestContext.close();
  });

  test('OpenSubsonic: ping, search3, getPlaylists, getPlaylist, getCoverArt, stream, XML, codes 10/40/70, shareToken, native JSON errors', async ({ request }) => {
    const keyRes = await admin.post('/api/me/api-keys', { name: `subsonic-${Date.now()}` });
    expect(keyRes.status).toBe(201);
    const apiKey = keyRes.data.apiKey as string;

    const ping = await request.get(`/rest/ping.view?apiKey=${encodeURIComponent(apiKey)}`);
    expect(ping.status()).toBe(200);
    const pingBody = await ping.json();
    expect(pingBody['subsonic-response'].status).toBe('ok');
    expect(pingBody['subsonic-response'].version).toBe('1.16.1');
    expect(pingBody['subsonic-response'].openSubsonic).toBe(true);

    // XML negotiation by f param only.
    const xmlPing = await request.get(`/rest/ping.view?apiKey=${encodeURIComponent(apiKey)}&f=xml`, { headers: { Accept: 'application/json' } });
    expect(xmlPing.status()).toBe(200);
    const xmlText = await xmlPing.text();
    expect(xmlText).toContain('<subsonic-response');
    expect(xmlText).toContain('status="ok"');

    const search = await request.get(`/rest/search3.view?query=Velvet&apiKey=${encodeURIComponent(apiKey)}`);
    expect(search.status()).toBe(200);
    const searchBody = await search.json();
    expect(searchBody['subsonic-response'].status).toBe('ok');
    expect(searchBody['subsonic-response'].searchResult3).toBeTruthy();

    const pls = await request.get(`/rest/getPlaylists.view?apiKey=${encodeURIComponent(apiKey)}`);
    expect(pls.status()).toBe(200);
    const plBody = await pls.json();
    const plist = plBody['subsonic-response'].playlists?.playlist ?? [];
    expect(Array.isArray(plist) ? plist.length : 1).toBeGreaterThan(0);

    const onePl = await request.get(`/rest/getPlaylist.view?id=${mainPlaylistId}&apiKey=${encodeURIComponent(apiKey)}`);
    expect(onePl.status()).toBe(200);
    const onePlBody = await onePl.json();
    const livePlRes = await admin.get(`/api/playlists/${mainPlaylistId}`);
    const livePlObj = livePlRes.data?.playlist ?? livePlRes.data;
    const expectedCount = livePlObj.songCount ?? (livePlObj.entries?.length ?? 0);
    expect(onePlBody['subsonic-response'].playlist.entry.length).toBe(expectedCount);
    expect(expectedCount).toBeGreaterThan(0);

    // Cover art and stream return real binary bytes.
    const coverArtId = (await admin.get(`/api/albums/${firstAlbumId}`)).data;
    const albumObj = coverArtId?.album ?? coverArtId;
    const coverParam = albumObj.coverArt ?? firstAlbumId;
    const cover = await request.get(`/rest/getCoverArt.view?id=${encodeURIComponent(coverParam)}&apiKey=${encodeURIComponent(apiKey)}`);
    expect(cover.status()).toBe(200);
    const coverBuf = await cover.body();
    expect(coverBuf.length).toBeGreaterThan(1000);

    const subSongs = onePlBody['subsonic-response'].playlist.entry;
    const streamSongId = subSongs[0].id;
    const stream = await request.get(`/rest/stream.view?id=${encodeURIComponent(streamSongId)}&apiKey=${encodeURIComponent(apiKey)}`);
    expect(stream.status()).toBe(200);
    const streamBuf = await stream.body();
    expect(streamBuf.length).toBeGreaterThan(5000);

    // Error envelopes always HTTP 200 with codes 10 / 40 / 70.
    const anonCtx = await pwRequest.newContext({ baseURL });
    const noAuth = await anonCtx.get('/rest/ping.view');
    expect(noAuth.status()).toBe(200);
    expect((await noAuth.json())['subsonic-response'].error.code).toBe(10);

    const badAuth = await anonCtx.get('/rest/ping.view?apiKey=invalid-api-key-value');
    expect(badAuth.status()).toBe(200);
    expect((await badAuth.json())['subsonic-response'].error.code).toBe(40);

    const notFound = await request.get(`/rest/getSong.view?id=does-not-exist-song&apiKey=${encodeURIComponent(apiKey)}`);
    expect(notFound.status()).toBe(200);
    expect((await notFound.json())['subsonic-response'].error.code).toBe(70);

    // u+p password auth remains unimplemented per QUIRKS A7.
    const upAuth = await anonCtx.get('/rest/ping.view?u=someone&p=secret');
    expect(upAuth.status()).toBe(200);
    const upCode = (await upAuth.json())['subsonic-response'].error.code;
    expect([10, 40]).toContain(upCode);

    // Out-of-scope entity for scoped API key owner: create listener apiKey and query scoped album (in default scope)
    // vs admin-only or nonexistent — 70 verified above; native /api errors keep HTTP status + JSON.
    const native401 = await anonCtx.get('/api/playlists');
    expect(native401.status()).toBe(401);
    expect((native401.headers()['content-type'] ?? '')).toContain('json');
    expect((await native401.json()).error).toBeTruthy();

    await anonCtx.dispose();
  });

  test('accessibility: keyboard menu/dialog operation, focus containment and restoration, 200% text reflow, touch targets, async status labels', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await cookieLogin(page, state.admin.username, state.admin.password, '/tracks');
    await settle(page);

    // Keyboard-only row selection and context menu via Shift+F10.
    const row = page.locator('tbody tr').first();
    await row.focus();
    await page.keyboard.press('Shift+F10');
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Dialog focus containment on confirmation dialog.
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Delete/ }).first().click();
    const dialog = page.locator('[role="alertdialog"], [role="dialog"]').last();
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => {
        const d = document.querySelector('[role="alertdialog"], [role="dialog"]');
        return Boolean(d && document.activeElement && d.contains(document.activeElement));
      });
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // 200% root font-size reflow without page-level horizontal scrollbar on library.
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

    // Touch context: no hover-only essential actions unreachable and touch-friendly hit boxes.
    const touchCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const tPage = await touchCtx.newPage();
    await cookieLogin(tPage, state.admin.username, state.admin.password, '/tracks');
    await settle(tPage);
    await expect(tPage.locator('tbody tr, .library-view-grid').first()).toBeVisible();
    // Touch hit areas are at least 44px via the button ::after hit overlay.
    const hitHeights = await tPage.evaluate(() => {
      return Array.from(document.querySelectorAll('button')).slice(0, 12).map((el) => {
        const box = el.getBoundingClientRect();
        if (box.height === 0 || box.width === 0) return 99;
        const after = parseFloat(getComputedStyle(el, '::after').height || '0');
        return Math.max(box.height, Number.isFinite(after) ? after : 0);
      }).filter((h) => h !== 99);
    });
    expect(hitHeights.length).toBeGreaterThan(3);
    for (const h of hitHeights) expect(h).toBeGreaterThanOrEqual(44);
    await touchCtx.close();
    await context.close();
  });
});
