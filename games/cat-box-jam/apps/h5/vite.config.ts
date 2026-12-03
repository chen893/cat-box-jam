import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

/**
 * 小红书 Builder Hub 离线包 HTML 改写插件：
 * - 将 Vite 默认 `<script type="module" crossorigin src="...">` 改写为经典 `<script defer src="./app.js">`（兼容 Android WebView 61）
 * - 移除 modulepreload 与 crossorigin 属性，确保纯离线解压冷启动无报错
 */
function xhsClassicHtmlPlugin(): Plugin {
  return {
    name: 'xhs-classic-html-transform',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(/<link[^>]*rel="modulepreload"[^>]*>\s*/g, '')
        .replace(
          /<script\s+type="module"\s+crossorigin\s+src="([^"]+)"><\/script>/g,
          '<script defer src="$1"></script>'
        )
        .replace(
          /<script\s+type="module"\s+src="([^"]+)"><\/script>/g,
          '<script defer src="$1"></script>'
        )
        .replace(/\s+crossorigin/g, '');
    },
  };
}

const WX_MP_CODE_VIRTUAL_ID = 'virtual:wx-mp-code';
const RESOLVED_WX_MP_CODE_ID = `\0${WX_MP_CODE_VIRTUAL_ID}`;

/**
 * 微信小程序太阳码按构建目标注入：
 * - Web 预览端：引入 apps/wechat-game/media/wx_miniprogram_code.jpg，使面单与拍立得展示真实可扫太阳码；
 * - 小红书离线包（mode === 'xhs'）：编译期置空，严禁将微信太阳码打包进小红书产物。
 */
function wxMpCodePlugin(isXhs: boolean): Plugin {
  const realCodePath = path
    .resolve(repoRoot, 'apps/wechat-game/media/wx_miniprogram_code.jpg')
    .replace(/\\/g, '/');
  return {
    name: 'wx-mp-code-virtual-module',
    resolveId(id) {
      if (id === WX_MP_CODE_VIRTUAL_ID) return RESOLVED_WX_MP_CODE_ID;
      return null;
    },
    load(id) {
      if (id !== RESOLVED_WX_MP_CODE_ID) return null;
      if (isXhs) return 'export default "";';
      return `import codeUrl from ${JSON.stringify(realCodePath)};\nexport default codeUrl;`;
    },
  };
}

export default defineConfig(({ mode }) => {
  const isXhs = mode === 'xhs';
  const isE2e = mode === 'e2e';
  const targetDir = isXhs ? 'xhs' : isE2e ? 'web-e2e' : 'web';
  const outDir = path.resolve(repoRoot, 'dist', targetDir);

  return {
    root: __dirname,
    base: './',
    define: {
      __APP_TARGET__: JSON.stringify(isXhs ? 'xhs' : 'web'),
      __ENABLE_E2E_BRIDGE__: JSON.stringify(isE2e),
    },
    plugins: isXhs
      ? [wxMpCodePlugin(true), xhsClassicHtmlPlugin()]
      : [wxMpCodePlugin(false)],
    build: {
      target: 'es2017',
      outDir,
      emptyOutDir: true,
      assetsDir: isXhs ? '' : 'assets',
      modulePreload: isXhs ? false : { polyfill: true },
      cssCodeSplit: !isXhs,
      rollupOptions: isXhs
        ? {
            output: {
              format: 'iife',
              name: 'CatBoxJamXhsApp',
              inlineDynamicImports: true,
              entryFileNames: 'app.js',
              assetFileNames: (assetInfo) => {
                if (assetInfo.name && assetInfo.name.endsWith('.css')) {
                  return 'app.css';
                }
                return '[name][extname]';
              },
            },
          }
        : undefined,
    },
    server: {
      port: 5173,
    },
    preview: {
      port: 4173,
    },
  };
});
