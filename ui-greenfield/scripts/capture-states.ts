import { parseArgs } from 'node:util';
import { chromium, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join(process.cwd(), 'artifacts', 'captures');
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const { values } = parseArgs({
  options: {
    baseUrl: { type: 'string', default: process.env.CAPTURE_BASE_URL ?? 'http://127.0.0.1:43131' },
  },
});
const base = values.baseUrl;
const errors: string[] = [];

async function shot(name: string, width: number, height: number, fn: (page: Page) => Promise<void>, opts: { touch?: boolean; reducedMotion?: boolean; viewportOnly?: boolean } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: Boolean(opts.touch),
    isMobile: Boolean(opts.touch),
    reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await fn(page);
  await page.screenshot({ path: join(outDir, `${name}--${width}x${height}.png`), fullPage: !opts.viewportOnly });
  await context.close();
}

await shot('modal-create-playlist', 1440, 900, async (page) => {
  await page.goto(`${base}/playlists`);
  await page.locator('.playlist-mosaic img').first().waitFor();
  await page.locator('main').getByRole('button', { name: 'Create playlist' }).click();
  await page.getByRole('dialog', { name: 'Create playlist' }).getByRole('button', { name: 'Create playlist' }).click();
  await page.getByRole('alert').waitFor();
  await page.waitForTimeout(250);
}, { viewportOnly: true });

await shot('modal-create-playlist', 390, 844, async (page) => {
  await page.goto(`${base}/playlists`);
  await page.locator('.playlist-mosaic img').first().waitFor();
  await page.locator('main').getByRole('button', { name: 'Create playlist' }).click();
  await page.getByRole('dialog', { name: 'Create playlist' }).waitFor();
  await page.waitForTimeout(300);
}, { viewportOnly: true, touch: true });

await shot('command-palette-open', 1440, 900, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Featured albums' }).waitFor();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog', { name: 'Search and commands' }).waitFor();
  await page.keyboard.type('velvet');
  await page.waitForTimeout(250);
}, { viewportOnly: true });

await shot('command-palette-open', 390, 844, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Featured albums' }).waitFor();
  await page.locator('main').evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })));
  await page.getByRole('dialog', { name: 'Search and commands' }).waitFor();
  await page.waitForTimeout(250);
}, { viewportOnly: true });

await shot('queue-dialog', 1440, 900, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Featured albums' }).waitFor();
  await page.getByRole('button', { name: 'Play Velvet Circuit', exact: true }).first().click();
  await page.getByRole('button', { name: 'Play queue' }).click();
  await page.getByRole('dialog', { name: 'Play queue' }).waitFor();
  await page.waitForTimeout(200);
}, { viewportOnly: true });

await shot('search-empty', 1440, 900, async (page) => {
  await page.goto(`${base}/search?q=zzzznothinghere`);
  await page.getByRole('heading', { name: /No results for/ }).waitFor();
}, { viewportOnly: true });

await shot('skeleton-home', 1440, 900, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('status').filter({ hasText: 'Loading…' }).waitFor({ timeout: 2000 });
}, { viewportOnly: true });

await shot('playing-home', 1440, 900, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Featured albums' }).waitFor();
  await page.getByRole('button', { name: 'Play Velvet Circuit', exact: true }).first().click();
  await page.waitForTimeout(400);
}, { viewportOnly: true });

await shot('focus-ring-home', 1440, 900, async (page) => {
  await page.goto(`${base}/`);
  await page.getByRole('heading', { name: 'Featured albums' }).waitFor();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
}, { viewportOnly: true });

await browser.close();
if (errors.length > 0) {
  console.error('Page errors during capture:', errors);
  process.exit(1);
}
console.log('overlay/state captures complete with zero page errors');
