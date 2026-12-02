import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const xhsDir = path.join(repoRoot, 'dist/xhs');
const zipPath = path.join(repoRoot, 'dist/cat-box-jam-xhs.zip');

if (!fs.existsSync(xhsDir)) {
  throw new Error(`Missing build directory: ${xhsDir}`);
}

const htmlPath = path.join(xhsDir, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

if (/type=["']module["']/i.test(html)) {
  throw new Error('XHS build verification failed: index.html still contains type="module"');
}
if (/assets\//i.test(html)) {
  throw new Error('XHS build verification failed: index.html references assets/ directory');
}

const jsPath = path.join(xhsDir, 'app.js');
if (!fs.existsSync(jsPath)) {
  throw new Error('XHS build verification failed: root app.js missing');
}
const jsCode = fs.readFileSync(jsPath, 'utf8');
for (const forbidden of [
  '__CAT_BOX_APP__',
  'ad-dialog',
  'gifts-dialog',
  'telemetry-details',
  'telemetry-json-preview',
  'claimDirectShareGift',
]) {
  if (html.includes(forbidden) || jsCode.includes(forbidden)) {
    throw new Error(
      `XHS build verification failed: forbidden marker "${forbidden}" leaked into XHS bundle`
    );
  }
}

if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

const files = fs.readdirSync(xhsDir).filter((f) => !f.startsWith('.'));
let totalUncompressed = 0;
let maxSingleFile = 0;
let maxSingleName = '';

for (const file of files) {
  const full = path.join(xhsDir, file);
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    throw new Error(`XHS build verification failed: unexpected subdirectory "${file}" in root`);
  }
  totalUncompressed += stat.size;
  if (stat.size > maxSingleFile) {
    maxSingleFile = stat.size;
    maxSingleName = file;
  }
}

execFileSync('zip', ['-q', '-r', zipPath, ...files], { cwd: xhsDir });

const zipStat = fs.statSync(zipPath);
const BUDGET_BYTES = 2 * 1024 * 1024;
if (zipStat.size > BUDGET_BYTES) {
  throw new Error(`XHS ZIP exceeds 2MB project budget: ${zipStat.size} bytes`);
}

console.log('==========================================================');
console.log(' 小红书小工具离线 ZIP 打包与验收报告');
console.log('==========================================================');
console.log(`ZIP 产物路径  : ${zipPath}`);
console.log(`ZIP 压缩体积  : ${zipStat.size} bytes (${(zipStat.size / 1024).toFixed(1)} KB)`);
console.log(`解压总体积    : ${totalUncompressed} bytes (${(totalUncompressed / 1024).toFixed(1)} KB)`);
console.log(`最大单文件    : ${maxSingleName} (${(maxSingleFile / 1024).toFixed(1)} KB)`);
console.log(`根目录文件列表: ${files.join(', ')}`);
console.log('静态规范校验  : 无 type="module" / 无 assets/ 目录 / 无测试桥泄露 / < 2MB PASS');
