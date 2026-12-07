import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Misión Cero Caídas & 5S — ARL SURA',
        short_name: 'Cero Caídas 5S',
        description: 'Simulador 3D interactivo de prevención de caídas y orden 5S',
        theme_color: '#0033a0',
        background_color: '#0f172a',
        display: 'standalone',
        icons: []
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,glb,svg,png}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024
      }
    })
  ],
  server: {
    port: 5173,
    strictPort: true
  },
  preview: {
    port: 5173,
    strictPort: true
  },
  build: {
    target: 'es2022'
  }
});
