import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  worker: { format: 'es' },
  build: { sourcemap: true },
  test: {
    include: ['tests/core/**/*.test.ts', 'tests/storage/**/*.test.ts', 'tests/import/**/*.test.ts'],
    environment: 'node',
  },
});
