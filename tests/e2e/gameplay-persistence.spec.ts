import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('persists broken block across page.reload() via IndexedDB and sustains >= 50 FPS', async ({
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

  // Let FPS stabilize for ~1 second
  await page.waitForTimeout(1000);

  const initialTelemetry = await page.evaluate(() => window.__VOXEL_TELEMETRY__);
  expect(initialTelemetry).toBeDefined();
  expect(initialTelemetry?.webglVersion).toBe(2);
  expect(initialTelemetry?.fps).toBeGreaterThanOrEqual(50);
  expect(initialTelemetry?.drawCalls).toBeLessThanOrEqual(180);

  // Find a solid block just in front of spawn (2, y, 2) and break it via test API
  const brokenCoords = await page.evaluate(async () => {
    const api = window.__VOXEL_API__;
    if (!api) {
      return null;
    }
    for (let y = 60; y >= 2; y--) {
      const id = api.getBlockAt(2, y, 2);
      if (id !== 0 && id !== 1) {
        const ok = await api.breakBlockAt(2, y, 2);
        return ok ? { x: 2, y, z: 2 } : null;
      }
    }
    return null;
  });

  expect(brokenCoords).not.toBeNull();

  // Verify immediately broken
  const afterBreakId = await page.evaluate(
    (c) => window.__VOXEL_API__?.getBlockAt(c!.x, c!.y, c!.z),
    brokenCoords
  );
  expect(afterBreakId).toBe(0);

  // Toggle F3 debug overlay and capture verification screenshot
  await page.keyboard.press('F3');
  await page.waitForTimeout(200);
  mkdirSync('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/v0.1.0-verified.png' });

  // Reload page and confirm IndexedDB restores the broken block
  await page.reload();
  await page.waitForFunction(
    () => (window.__VOXEL_TELEMETRY__?.loadedChunks ?? 0) >= 49,
    null,
    { timeout: 25_000 }
  );

  const persistedId = await page.evaluate(
    (c) => window.__VOXEL_API__?.getBlockAt(c!.x, c!.y, c!.z),
    brokenCoords
  );
  expect(persistedId).toBe(0);
  expect(errors).toEqual([]);
});
