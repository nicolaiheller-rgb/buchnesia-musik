import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Buchnesia Musik',
        short_name: 'Buchnesia',
        description: 'Tanzmusik der Buchnesia Nürnberg verwalten, schneiden und exportieren.',
        lang: 'de',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        theme_color: '#e0303a',
        background_color: '#111113',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  base: './',
  worker: { format: 'es' },
  build: { sourcemap: true },
  test: {
    include: ['tests/core/**/*.test.ts', 'tests/storage/**/*.test.ts', 'tests/import/**/*.test.ts'],
    environment: 'node',
  },
});
