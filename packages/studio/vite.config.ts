import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const studioRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: studioRoot,
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: 'react',
    },
  },
  build: {
    outDir: resolve(studioRoot, 'dist/web'),
    emptyOutDir: true,
  },
  server: {
    port: 4401,
    proxy: {
      '/api': 'http://127.0.0.1:4400',
      '/preview': 'http://127.0.0.1:4400',
    },
  },
});
