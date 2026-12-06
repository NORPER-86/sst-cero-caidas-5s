import { defineConfig } from '@playwright/test';

const gpuAngleArg = process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=gl';

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
    launchOptions: {
      args: [
        gpuAngleArg,
        '--ignore-gpu-blocklist',
        '--enable-gpu-rasterization',
        '--enable-webgl2-compute-context'
      ]
    }
  },
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 30_000
    },
    {
      command: 'npm run server',
      url: 'http://localhost:5174/api/health',
      reuseExistingServer: true,
      timeout: 15_000
    }
  ]
});
