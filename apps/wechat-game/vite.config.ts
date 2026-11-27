import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const outDir = path.resolve(repoRoot, 'dist/wechat-game');

function copyWechatManifestPlugin(): Plugin {
  return {
    name: 'copy-wechat-game-manifests',
    closeBundle() {
      for (const file of ['game.json', 'project.config.json']) {
        const src = path.join(__dirname, file);
        const dest = path.join(outDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }
    },
  };
}

export default defineConfig({
  root: __dirname,
  define: {
    __WX_REWARDED_AD_UNIT_ID__: JSON.stringify(
      process.env.VITE_WX_REWARDED_AD_UNIT_ID ?? ''
    ),
  },
  plugins: [copyWechatManifestPlugin()],
  build: {
    target: 'es2017',
    outDir,
    emptyOutDir: true,
    lib: {
      entry: path.resolve(__dirname, 'src/game.ts'),
      formats: ['cjs'],
      fileName: () => 'game.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
