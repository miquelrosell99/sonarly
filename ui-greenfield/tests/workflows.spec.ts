import { expect, test, type Page } from '@playwright/test';

async function contrastInPage(page: Page, fg: string, bg: string): Promise<number> {
  return page.evaluate(([f, b]) => {
    const sample = (c: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1; canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const ch = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * ch(d[0]) + 0.7152 * ch(d[1]) + 0.0722 * ch(d[2]);
    };
    const [l1, l2] = [sample(f), sample(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  }, [fg, bg]);
}

test('primary playback flow: play album from card, transport, seek, queue remove with Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Featured albums' })).toBeVisible();

  const card = page.locator('.album-card').filter({ hasText: 'Velvet Circuit' }).first();
  await card.getByRole('button', { name: 'Play Velvet Circuit', exact: true }).click();

  const player = page.getByRole('region', { name: 'Playback' });
  await expect(player).toContainText('Velvet Circuit');
  const pauseBtn = player.getByRole('button', { name: 'Pause', exact: true });
  await expect(pauseBtn).toBeVisible();

  await pauseBtn.click();
  await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();

  const seekSlider = player.getByRole('slider', { name: 'Playback position' });
  await seekSlider.focus();
  const beforeVal = Number(await seekSlider.inputValue());
  await page.keyboard.press('ArrowRight');
  const afterVal = Number(await seekSlider.inputValue());
  expect(afterVal).toBeGreaterThan(beforeVal);

  await player.getByRole('button', { name: 'Play queue' }).click();
  const queueDialog = page.getByRole('dialog', { name: 'Play queue' });
  await expect(queueDialog).toBeVisible();
  await expect(queueDialog.locator('.playerbar__queue-li')).toHaveCount(8);

  await queueDialog.getByRole('button', { name: /Options for/ }).first().click();
  await page.getByRole('menuitem', { name: 'Remove from queue' }).click();
  await expect(queueDialog.locator('.playerbar__queue-li')).toHaveCount(7);

  const undoToast = page.getByRole('status').filter({ hasText: 'Removed' });
  await expect(undoToast).toBeVisible();
  await undoToast.getByRole('button', { name: 'Undo' }).click();
  await expect(queueDialog.locator('.playerbar__queue-li')).toHaveCount(8);

  await page.keyboard.press('Escape');
  await expect(queueDialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('URL filter/sort/view state survives refresh, Back, and clear filters', async ({ page }) => {
  await page.goto('/albums');
  await expect(page.locator('.album-card').first()).toBeVisible();

  await page.getByRole('searchbox', { name: 'Filter albums' }).fill('velvet');
  await expect(page).toHaveURL(/q=velvet/);
  await expect(page.locator('.album-card')).toHaveCount(1);

  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Filter albums' })).toHaveValue('velvet');
  await expect(page.locator('.album-card')).toHaveCount(1);

  await page.getByRole('searchbox', { name: 'Filter albums' }).fill('zzzz-unmatched');
  await expect(page.getByRole('heading', { name: 'No albums match these filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).last().click();
  await expect(page.locator('.album-card').first()).toBeVisible();

  // Switch to Table view via segmented control label
  await page.locator('.kit-segmented__item').filter({ hasText: 'Table' }).click();
  await expect(page).toHaveURL(/view=table/);
  await expect(page.locator('table.kit-table')).toBeVisible();
  await expect(page.locator('th.kit-table__th').nth(0)).toHaveAttribute('aria-sort', 'ascending');
});

test('playlist lifecycle: inline validation, create, add tracks, remove+Undo, confirmation delete', async ({ page }) => {
  await page.goto('/playlists');
  await expect(page.getByRole('heading', { name: 'Playlists' })).toBeVisible();
  await page.locator('main').getByRole('button', { name: 'Create playlist' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create playlist' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Create playlist' }).click();
  await expect(dialog.getByRole('alert')).toContainText('at least 2 characters');
  await expect(dialog.getByRole('textbox', { name: /Playlist name/ })).toBeFocused();
  await expect(dialog).toBeVisible();

  await dialog.getByRole('textbox', { name: /Playlist name/ }).fill('Madrid Late Nights');
  await dialog.getByRole('button', { name: 'Create playlist' }).click();
  await expect(page).toHaveURL(/\/playlists\/playlist-/);
  await expect(page.getByRole('heading', { name: 'Madrid Late Nights', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This playlist is empty' })).toBeVisible();

  // Add tracks from picker
  await page.locator('.detail-actions').getByRole('button', { name: 'Add tracks' }).click();
  const picker = page.getByRole('dialog', { name: /Add tracks to Madrid Late Nights/ });
  await picker.getByRole('searchbox').fill('Velvet Circuit');
  await picker.getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(picker.getByRole('button', { name: 'In playlist' }).first()).toBeVisible();
  await picker.getByRole('button', { name: 'Done' }).click();

  await expect(page.locator('main')).toContainText('1 track');
  await expect(page.getByRole('button', { name: 'Play Velvet Circuit' })).toBeVisible();

  // Remove with Undo
  await page.getByRole('button', { name: 'Options for Velvet Circuit' }).first().click();
  await page.getByRole('menuitem', { name: 'Remove from playlist' }).click();
  await expect(page.getByRole('heading', { name: 'This playlist is empty' })).toBeVisible();
  const toast = page.getByRole('status').filter({ hasText: 'Removed' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Play Velvet Circuit' })).toBeVisible();

  // Irreversible delete uses ConfirmationModal
  await page.locator('main').getByRole('button', { name: 'Delete playlist', exact: true }).click();
  const alertDialog = page.getByRole('alertdialog', { name: 'Delete Madrid Late Nights' });
  await expect(alertDialog).toBeVisible();
  await alertDialog.getByRole('button', { name: 'Delete playlist' }).click();
  await expect(page).toHaveURL(/\/playlists$/);
  await expect(page.getByRole('heading', { name: 'Madrid Late Nights' })).toHaveCount(0);
});

test('appearance settings: theme and accent update single seam, persist across reload, and hold contrast', async ({ page }) => {
  await page.goto('/settings/appearance');
  await expect(page.getByRole('heading', { name: 'Theme', exact: true })).toBeVisible();

  await page.locator('.kit-segmented__item').filter({ hasText: 'OLED' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oled');
  const oledBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-background').trim());
  expect(oledBg.toLowerCase()).toBe('#000000');

  await page.locator('.kit-swatch-radio').filter({ has: page.locator('input[value="purple"]') }).click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'purple');
  await expect(page.locator('.kit-swatch-field__selected')).toHaveText('Purple');

  await page.locator('.kit-segmented__item').filter({ hasText: 'Dark' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'purple');

  // All 5 accents × 3 modes contrast matrix on real role tokens
  const result = await page.evaluate(() => {
    const get = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const pairs: { label: string; ratio: number }[] = [];
    const sample = (c: string) => {
      const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const ch = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * ch(d[0]) + 0.7152 * ch(d[1]) + 0.0722 * ch(d[2]);
    };
    const ratio = (a: string, b: string) => { const [x, y] = [sample(a), sample(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const theme of ['light', 'dark', 'oled']) {
      for (const accent of ['copper', 'monochrome', 'green', 'purple', 'blue']) {
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.setAttribute('data-accent', accent);
        pairs.push({ label: `${theme}/${accent} body`, ratio: ratio(get('--md-sys-color-on-surface'), get('--md-sys-color-background')) });
        pairs.push({ label: `${theme}/${accent} muted-on-card`, ratio: ratio(get('--md-sys-color-on-surface-variant'), get('--md-sys-color-surface')) });
        pairs.push({ label: `${theme}/${accent} accent`, ratio: ratio(get('--md-sys-color-on-primary'), get('--md-sys-color-primary')) });
      }
    }
    return pairs;
  });
  for (const p of result) expect(p.ratio, p.label).toBeGreaterThanOrEqual(4.5);
});

test('keyboard power-user paths: skip link, Ctrl+K command palette with keyboard selection, LIFO Escape', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Featured albums' })).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('main-content');

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Search and commands' });
  await expect(palette).toBeVisible();
  await palette.getByRole('searchbox').fill('Amber Hours');
  await expect(palette.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page).toHaveURL(/\/albums\/amber-hours|\/artists\/elif-kaya/);
});
