import { chromium } from '../../scripts/screenshots/node_modules/playwright/index.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const API = 'http://127.0.0.1:4535';
const WEB = 'http://127.0.0.1:5190';
const USER = 'auditor';
const PASS = process.env.AUDIT_PASSWORD;
const ROOT = path.resolve('.audits/2026-12-23-elegance-audit');
const OUT = path.join(ROOT, 'captures');
fs.mkdirSync(OUT, { recursive: true });

const jar = new Map();
const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
async function api(p, { method = 'GET', body } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: cookieHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const sc of res.headers.getSetCookie?.() ?? []) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
const firstArray = (d) => Array.isArray(d) ? d : Object.values(d ?? {}).find(Array.isArray) ?? [];

// Embed lyrics into tracks of first 3 album folders so Lyrics surfaces are real
const libDir = path.join(ROOT, 'runtime/library');
const artistDirs = fs.readdirSync(libDir).slice(0, 3);
const lyricsLines = [
  'Morning light on the dashboard glass', 'Every mile a softer shade of time',
  'We left the city breathing in the rain', 'Signals fading into amber lines',
  'Hold the wheel, let the chorus carry us', 'Nothing owed to where we have been',
  'Static blooms like copper in the dusk', 'Every station is a place to begin',
  'Low horizon, engine warm and true', 'Road unrolling like an unwritten page',
  'All the noise we left behind us now', 'Just the hum of tires and the age',
];
for (const ad of artistDirs) {
  const albumPath = path.join(libDir, ad);
  const albumSub = fs.readdirSync(albumPath)[0];
  const albumDir = path.join(albumPath, albumSub);
  const mp3s = fs.readdirSync(albumDir).filter((f) => f.endsWith('.mp3'));
  mp3s.slice(0, 5).forEach((f, idx) => {
    const full = albumDir && path.join(albumDir, f);
    const text = lyricsLines.map((l, i) => `[00:${String((i * 5 + idx) % 60).padStart(2, '0')}] ${l}`).join('\n');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', full, '-c', 'copy', '-metadata', `lyrics=${text}`, full + '.tmp.mp3']);
    fs.renameSync(full + '.tmp.mp3', full);
  });
}
console.log('embedded synced-style lyrics into first 3 albums');

// Pre-setup screenshots (real Vite app, current main)
const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'] });
for (const [name, w, h, scheme] of [['setup--light--1440', 1440, 900, 'light'], ['setup--dark--1440', 1440, 900, 'dark'], ['setup--dark--390', 390, 844, 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(WEB + '/setup', { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 92 });
  await ctx.close();
}
console.log('captured pre-setup screens');

const setup = await api('/api/setup');
if (setup.data?.needsSetup) {
  const r = await api('/api/setup', { method: 'POST', body: { username: USER, password: PASS, name: 'Miquel', surname: 'Rosell' } });
  console.log('setup status', r.status);
} else {
  await api('/api/login', { method: 'POST', body: { username: USER, password: PASS } });
}

// Unauthenticated login screen
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto(WEB + '/login', { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'login--dark--1440.jpg'), type: 'jpeg', quality: 92 });
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page2 = await ctx2.newPage();
  await page2.goto(WEB + '/login', { waitUntil: 'networkidle' }).catch(() => {});
  await page2.waitForTimeout(1200);
  await page2.screenshot({ path: path.join(OUT, 'login--light--1440.jpg'), type: 'jpeg', quality: 92 });
  await ctx2.close();
}
await browser.close();

let albums = [];
for (let i = 0; i < 90; i++) {
  albums = firstArray((await api('/api/albums?limit=50')).data);
  if (albums.length >= 14) break;
  await new Promise((r) => setTimeout(r, 1000));
}
console.log('albums:', albums.length);
await api('/api/scans', { method: 'POST', body: { deep: true } });
await new Promise((r) => setTimeout(r, 12000));

const songs = firstArray((await api('/api/songs?limit=200')).data);
const artists = firstArray((await api('/api/artists?limit=50')).data);
console.log('songs:', songs.length, 'artists:', artists.length);

// Favorites and ratings
for (let i = 0; i < albums.length; i++) {
  if (i % 3 !== 2) await api('/api/favorites', { method: 'POST', body: { albumId: albums[i].id, starred: true } });
  if (i % 2 === 0) await api('/api/ratings', { method: 'POST', body: { albumId: albums[i].id, rating: i % 4 === 0 ? 5 : 4 } });
}
for (let i = 0; i < Math.min(artists.length, 8); i++) {
  if (i % 2 === 0) await api('/api/favorites', { method: 'POST', body: { artistId: artists[i].id, starred: true } });
}
for (let i = 0; i < songs.length; i++) {
  if (i % 2 === 0) await api('/api/favorites', { method: 'POST', body: { songId: songs[i].id, starred: true } });
  if (i % 3 !== 1) await api('/api/ratings', { method: 'POST', body: { songId: songs[i].id, rating: (3 + (i % 5)) / 1 > 5 ? 5 : [3, 4, 4.5, 5, 5][i % 5] } });
}
// Scrobbles over past 30 days so monthly activity and top lists have shape
const now = Date.now();
for (let d = 0; d < 30; d++) {
  const count = 4 + ((d * 7) % 14);
  for (let k = 0; k < count; k++) {
    const s = songs[(d * 11 + k * 3) % songs.length];
    if (!s) continue;
    const playedAt = new Date(now - d * 86400000 - k * 3600000).toISOString();
    await api(`/api/songs/${s.id}/scrobble`, { method: 'POST', body: { playedAt, completion: 95, durationListened: 180 } });
  }
}

// Playlists
const plSpecs = [
  { name: 'Late Night Drive', description: 'After-hours electronic and ambient picks for empty motorways.', songIds: songs.slice(0, 18).map((s) => s.id), visibility: 'private' },
  { name: 'Morning Focus', description: 'Instrumentals and quiet textures for deep work.', songIds: songs.slice(18, 42).map((s) => s.id), visibility: 'public' },
  { name: 'Copper & Velvet', description: 'Warm analog synths, soft percussion, low-lit rooms.', songIds: songs.slice(40, 62).map((s) => s.id), visibility: 'shared' },
];
const created = [];
for (const p of plSpecs) {
  const r = await api('/api/playlists', { method: 'POST', body: p });
  if (r.status === 201) created.push(r.data.playlist);
}
const smart = await api('/api/playlists', {
  method: 'POST',
  body: {
    name: 'Five-Star Rotation',
    description: 'Top-rated songs across the library, sorted by rating.',
    rules: { rules: { all: [{ field: 'rating', operator: 'gte', value: 4 }] } },
  },
});
console.log('playlists created:', created.length, 'smart:', smart.status);
if (created[0]) {
  await api(`/api/playlists/${created[0].id}/share-link`, { method: 'POST', body: {} });
}
// Second user so Admin > Users has rows
const u2 = await api('/api/admin/users', { method: 'POST', body: { username: 'clara', password: (process.env.AUDIT_USER_PASSWORD || PASS), name: 'Clara', surname: 'Vidal' } });
console.log('second user status:', u2.status);

fs.writeFileSync(path.join(ROOT, 'seed-summary.json'), JSON.stringify({ albums: albums.map((a) => a.id), playlists: created.map((p) => p.id), songs: songs.length }, null, 2));
console.log('seed complete');
