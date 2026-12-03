import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(__dirname),
  build: {
    outDir: resolve(__dirname, '../../dist/wechat'),
    emptyOutDir: true,
    target: 'es2017',
    lib: {
      entry: resolve(__dirname, 'src/game.ts'),
      name: 'GooseExtractWechat',
      formats: ['iife'],
      fileName: () => 'game.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
