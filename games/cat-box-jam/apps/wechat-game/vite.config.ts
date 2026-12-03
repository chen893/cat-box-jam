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

      // 微信代码包会过滤 WebP。猫咪图和背景使用微信端的 PNG/JPEG 版本。
      const mediaSrcDir = path.join(repoRoot, 'assets/media');
      const mediaDestDir = path.join(outDir, 'media');
      fs.mkdirSync(mediaDestDir, { recursive: true });
      for (const file of fs.readdirSync(mediaSrcDir, { withFileTypes: true })) {
        if (file.isFile() && !file.name.startsWith('.') && !file.name.endsWith('.webp')) {
          fs.copyFileSync(path.join(mediaSrcDir, file.name), path.join(mediaDestDir, file.name));
        }
      }
      const wechatMediaDir = path.join(__dirname, 'media');
      for (const file of fs.readdirSync(wechatMediaDir, { withFileTypes: true })) {
        if (file.isFile() && /\.(png|jpe?g)$/.test(file.name)) {
          fs.copyFileSync(path.join(wechatMediaDir, file.name), path.join(mediaDestDir, file.name));
        }
      }

      const maxMainPackageBytes = 3_800_000;
      const mainPackageBytes = ['game.js', 'game.json', 'project.config.json'].reduce(
        (bytes, file) =>
          fs.existsSync(path.join(outDir, file))
            ? bytes + fs.statSync(path.join(outDir, file)).size
            : bytes,
        0,
      ) + fs.readdirSync(mediaDestDir).reduce(
        (bytes, file) => bytes + fs.statSync(path.join(mediaDestDir, file)).size,
        0,
      );
      if (mainPackageBytes > maxMainPackageBytes) {
        throw new Error(
          `微信小游戏主包超过 ${maxMainPackageBytes} 字节上限（${mainPackageBytes} 字节）`
        );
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
