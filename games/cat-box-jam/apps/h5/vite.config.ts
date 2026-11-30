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

function stripProdDiagnosticsHtmlPlugin(): Plugin {
  return {
    name: 'strip-prod-diagnostics-html',
    enforce: 'post',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /\s*<details\s+id="telemetry-details"[\s\S]*?<\/details>/,
        ''
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const isXhs = mode === 'xhs';
  const outDir = path.resolve(repoRoot, isXhs ? 'dist/xhs' : 'dist/web');

  return {
    root: __dirname,
    base: './',
    define: {
      __APP_TARGET__: JSON.stringify(isXhs ? 'xhs' : 'web'),
      __ENABLE_DIAGNOSTICS_UI__: JSON.stringify(mode === 'development'),
    },
    plugins: isXhs
      ? [stripProdDiagnosticsHtmlPlugin(), xhsClassicHtmlPlugin()]
      : [stripProdDiagnosticsHtmlPlugin()],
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
