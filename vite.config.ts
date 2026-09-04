import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Two entries, one build, one deploy.
 *
 * `/`         the intro and the portfolio — React
 * `/projects/` the Grand Finale — vanilla ES modules and WebGL, untouched
 *
 * The gallery is not rewritten as React and should not be. It is four and a
 * half thousand lines of deliberately zero-dependency code with its own
 * shader pipeline; Vite bundles it as a second HTML entry exactly as it is,
 * relative imports and all. The only thing the move cost was rewriting
 * `public/assets/...` to `/assets/...`, because `public/` is a folder on
 * disk here and a URL root at runtime.
 */
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        projects: resolve(__dirname, 'projects/index.html'),
      },
    },
  },
  server: {
    port: 5174,
    strictPort: false,
  },
});
