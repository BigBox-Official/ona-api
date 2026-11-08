import { defineConfig } from 'vite';

/**
 * The guest page's script and styles. The server inlines the CSS and links the
 * hashed script from /api/assets/invite/, reading the manifest at start-up.
 */
export default defineConfig({
  root: import.meta.dirname,
  base: '/api/assets/invite/',
  publicDir: false,
  build: {
    outDir: '../build/invite',
    emptyOutDir: true,
    manifest: true,
    assetsDir: '',
    modulePreload: false,
    rollupOptions: { input: 'src/main.ts' },
  },
});
