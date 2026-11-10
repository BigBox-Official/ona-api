import { defineConfig } from 'vite';

/**
 * The guest page's script and styles. The server inlines the CSS and links the
 * hashed script from /assets/invite/, reading the manifest at start-up.
 */
export default defineConfig({
  root: import.meta.dirname,
  base: '/assets/invite/',
  publicDir: false,
  build: {
    // From public/invite: the repo's build/invite, where the server reads it.
    outDir: '../../build/invite',
    emptyOutDir: true,
    manifest: true,
    assetsDir: '',
    modulePreload: false,
    rollupOptions: { input: 'src/main.ts' },
  },
});
