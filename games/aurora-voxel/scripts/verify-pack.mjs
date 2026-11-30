#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_WEB = join(ROOT, 'dist', 'web');
const MAX_WEB_BYTES = 3_500_000;

const FORBIDDEN_BUNDLE_TOKENS = [
  '__auroraDebug',
  '__auroraStats',
  'triggerTestDefeat',
  'clearCurrentStageEnemies',
  'unlockAllAndMoveToIsland',
  'collectAllFloorPickups',
  'movePlayerToPortal',
];

const FORBIDDEN_HOST_API_REGEX =
  /\b(?:window|document|localStorage|structuredClone)\b|\bMath\.random\b|\bDate\.now\b/g;

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out.sort();
}

const failures = [];

// 1. Check dist/web size <= 3,500,000 bytes
let totalWebBytes = 0;
let jsBundleFiles = [];
if (!existsSync(DIST_WEB) || !existsSync(join(DIST_WEB, 'index.html'))) {
  failures.push('dist/web/index.html missing — run `pnpm build` before `pnpm verify:pack`.');
} else {
  const distFiles = walkFiles(DIST_WEB);
  for (const f of distFiles) {
    totalWebBytes += statSync(f).size;
  }
  const assetsDir = join(DIST_WEB, 'assets');
  jsBundleFiles = walkFiles(assetsDir).filter((f) => extname(f) === '.js');
  if (jsBundleFiles.length === 0) {
    failures.push('No JS bundle found under dist/web/assets/*.js.');
  }
  if (totalWebBytes > MAX_WEB_BYTES) {
    failures.push(
      `dist/web size ${totalWebBytes.toLocaleString()} B exceeds budget ${MAX_WEB_BYTES.toLocaleString()} B.`,
    );
  }
}

// 2. Check dist/web/assets/*.js for debug/cheat backdoors
for (const jsFile of jsBundleFiles) {
  const code = readFileSync(jsFile, 'utf8');
  for (const token of FORBIDDEN_BUNDLE_TOKENS) {
    if (code.includes(token)) {
      failures.push(`Forbidden debug/cheat symbol "${token}" found in ${relative(ROOT, jsFile)}.`);
    }
  }
}

// 3. Static purity scan of packages/core/src and packages/session/src
const pureDirs = [
  join(ROOT, 'packages', 'core', 'src'),
  join(ROOT, 'packages', 'session', 'src'),
];
let scannedPureFileCount = 0;
for (const dir of pureDirs) {
  const tsFiles = walkFiles(dir).filter((f) => extname(f) === '.ts');
  for (const file of tsFiles) {
    scannedPureFileCount += 1;
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      FORBIDDEN_HOST_API_REGEX.lastIndex = 0;
      const match = FORBIDDEN_HOST_API_REGEX.exec(line);
      if (match) {
        failures.push(
          `Host/non-deterministic token "${match[0]}" in ${relative(ROOT, file)}:${i + 1}`,
        );
      }
    }
  }
}

// 4. Icon integrity check (1:1 match between ./icons/*.png code references and apps/h5/public/icons/)
const iconsDir = join(ROOT, 'apps', 'h5', 'public', 'icons');
const referencedIcons = new Set();
const codeScanTargets = [
  ...walkFiles(join(ROOT, 'apps', 'h5', 'src')).filter((f) => /\.(ts|css)$/.test(f)),
  join(ROOT, 'apps', 'h5', 'index.html'),
  ...walkFiles(join(ROOT, 'packages')).filter((f) => !f.includes('node_modules') && /\.ts$/.test(f)),
];

const iconRefRegex = /\.\/icons\/([A-Za-z0-9_.-]+)/g;
for (const file of codeScanTargets) {
  if (!existsSync(file)) continue;
  const src = readFileSync(file, 'utf8');
  let m;
  while ((m = iconRefRegex.exec(src)) !== null) {
    const fileName = m[1];
    if (fileName.includes('${')) {
      failures.push(
        `Dynamic icon template "./icons/${fileName}" in ${relative(ROOT, file)} — list explicit .png filenames.`,
      );
      continue;
    }
    if (extname(fileName).toLowerCase() !== '.png') {
      failures.push(`Non-PNG icon reference "./icons/${fileName}" in ${relative(ROOT, file)}.`);
      continue;
    }
    referencedIcons.add(fileName);
  }
}

let diskIconPngs = [];
let totalIconBytes = 0;
if (!existsSync(iconsDir)) {
  failures.push('Directory apps/h5/public/icons/ does not exist.');
} else {
  const allIconEntries = readdirSync(iconsDir);
  for (const name of allIconEntries) {
    if (name.startsWith('.')) continue;
    const full = join(iconsDir, name);
    const st = statSync(full);
    if (!st.isFile()) {
      failures.push(`Unexpected subdirectory in apps/h5/public/icons/: ${name}`);
      continue;
    }
    const ext = extname(name).toLowerCase();
    if (ext !== '.png') {
      failures.push(`Forbidden non-PNG file in apps/h5/public/icons/: ${name}`);
      continue;
    }
    if (st.size === 0) {
      failures.push(`Empty 0-byte icon file: apps/h5/public/icons/${name}`);
    }
    totalIconBytes += st.size;
    diskIconPngs.push(name);
  }
}

const diskIconSet = new Set(diskIconPngs);
for (const ref of referencedIcons) {
  if (!diskIconSet.has(ref)) {
    failures.push(`Missing icon file referenced in code: apps/h5/public/icons/${ref}`);
  }
}
for (const diskName of diskIconPngs) {
  if (!referencedIcons.has(diskName)) {
    failures.push(`Unreferenced orphan icon in apps/h5/public/icons/: ${diskName}`);
  }
}

console.log('=== Aurora Voxel · Pack & Architecture Gate Report ===');
console.log(
  `[1/4] Web Bundle Size : ${totalWebBytes.toLocaleString()} / ${MAX_WEB_BYTES.toLocaleString()} bytes (${((totalWebBytes / MAX_WEB_BYTES) * 100).toFixed(1)}% of 3.5 MB budget, ${jsBundleFiles.length} JS chunk(s))`,
);
console.log(
  `[2/4] Prod Backdoors  : Scanned ${jsBundleFiles.length} JS chunk(s) for ${FORBIDDEN_BUNDLE_TOKENS.length} debug/cheat symbols`,
);
console.log(
  `[3/4] ES2017 Purity   : Scanned ${scannedPureFileCount} TS source file(s) in packages/core & packages/session`,
);
console.log(
  `[4/4] Icon Integrity  : ${referencedIcons.size} referenced PNG(s) vs ${diskIconPngs.length} disk PNG(s) (${totalIconBytes.toLocaleString()} bytes, 0 SVG/orphans)`,
);

if (failures.length > 0) {
  console.error(`\n[FAIL] ${failures.length} gate violation(s):`);
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

console.log('\n[PASS] All Batch 0 pack & architecture gates passed cleanly.');
