import { expect, test } from '@playwright/test';

test('boots hardware WebGL 2.0 context without console errors', async ({ page }) => {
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
  await page.waitForFunction(() => Boolean(window.__VOXEL_TELEMETRY__?.ready));

  const telemetry = await page.evaluate(() => window.__VOXEL_TELEMETRY__);
  expect(telemetry).toBeDefined();
  expect(telemetry?.webglVersion).toBe(2);
  expect(errors).toEqual([]);
});
