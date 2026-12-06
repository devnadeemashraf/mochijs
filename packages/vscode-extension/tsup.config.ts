import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/extension.ts'],
  format: ['cjs'],
  outDir: 'dist',
  clean: true,
  splitting: false,
  external: ['vscode'],
  noExternal: [/@mochi\/.*/],
  outExtension: () => ({ js: '.cjs' }),
});
