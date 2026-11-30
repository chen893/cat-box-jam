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
        if (!fs.existsSync(src)) continue;

        // project.config.json 的 appid 支持由 WX_APPID 注入，避免产物残留 touristappid 无法提审
        if (file === 'project.config.json' && process.env.WX_APPID) {
          const raw = fs.readFileSync(src, 'utf8');
          const patched = raw.replace(
            /"appid"\s*:\s*"[^"]*"/,
            `"appid": "${process.env.WX_APPID.trim()}"`
          );
          fs.writeFileSync(dest, patched);
          continue;
        }

        fs.copyFileSync(src, dest);
      }

      // 复制离线预压缩媒体资源（透明底猫咪立绘 + 治愈 BGM + 软萌短喵）至微信包 media/ 目录
      const mediaSrcDir = path.join(repoRoot, 'assets/media');
      const mediaDestDir = path.join(outDir, 'media');
      if (fs.existsSync(mediaSrcDir)) {
        fs.mkdirSync(mediaDestDir, { recursive: true });
        for (const file of fs.readdirSync(mediaSrcDir)) {
          if (file.startsWith('.')) continue;
          const srcFile = path.join(mediaSrcDir, file);
          if (fs.statSync(srcFile).isFile()) {
            fs.copyFileSync(srcFile, path.join(mediaDestDir, file));
          }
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
