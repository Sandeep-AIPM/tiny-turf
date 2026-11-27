import { defineConfig } from 'vite';

// Production build for any static host or sub-path: every file is referenced relatively ('./').
// Phaser (the big, rarely changing part) goes in its own file so a phone can cache it across updates.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800, // (Phaser alone is about 1.4 MB minified, about 380 KB gzipped)
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
});
