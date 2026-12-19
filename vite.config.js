import { defineConfig } from 'vite';

export default defineConfig({
  // ES-module workers (used by src/worker/terrain.worker.js from milestone 7).
  worker: { format: 'es' },
  build: {
    // three.js alone is ~550 kB minified (~140 kB gzipped); that's expected.
    chunkSizeWarningLimit: 800,
  },
});
