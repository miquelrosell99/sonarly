import { expect, test } from '@playwright/test';

test.describe('compact, medium, text scaling, and reduced motion', () => {
  test('390px reflow holds across all main routes and bottom nav is the single nav', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/', '/albums', '/albums/velvet-circuit', '/tracks', '/artists', '/playlists', '/settings/appearance']) {
      await page.goto(route);
      await expect(page.locator('h1.page-title, h1.detail-hero__title').first()).toBeVisible();
      await expect(page.locator('.shell__sidebar')).toHaveCount(0);
      await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${route} horizontal overflow at 390px`).toBeLessThanOrEqual(1);

      const outside = await page.evaluate(() => {
        const bad: string[] = [];
        for (const btn of Array.from(document.querySelectorAll('button'))) {
          const r = btn.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > window.innerWidth + 1 || r.left < -1) bad.push(`${btn.getAttribute('aria-label') || btn.textContent} (${Math.round(r.left)}..${Math.round(r.right)})`);
        }
        return bad;
      });
      expect(outside, `${route} buttons extending past 390px viewport`).toEqual([]);
    }
  });

  test('compact dialogs morph to bottom sheets with 28px top-only radius', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/playlists');
    await page.locator('main').getByRole('button', { name: 'Create playlist' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create playlist' });
    await expect(dialog).toBeVisible();
    const radius = await dialog.evaluate((el) => {
      const s = getComputedStyle(el);
      return { tl: s.borderTopLeftRadius, bl: s.borderBottomLeftRadius, tr: s.borderTopRightRadius };
    });
    expect(radius.tl).toBe('28px');
    expect(radius.tr).toBe('28px');
    expect(radius.bl).toBe('0px');
  });

  test('768px medium shows rail and no bottom navigation bar', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Featured albums' })).toBeVisible();
    const sidebarWidth = await page.locator('.shell__sidebar').evaluate((el) => el.getBoundingClientRect().width);
    expect(Math.round(sidebarWidth)).toBe(56);
    await expect(page.locator('.kit-bottom-nav')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test('200% text resize at 390px preserves reflow on key pages', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/', '/albums', '/settings/appearance']) {
      await page.goto(route);
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await page.waitForTimeout(150);
      const diff = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(diff, `${route} overflow at 200% text`).toBeLessThanOrEqual(1);
    }
  });

  test('reduced motion removes spatial modal motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/playlists');
    await page.locator('main').getByRole('button', { name: 'Create playlist' }).click();
    await expect(page.getByRole('dialog', { name: 'Create playlist' })).toBeVisible();
    const anim = await page.locator('.kit-modal').evaluate((el) => {
      const s = getComputedStyle(el);
      return s.animationDuration;
    });
    const ms = anim.endsWith('ms') ? Number.parseFloat(anim) : Number.parseFloat(anim) * 1000;
    expect(ms).toBeLessThanOrEqual(0.1);
  });
});

test.describe('coarse pointer touch floor and hover-reveal fallback', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('card play actions are visible without hover and touch targets meet 48px floor', async ({ page }) => {
    await page.goto('/albums');
    await expect(page.locator('.album-card').first()).toBeVisible();
    const playBtn = page.getByRole('button', { name: 'Play Velvet Circuit', exact: true }).first();
    const opacity = await playBtn.evaluate((el) => getComputedStyle(el).opacity);
    expect(Number(opacity)).toBe(1);

    // Transport buttons on player bar and card play button are real >=48px boxes on touch
    const heights = await page.evaluate(() => {
      const labels = ['Play', 'Pause', 'Play queue', 'Play Velvet Circuit'];
      return labels.map((label) => {
        const btn = document.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;
        return btn ? { label, height: btn.getBoundingClientRect().height, width: btn.getBoundingClientRect().width } : null;
      }).filter(Boolean);
    });
    expect(heights.length).toBeGreaterThan(1);
    for (const h of heights) {
      expect(h!.height, `${h!.label} touch height >= 48px`).toBeGreaterThanOrEqual(47.5);
      expect(h!.width, `${h!.label} touch width >= 48px`).toBeGreaterThanOrEqual(47.5);
    }
  });
});

test.describe('worst-case data and RTL resilience', () => {
  test('hostile strings render as data not markup and never cause page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/albums?demo=worst-case');
    await expect(page.getByRole('heading', { name: 'Albums', level: 1 })).toBeVisible();
    await expect(page.locator('body')).toContainText('<img src=x onerror=alert(1)>');
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/albums?demo=worst-case');
    await expect(page.locator('.album-card').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

    await page.locator('html').evaluate((el) => { el.setAttribute('dir', 'rtl'); });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
});
