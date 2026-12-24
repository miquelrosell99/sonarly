import { expect, test, type Page } from '@playwright/test';

const FIXTURE = '/__design-bridge-fixture';

async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
}

async function rgbOnPage(page: Page, color: string): Promise<[number, number, number]> {
  return page.evaluate((c) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  }, color);
}
async function luminanceOf(page: Page, color: string): Promise<number> {
  const [r, g, b] = await rgbOnPage(page, color);
  const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
async function contrastOf(page: Page, fg: string, bg: string): Promise<number> {
  const [l1, l2] = [await luminanceOf(page, fg), await luminanceOf(page, bg)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

test('bridge: computed token resolution, contrast, and states across light/dark/oled and accents', async ({ page }) => {
  await page.goto(FIXTURE);
  await expect(page.getByRole('heading', { name: 'Design bridge fixture' })).toBeVisible();

  const themes = ['dark', 'light', 'oled'] as const;
  const accents = ['copper', 'monochrome', 'green', 'purple', 'blue'];

  for (const theme of themes) {
    for (const accent of accents) {
      await page.evaluate(([t, a]) => {
        document.documentElement.setAttribute('data-theme', t);
        document.documentElement.setAttribute('data-accent', a);
      }, [theme, accent]);
      await page.waitForTimeout(200);

      const primaryToken = await token(page, '--md-sys-color-primary');
      const onPrimaryToken = await token(page, '--md-sys-color-on-primary');
      const btn = page.locator('[data-fix="btn-primary"] button');
      const bg = await btn.evaluate((el) => getComputedStyle(el).backgroundColor);
      const fg = await btn.evaluate((el) => getComputedStyle(el).color);
      expect(await rgbOnPage(page, bg), `${theme}/${accent}: button bg = primary token`).toEqual(await rgbOnPage(page, primaryToken));
      expect(await rgbOnPage(page, fg), `${theme}/${accent}: button fg = on-primary token`).toEqual(await rgbOnPage(page, onPrimaryToken));
      const ratio = await contrastOf(page, fg, bg);
      expect(ratio ?? 0, `${theme}/${accent}: on-primary contrast >= 4.5`).toBeGreaterThanOrEqual(4.5);

      const bodyFg = await token(page, '--md-sys-color-on-surface');
      const bodyBg = await token(page, '--md-sys-color-background');
      expect(await contrastOf(page, bodyFg, bodyBg), `${theme}/${accent}: body text contrast`).toBeGreaterThanOrEqual(4.5);
    }

    // Neutral surfaces independent of accent (spec.md §3)
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      document.documentElement.setAttribute('data-accent', 'copper');
    }, theme);
    const neutralWithCopper = await token(page, '--md-sys-color-background');
    await page.evaluate(() => document.documentElement.setAttribute('data-accent', 'green'));
    expect(await token(page, '--md-sys-color-background')).toBe(neutralWithCopper);
    expect(await token(page, '--md-sys-color-primary')).not.toBe(neutralWithCopper);
  }

  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-accent', 'copper');
  });

  // State-layer hover on outline button via ::before overlay
  const outlineBtn = page.locator('[data-fix="btn-outline"] button');
  await outlineBtn.hover();
  await page.waitForTimeout(200);
  const hoverLayer = await outlineBtn.evaluate((el) => {
    const s = getComputedStyle(el, '::before');
    return { bg: s.backgroundColor, opacity: s.opacity };
  });
  const hoverOverlayToken = await token(page, '--md-sys-color-hover-overlay');
  expect(hoverLayer.opacity).toBe('1');
  expect(await rgbOnPage(page, hoverLayer.bg)).toEqual(await rgbOnPage(page, hoverOverlayToken));

  // Focus indicator via keyboard
  const selectedChip = page.getByRole('button', { name: 'Selected chip' });
  const chipFg = await selectedChip.evaluate((el) => getComputedStyle(el).color);
  const chipBg = await selectedChip.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await contrastOf(page, chipFg, chipBg), 'selected chip contrast >= 4.5').toBeGreaterThanOrEqual(4.5);

  await page.locator('[data-fix="btn-ghost"] button').focus();
  await page.keyboard.press('Tab');
  const focusedRing = await page.evaluate(() => {
    const el = document.activeElement!;
    const s = getComputedStyle(el);
    return { outlineWidth: s.outlineWidth, outlineColor: s.outlineColor };
  });
  expect(Number.parseFloat(focusedRing.outlineWidth)).toBeGreaterThanOrEqual(2);

  // Disabled and pending registers
  const disabledOpacity = await page.locator('[data-fix="btn-disabled"] button').evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(disabledOpacity).toBeLessThan(0.75);
  await expect(page.locator('[data-fix="btn-loading"] button')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('[data-fix="btn-loading"] button')).toHaveAttribute('data-pending', 'true');

  // Touch floor overlay present on buttons (48px ::after)
  const hitArea = await page.locator('[data-fix="btn-outline"] button').evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    return { height: Number.parseFloat(s.height), width: Number.parseFloat(s.width) };
  });
  expect(hitArea.height).toBeGreaterThanOrEqual(48);
  expect(hitArea.width).toBeGreaterThanOrEqual(48);
});

test('bridge: delayed skeleton timing and modal elevation, scrim, nested picker, focus restoration', async ({ page }) => {
  await page.goto(FIXTURE);

  // Delayed skeleton
  await page.getByRole('button', { name: 'Show skeleton' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toBeVisible({ timeout: 2000 });
  await expect(page.locator('.kit-skeleton')).toHaveAttribute('aria-hidden', 'true');
  await page.getByRole('button', { name: 'Hide skeleton' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Loading…' })).toHaveCount(0);

  // Modal dialog + scrim + elevation 3
  const opener = page.getByRole('button', { name: 'Open dialog', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Fixture dialog' });
  await expect(dialog).toBeVisible();
  const shadow = await dialog.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).not.toBe('none');
  const overlayBg = await page.locator('.kit-modal-overlay').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await rgbOnPage(page, overlayBg)).toEqual(await rgbOnPage(page, await token(page, '--md-sys-color-scrim')));

  // Popup inside modal must work (spec.md §7)
  await dialog.locator('.kit-select__trigger').click();
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  await page.getByRole('option', { name: 'AAC 256 kbps' }).click();
  await expect(dialog).toBeVisible();
  const selectTrigger = dialog.locator('.kit-select__trigger');
  await expect(selectTrigger).toContainText('AAC 256 kbps');
  await expect(selectTrigger).toBeFocused();

  // Escape closes dialog and restores focus to trigger
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  // ConfirmationModal alertdialog with solid danger confirm and outline cancel
  await page.getByRole('button', { name: 'Open confirmation' }).click();
  const alertDialog = page.getByRole('alertdialog', { name: 'Delete sample item' });
  await expect(alertDialog).toBeVisible();
  await expect(alertDialog.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(alertDialog.getByRole('button', { name: 'Delete item' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(alertDialog).toHaveCount(0);
});
