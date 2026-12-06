import { expect, test } from '@playwright/test';

test('streams radial chunks, renders non-uniform world within draw-call budget, and reports 0 WebGL errors', async ({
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

  // Allow meshes to upload and render
  await page.waitForTimeout(300);

  const telemetry = await page.evaluate(() => window.__VOXEL_TELEMETRY__);
  expect(telemetry).toBeDefined();
  expect(telemetry?.webglVersion).toBe(2);
  expect(telemetry?.loadedChunks).toBeGreaterThanOrEqual(49);
  expect(telemetry?.drawCalls).toBeGreaterThan(0);
  expect(telemetry?.drawCalls).toBeLessThanOrEqual(180);
  expect(telemetry?.triangles).toBeGreaterThan(0);

  // Capture central region directly from the compositor screenshot so we don't need preserveDrawingBuffer
  const box = await page.locator('#voxel-canvas').boundingBox();
  expect(box).not.toBeNull();
  const centerClip = {
    x: Math.max(0, Math.floor((box!.width - 200) / 2)),
    y: Math.max(0, Math.floor((box!.height - 200) / 2)),
    width: 200,
    height: 200
  };
  const centerPng = await page.screenshot({ type: 'png', clip: centerClip });
  // A 200x200 solid flat-color PNG compresses to < 600 bytes; textured 3D terrain is significantly larger
  expect(centerPng.byteLength).toBeGreaterThan(2500);
  expect(errors).toEqual([]);
});
