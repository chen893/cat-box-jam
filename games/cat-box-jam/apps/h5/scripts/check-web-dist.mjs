import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const webDir = path.join(repoRoot, 'dist/web');

if (!fs.existsSync(webDir)) {
  throw new Error(`Missing build directory: ${webDir}`);
}

const FORBIDDEN_MARKERS = [
  '__CAT_BOX_APP__',
  'ad-dialog',
  'gifts-dialog',
  'telemetry-details',
  'telemetry-json-preview',
  'claimDirectShareGift',
  'MJ-CAT',
];

function scanDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
      continue;
    }
    if (!/\.(html|js|css)$/i.test(entry.name)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const marker of FORBIDDEN_MARKERS) {
      if (text.includes(marker)) {
        throw new Error(
          `Web production purity gate failed: "${marker}" leaked into ${path.relative(repoRoot, full)}`
        );
      }
    }
  }
}

scanDir(webDir);
console.log('Web 生产包静态纯净校验 PASS: 无测试桥 / 无模拟广告 / 无假分享礼盒 / 无诊断面板');
