import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: '_app', // public/assets bleibt frei für Figuren
    emptyOutDir: true,
    rollupOptions: {
      input: {
        display: resolve(import.meta.dirname, 'display.html'),
        play: resolve(import.meta.dirname, 'play.html'),
      },
    },
  },
});
