import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDistRoot = fileURLToPath(new URL('../dist/', import.meta.url));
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

export const WECHAT_FORBIDDEN_PRIVACY_APIS = [
  'saveImageToPhotosAlbum',
  'getUserInfo',
  'getUserProfile',
  'createUserInfoButton',
  'getFriendCloudStorage',
  'setUserCloudStorage',
  'setClipboardData',
  'getClipboardData',
  'chooseImage',
  'chooseMedia',
  'getLocation',
  'getFuzzyLocation',
];

const entries = {
  web: ['index.html'],
  xhs: ['index.html', 'app.js'],
  'wechat-game': ['game.js', 'game.json', 'project.config.json'],
};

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
    if (target === 'wechat-game' && /\.js$/i.test(entry.name)) {
      const privacyApi = WECHAT_FORBIDDEN_PRIVACY_APIS.find((api) => text.includes(api));
      if (privacyApi) {
        throw new Error(
          `${target} 单机生产包包含禁用微信隐私接口 "${privacyApi}"（${path.relative(root, file)}）`
        );
      }
      if (text.includes('reportEvent')) {
        throw new Error(
          `${target} 生产包包含禁用埋点接口 "reportEvent"（${path.relative(root, file)}）`
        );
      }
    }
  }
}

export function verifyProductionDist(target, distRoot = defaultDistRoot) {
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
}

const isCliEntry =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  const target = process.argv[2];
  verifyProductionDist(target);
  console.log(`${target} 生产包通过测试桥、模拟广告、单机零隐私接口及调试入口检查`);
}
