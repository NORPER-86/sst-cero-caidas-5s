import { expect, test } from '@playwright/test';

test('SST 3D Demo: touch mode controls, inspection, admin tournament panel and zero errors', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    errors.push(err.message);
  });

  await page.goto('/');
  await page.waitForFunction(
    () => (window.__VOXEL_TELEMETRY__?.loadedChunks ?? 0) >= 49,
    null,
    { timeout: 25_000 }
  );

  // 1. Open Admin Panel and create a live/local tournament
  await page.getByRole('button', { name: /Panel Administrador/i }).click();
  await expect(page.locator('#sst-admin-modal')).toBeVisible();
  await page.getByRole('button', { name: 'Crear Torneo' }).click();
  await expect(page.locator('.sst-code-badge')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // 2. Enter Touch Mode (joystick + action buttons)
  await page.getByRole('button', { name: /Jugar Modo Táctil/i }).click();
  await expect(page.locator('#touch-controls-root')).toBeVisible();
  await expect(page.locator('.touch-btn-use')).toBeVisible();
  await expect(page.locator('.touch-btn-inspect')).toBeVisible();

  const sstBefore = await page.evaluate(() => window.__VOXEL_API__?.getSstState());
  expect(sstBefore?.health).toBe(100);
  expect(sstBefore?.touchVisible).toBe(true);

  // 3. Trigger inspection and capture verification screenshot
  await page.locator('.touch-btn-inspect').click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'artifacts/sst-demo-touch.png' });

  expect(errors).toEqual([]);
});
