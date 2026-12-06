import { expect, test } from '@playwright/test';

test('renders stylized AAA day/night transitions, soft shadows, and captures v0.2.0 screenshot', async ({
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

  await page.waitForTimeout(500);

  const telemetry = await page.evaluate(() => window.__VOXEL_TELEMETRY__);
  expect(telemetry).toBeDefined();
  expect(telemetry?.webglVersion).toBe(2);
  expect(telemetry?.drawCalls).toBeLessThanOrEqual(180);
  expect(telemetry?.fps).toBeGreaterThanOrEqual(50);

  // 1. Vibrant afternoon with soft shadows
  await page.evaluate(() => window.__VOXEL_API__?.setTimeOfDay(0.43));
  await page.waitForTimeout(200);
  const afternoonShot = await page.screenshot({
    path: 'artifacts/v0.2.0-verified.png',
    type: 'png'
  });
  expect(afternoonShot.byteLength).toBeGreaterThan(10_000);

  // 2. Golden dusk transition
  await page.evaluate(() => window.__VOXEL_API__?.setTimeOfDay(0.73));
  await page.waitForTimeout(200);
  const duskShot = await page.screenshot({ type: 'png' });
  expect(Buffer.compare(afternoonShot, duskShot)).not.toBe(0);

  // 3. Moonlit night with stars
  await page.evaluate(() => window.__VOXEL_API__?.setTimeOfDay(0.0));
  await page.waitForTimeout(200);
  const nightShot = await page.screenshot({ type: 'png' });
  expect(Buffer.compare(duskShot, nightShot)).not.toBe(0);

  expect(errors).toEqual([]);
});
