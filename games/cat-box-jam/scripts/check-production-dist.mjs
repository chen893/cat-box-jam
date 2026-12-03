import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distRoot = fileURLToPath(new URL('../dist/', import.meta.url));
const forbiddenMarkers = [
  '__CAT_BOX_APP__',
  'ad-dialog',
  'gifts-dialog',
  'telemetry-details',
  'telemetry-json-preview',
  'claimDirectShareGift',
  'MJ-CAT',
  'RewardedAdGate',
  'adGate',
  'beginSimulatedAd',
  'abortSimulatedAd',
  'commitSimulatedAdClaim',
];

function scan(dir, root, target) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(file, root, target);
      continue;
    }
    if (target === 'xhs' && /^wx_miniprogram_code(?:-|\.)/i.test(entry.name)) {
      throw new Error('小红书产物包含微信太阳码');
    }
    if (!/\.(html|js|css)$/i.test(entry.name)) continue;
    const text = readFileSync(file, 'utf8');
    const marker = forbiddenMarkers.find((value) => text.includes(value));
    if (marker) {
      throw new Error(`${target} 生产包包含禁用标记 "${marker}"（${path.relative(root, file)}）`);
    }
  }
}

const target = process.argv[2];
const entries = {
  web: ['index.html'],
  xhs: ['index.html', 'app.js'],
  'wechat-game': ['game.js', 'game.json', 'project.config.json'],
};
if (!Object.hasOwn(entries, target)) {
  throw new Error('用法：node scripts/check-production-dist.mjs <web|xhs|wechat-game>');
}

const root = path.join(distRoot, target);
for (const entry of entries[target]) {
  if (!existsSync(path.join(root, entry))) {
    throw new Error(`${target} 缺少构建文件 ${entry}`);
  }
}
scan(root, root, target);
console.log(`${target} 生产包通过测试桥、模拟广告及调试入口检查`);
