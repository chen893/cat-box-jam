import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_WEB_DIR = join(ROOT, 'dist', 'web');
const DIST_WECHAT_DIR = join(ROOT, 'dist', 'wechat');
const BUILD_MANIFEST_PATH = join(ROOT, 'dist', 'build-manifest.json');
const RETRO_CSV_PATH = resolve(ROOT, '..', '..', 'docs', 'retrospective', 'lessons-learned.csv');

const ITEMS_SRC = join(ROOT, 'packages', 'core', 'src', 'items.ts');
const COPY_TABLE_SRC = join(ROOT, 'packages', 'session', 'src', 'copy-table.ts');
const H5_HTML_SRC = join(ROOT, 'apps', 'h5', 'index.html');

const CORE_SRC_DIR = join(ROOT, 'packages', 'core', 'src');
const SESSION_SRC_DIR = join(ROOT, 'packages', 'session', 'src');
const RENDER_SRC_DIR = join(ROOT, 'packages', 'render', 'src');
const AUDIO_SRC_DIR = join(ROOT, 'packages', 'audio', 'src');
const H5_SRC_DIR = join(ROOT, 'apps', 'h5', 'src');
const WECHAT_SRC_DIR = join(ROOT, 'apps', 'wechat-game', 'src');

const MAX_WEB_PACK_BYTES = 2_621_440; // 2.5 MB
const MAX_WECHAT_PACK_BYTES = 4_194_304; // 4.0 MB

const TEXT_EXTS = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json']);
const MEDIA_EXTS = new Set(['.mp3', '.png']);
const TS_EXTS = new Set(['.ts', '.tsx', '.mts']);

const REQUIRED_MEDIA_ASSETS = [
  'assets/bgm-hideout.mp3',
  'assets/bgm-raid.mp3',
  'assets/sfx-extract.mp3',
];

const FORBIDDEN_PROD_PATTERNS = [
  { label: '__*Debug backdoor', regex: /__[A-Za-z0-9_]*Debug\b/g },
  { label: '__gooseDebug backdoor', regex: /__gooseDebug\b/g },
  { label: 'dev perf probe leak', regex: /__goosePerfProbe\b/g },
  { label: 'LEGACY_* save/code remnant', regex: /\bLEGACY_(?!LIGHTS\b)[A-Za-z0-9_]*\b/g },
  { label: 'localStorage.clear call', regex: /localStorage\.clear\s*\(/g },
  {
    label: 'fake ad placeholder',
    regex: /\b(?:fakeAd|mockAd|rewardedAdMock|showFakeAd)\b|广告占位|模拟看广告/gi,
  },
];

const FORBIDDEN_ALL_SRC_PATTERNS = [
  { label: '__*Debug backdoor in source', regex: /__[A-Za-z0-9_]*Debug\b/g },
  { label: 'LEGACY_* save/code remnant in source', regex: /\bLEGACY_[A-Za-z0-9_]*\b/g },
];

const FORBIDDEN_WECHAT_BUNDLE_DOM_PATTERNS = [
  { label: 'innerHTML in WeChat bundle', regex: /\binnerHTML\b/g },
  { label: 'HTMLElement in WeChat bundle', regex: /\bHTMLElement\b/g },
  { label: 'window.localStorage in WeChat bundle', regex: /\bwindow\.localStorage\b/g },
  { label: 'document.getElementById in WeChat bundle', regex: /\bdocument\.getElementById\b/g },
  { label: 'document.querySelector in WeChat bundle', regex: /\bdocument\.querySelector(?:All)?\b/g },
  { label: 'document.body in WeChat bundle', regex: /\bdocument\.body\b/g },
  { label: 'direct document.createElement( in WeChat bundle', regex: /\bdocument\.createElement\s*\(/g },
];

const FORBIDDEN_WECHAT_SRC_PATTERNS = [
  { label: 'document reference', regex: /\bdocument\b/g },
  {
    label: 'obfuscated document string concatenation',
    regex: /['"`]docu?['"`]\s*\+\s*['"`]u?ment['"`]|['"`]do['"`]\s*\+\s*['"`]cument['"`]/g,
  },
  { label: 'HTMLElement reference', regex: /\bHTMLElement\b/g },
  { label: 'window reference', regex: /\bwindow\b/g },
  { label: 'innerHTML reference', regex: /\binnerHTML\b/g },
  { label: 'createElement reference', regex: /\bcreateElement\b/g },
  { label: 'localStorage reference', regex: /\blocalStorage\b/g },
];

const FORBIDDEN_WECHAT_PRIVACY_PATTERNS = [
  {
    label: 'WeChat privacy/auth/device/telemetry API',
    regex:
      /\.\s*(?:getUserInfo|getUserProfile|createUserInfoButton|getPhoneNumber|requirePrivacyAuthorize|onNeedPrivacyAuthorization|getLocation|getFuzzyLocation|chooseLocation|startLocationUpdate|openBluetoothAdapter|addPhoneContact|getClipboardData|setClipboardData|chooseImage|chooseMedia|saveImageToPhotosAlbum|saveVideoToPhotosAlbum|createCamera|getRecorderManager|getOpenDataContext|setUserCloudStorage|getFriendCloudStorage|requestMidasPayment|reportAnalytics|reportEvent)\b|\bwx\s*\.\s*(?:login|authorize|getSetting|openSetting)\b/g,
  },
];

const FORBIDDEN_SHARED_PKG_DIRECT_DOM_PATTERNS = [
  { label: 'direct document.* call', regex: /\bdocument\./g },
  {
    label: 'obfuscated document string concatenation',
    regex: /['"`]docu?['"`]\s*\+\s*['"`]u?ment['"`]|['"`]do['"`]\s*\+\s*['"`]cument['"`]/g,
  },
  { label: 'innerHTML usage', regex: /\binnerHTML\b/g },
];

const FORBIDDEN_PURE_ES2017_PATTERNS = [
  { label: 'window global', regex: /\bwindow\b/g },
  { label: 'document global', regex: /\bdocument\b/g },
  { label: 'localStorage global', regex: /\blocalStorage\b/g },
  { label: 'non-deterministic Math.random', regex: /\bMath\.random\b/g },
  { label: 'non-deterministic Date.now', regex: /\bDate\.now\b/g },
  { label: 'host performance.now', regex: /\bperformance\.now\b/g },
  { label: 'Three.js import in pure package', regex: /\bfrom\s+['"]three['"]/g },
  { label: 'LEGACY_* symbol', regex: /\bLEGACY_[A-Za-z0-9_]*\b/g },
];

const FORBIDDEN_RENDER_PATTERNS = [
  { label: 'wildcard THREE import', regex: /import\s*\*\s*as\s+THREE\b/g },
  { label: 'postprocessing EffectComposer', regex: /\bEffectComposer\b/g },
  { label: 'postprocessing UnrealBloomPass', regex: /\bUnrealBloomPass\b/g },
  { label: 'postprocessing SSAOPass', regex: /\bSSAOPass\b/g },
];

const FORBIDDEN_COPY_SLOP_PATTERNS = [
  { label: 'engineering jargon HP_MAX', regex: /\bHP_MAX\b/g },
  { label: 'engineering jargon UID', regex: /\bUID\b/g },
  { label: 'engineering jargon T1', regex: /\bT1\b/g },
  { label: 'zero placeholder +0', regex: /\+0(?!\d)/g },
  { label: 'PC keybind chant (WASD)', regex: /\bWASD\b/g },
  { label: 'PC keybind chant (空格滚)', regex: /空格滚/g },
];

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function formatBytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB (${bytes.toLocaleString('en-US')} bytes)`;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findEnclosingFunctionName(source, pos) {
  const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'else', 'try', 'do']);
  let depth = 0;
  for (let i = pos; i >= 0; i -= 1) {
    const ch = source[i];
    if (ch === '}') {
      depth += 1;
    } else if (ch === '{') {
      if (depth === 0) {
        const beforeBrace = source.slice(Math.max(0, i - 220), i);
        const fnMatch =
          /(?:(?:private|public|protected|static|async|export)\s+)*(?:function\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^()]*\)\s*(?::[^{=]+)?\s*$/.exec(
            beforeBrace,
          );
        if (fnMatch && !keywords.has(fnMatch[1])) {
          return fnMatch[1];
        }
      } else {
        depth -= 1;
      }
    }
  }
  return null;
}

function hasDirectDispose(source, ident) {
  const esc = escapeRegExp(ident);
  const directRe = new RegExp(`(?<![A-Za-z0-9_$])${esc}(?:\\?|!)?\\s*\\.\\s*dispose\\s*\\(\\s*\\)`);
  if (directRe.test(source)) {
    return true;
  }
  // Check tracked collection push + disposal loop
  const pushRe = new RegExp(
    `((?:this\\.)?[A-Za-z_$][A-Za-z0-9_$]*)\\s*\\.\\s*push\\s*\\(\\s*${esc}\\s*\\)`,
    'g',
  );
  let pushMatch;
  while ((pushMatch = pushRe.exec(source)) !== null) {
    const colEsc = escapeRegExp(pushMatch[1]);
    const loopDisposeRe = new RegExp(
      `(?:for\\s*\\([^)]*\\bof\\s+${colEsc}\\b|${colEsc}\\s*\\.\\s*forEach\\b)[\\s\\S]{0,260}\\.dispose\\s*\\(\\s*\\)`,
    );
    if (loopDisposeRe.test(source)) {
      return true;
    }
  }
  return false;
}

function checkInstancedMeshHygiene(clean, file, errors) {
  const relFile = relative(ROOT, file);
  const instRe = /\bnew\s+(?:THREE\.)?InstancedMesh\b/g;
  let match;
  let checkedCount = 0;

  while ((match = instRe.exec(clean)) !== null) {
    checkedCount += 1;
    const lookbackStart = Math.max(0, match.index - 180);
    const prefix = clean.slice(lookbackStart, match.index);
    const stmtPrefix = prefix.slice(Math.max(prefix.lastIndexOf(';'), prefix.lastIndexOf('{'), prefix.lastIndexOf('}')) + 1);
    const assignMatch =
      /(?:(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)|((?:this\.)?[A-Za-z_$][A-Za-z0-9_$]*))\s*(?::[^=]+)?=\s*$/.exec(
        stmtPrefix,
      );
    const ident = assignMatch ? assignMatch[1] ?? assignMatch[2] : null;
    if (!ident) {
      errors.push(
        `Unassigned InstancedMesh (cannot verify per-instance frustumCulled/dispose) in ${relFile}`,
      );
      continue;
    }

    const esc = escapeRegExp(ident);
    const frustumRe = new RegExp(`(?<![A-Za-z0-9_$])${esc}\\s*\\.\\s*frustumCulled\\s*=\\s*false\\b`);
    if (!frustumRe.test(clean)) {
      errors.push(`InstancedMesh "${ident}" missing ".frustumCulled = false" in ${relFile}`);
    }

    let disposed = hasDirectDispose(clean, ident);
    if (!disposed) {
      // Check factory-method return pattern (e.g. `const inst = new InstancedMesh(...); return inst;` -> `this.grassMesh = this.buildGrassField(...)`)
      const returnRe = new RegExp(`\\breturn\\s+${esc}\\s*;`);
      const enclosingFn = findEnclosingFunctionName(clean, match.index);
      if (enclosingFn && returnRe.test(clean.slice(match.index))) {
        const callAssignRe = new RegExp(
          `((?:this\\.)?[A-Za-z_$][A-Za-z0-9_$]*)\\s*=\\s*(?:this\\.)?${escapeRegExp(enclosingFn)}\\s*\\(`,
          'g',
        );
        let callMatch;
        let sawCaller = false;
        let allCallersDisposed = true;
        while ((callMatch = callAssignRe.exec(clean)) !== null) {
          sawCaller = true;
          if (!hasDirectDispose(clean, callMatch[1])) {
            allCallersDisposed = false;
          }
        }
        if (sawCaller && allCallersDisposed) {
          disposed = true;
        }
      }
    }

    if (!disposed) {
      errors.push(`InstancedMesh "${ident}" missing ".dispose()" in ${relFile}`);
    }
  }

  return checkedCount;
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function verifyMediaMagicBytes(file, ext, errors) {
  const relFile = relative(ROOT, file);
  const buf = readFileSync(file);
  if (buf.length === 0) {
    errors.push(`Empty media file (0 bytes): ${relFile}`);
    return;
  }
  if (ext === '.png') {
    if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      errors.push(`Invalid PNG magic header in ${relFile}`);
    }
  } else if (ext === '.mp3') {
    const hasId3 = buf.length >= 3 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
    const hasMpegSync = buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    if (!hasId3 && !hasMpegSync) {
      errors.push(`Invalid MP3 magic header (expected ID3 or MPEG sync 0xFF 0xE0..0xFF) in ${relFile}`);
    }
  }
}

function checkRetrospectiveCsv(errors) {
  if (!existsSync(RETRO_CSV_PATH)) {
    return 0;
  }
  const raw = readFileSync(RETRO_CSV_PATH, 'utf8');
  const lines = raw.split(/\r?\n/);
  const seen = new Map();
  let count = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const commaIdx = line.indexOf(',');
    const rawId = (commaIdx >= 0 ? line.slice(0, commaIdx) : line).trim().replace(/^"|"$/g, '');
    if (!rawId) continue;
    count += 1;
    const lineNum = i + 1;
    if (seen.has(rawId)) {
      errors.push(
        `Duplicate retrospective ID "${rawId}" in docs/retrospective/lessons-learned.csv (lines ${seen.get(rawId)} and ${lineNum})`,
      );
    } else {
      seen.set(rawId, lineNum);
    }
  }

  return count;
}

/**
 * Strips // line comments and /* block comments * / while preserving string literals.
 */
function stripJsComments(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (inSingle) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (inTemplate) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === '`') inTemplate = false;
      i += 1;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

function scanPatterns(content, filePath, patterns, errors) {
  for (const rule of patterns) {
    rule.regex.lastIndex = 0;
    const hit = rule.regex.exec(content);
    if (hit) {
      errors.push(`Forbidden ${rule.label} ("${hit[0]}") found in ${relative(ROOT, filePath)}`);
    }
  }
}

function checkItemNames(errors) {
  if (!existsSync(ITEMS_SRC)) {
    errors.push(`Missing item catalog source: ${relative(ROOT, ITEMS_SRC)}`);
    return 0;
  }

  const src = stripJsComments(readFileSync(ITEMS_SRC, 'utf8'));
  const startIdx = src.indexOf('export const ITEM_DEFS');
  if (startIdx < 0) {
    errors.push('Could not locate ITEM_DEFS in packages/core/src/items.ts');
    return 0;
  }

  const endIdx = src.indexOf('export const ALL_ITEM_IDS', startIdx);
  const block = endIdx > startIdx ? src.slice(startIdx, endIdx) : src.slice(startIdx);

  const nameRegex = /name\s*:\s*['"`]([^'"`]+)['"`]/g;
  let match;
  let count = 0;

  while ((match = nameRegex.exec(block)) !== null) {
    count += 1;
    const name = match[1];
    const len = Array.from(name).length;
    if (len === 0 || len > 4) {
      errors.push(`ITEM_DEFS name "${name}" has length ${len} (must be 1..4 chars)`);
    }
  }

  if (count === 0) {
    errors.push('No item names found inside ITEM_DEFS');
  }

  return count;
}

function extractConstObjectStrings(src, constName) {
  const startRegex = new RegExp(`export\\s+const\\s+${constName}\\s*=\\s*\\{`);
  const startMatch = startRegex.exec(src);
  if (!startMatch) return null;

  const openBraceIdx = startMatch.index + startMatch[0].length - 1;
  let depth = 0;
  let endIdx = -1;
  for (let i = openBraceIdx; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  if (endIdx < 0) return null;

  const block = src.slice(openBraceIdx + 1, endIdx);
  const entries = [];
  const kvRegex = /([A-Za-z0-9_]+)\s*:\s*['"`]([^'"`]*)['"`]/g;
  let m;
  while ((m = kvRegex.exec(block)) !== null) {
    entries.push({ key: m[1], value: m[2] });
  }
  return entries;
}

function checkCopyTableAndSlop(errors) {
  let verifiedEntries = 0;

  if (!existsSync(COPY_TABLE_SRC)) {
    errors.push(`Missing copy table source: ${relative(ROOT, COPY_TABLE_SRC)}`);
  } else {
    const cleanCopySrc = stripJsComments(readFileSync(COPY_TABLE_SRC, 'utf8'));
    const tables = [
      { name: 'COPY_BUTTONS', maxLen: 2 },
      { name: 'COPY_TITLES', maxLen: 4 },
      { name: 'COPY_GOALS', maxLen: 12 },
      { name: 'COPY_SHARE', maxLen: 18 },
      { name: 'COPY_NOTICES', maxLen: 22 },
    ];

    for (const t of tables) {
      const entries = extractConstObjectStrings(cleanCopySrc, t.name);
      if (!entries || entries.length === 0) {
        errors.push(`Could not parse ${t.name} in ${relative(ROOT, COPY_TABLE_SRC)}`);
        continue;
      }
      for (const entry of entries) {
        verifiedEntries += 1;
        const len = Array.from(entry.value).length;
        if (len === 0 || len > t.maxLen) {
          errors.push(
            `${t.name}.${entry.key} = "${entry.value}" has length ${len} (must be 1..${t.maxLen} chars)`,
          );
        }
      }
    }

    scanPatterns(cleanCopySrc, COPY_TABLE_SRC, FORBIDDEN_COPY_SLOP_PATTERNS, errors);
  }

  if (!existsSync(H5_HTML_SRC)) {
    errors.push(`Missing H5 shell HTML: ${relative(ROOT, H5_HTML_SRC)}`);
  } else {
    const cleanHtml = stripHtmlComments(readFileSync(H5_HTML_SRC, 'utf8'));
    scanPatterns(cleanHtml, H5_HTML_SRC, FORBIDDEN_COPY_SLOP_PATTERNS, errors);
    if (!/<link\b[^>]*\brel\s*=\s*['"]icon['"]/i.test(cleanHtml)) {
      errors.push(
        `Missing <link rel="icon" ...> in ${relative(ROOT, H5_HTML_SRC)} (prevents favicon 404 regression)`,
      );
    }
  }

  return verifiedEntries;
}

function checkPurePackagesAndRenderRedlines(errors) {
  let scannedSources = 0;
  let verifiedInstancedMeshes = 0;

  // 1. packages/core & packages/session pure ES2017 gate
  for (const dir of [CORE_SRC_DIR, SESSION_SRC_DIR]) {
    const files = walkFiles(dir).filter((f) => TS_EXTS.has(extname(f).toLowerCase()));
    for (const file of files) {
      scannedSources += 1;
      const clean = stripJsComments(readFileSync(file, 'utf8'));
      scanPatterns(clean, file, FORBIDDEN_PURE_ES2017_PATTERNS, errors);
      scanPatterns(clean, file, FORBIDDEN_SHARED_PKG_DIRECT_DOM_PATTERNS, errors);
      scanPatterns(clean, file, FORBIDDEN_ALL_SRC_PATTERNS, errors);
    }
  }

  // 2. packages/render redlines (no wildcard THREE, no postprocessing, per-instance InstancedMesh hygiene, no direct document./innerHTML)
  const renderFiles = walkFiles(RENDER_SRC_DIR).filter((f) =>
    TS_EXTS.has(extname(f).toLowerCase()),
  );
  for (const file of renderFiles) {
    scannedSources += 1;
    const clean = stripJsComments(readFileSync(file, 'utf8'));
    scanPatterns(clean, file, FORBIDDEN_RENDER_PATTERNS, errors);
    scanPatterns(clean, file, FORBIDDEN_SHARED_PKG_DIRECT_DOM_PATTERNS, errors);
    scanPatterns(clean, file, FORBIDDEN_ALL_SRC_PATTERNS, errors);
    verifiedInstancedMeshes += checkInstancedMeshHygiene(clean, file, errors);
  }

  // 3. packages/audio zero direct document./innerHTML
  const audioFiles = walkFiles(AUDIO_SRC_DIR).filter((f) =>
    TS_EXTS.has(extname(f).toLowerCase()),
  );
  for (const file of audioFiles) {
    scannedSources += 1;
    const clean = stripJsComments(readFileSync(file, 'utf8'));
    scanPatterns(clean, file, FORBIDDEN_SHARED_PKG_DIRECT_DOM_PATTERNS, errors);
    scanPatterns(clean, file, FORBIDDEN_ALL_SRC_PATTERNS, errors);
  }

  // 4. apps/h5/src zero LEGACY_* & zero __*Debug backdoor static gate
  const h5Files = walkFiles(H5_SRC_DIR).filter((f) => TS_EXTS.has(extname(f).toLowerCase()));
  for (const file of h5Files) {
    scannedSources += 1;
    const clean = stripJsComments(readFileSync(file, 'utf8'));
    scanPatterns(clean, file, FORBIDDEN_ALL_SRC_PATTERNS, errors);
  }

  // 5. apps/wechat-game/src strict zero-DOM + zero backdoor source gate
  const wechatFiles = walkFiles(WECHAT_SRC_DIR).filter((f) =>
    TS_EXTS.has(extname(f).toLowerCase()),
  );
  if (wechatFiles.length === 0) {
    errors.push(`No TypeScript sources found in ${relative(ROOT, WECHAT_SRC_DIR)}`);
  }
  for (const file of wechatFiles) {
    scannedSources += 1;
    const clean = stripJsComments(readFileSync(file, 'utf8'));
    scanPatterns(clean, file, FORBIDDEN_WECHAT_SRC_PATTERNS, errors);
    scanPatterns(clean, file, FORBIDDEN_WECHAT_PRIVACY_PATTERNS, errors);
    scanPatterns(clean, file, FORBIDDEN_ALL_SRC_PATTERNS, errors);
  }

  return { scannedSources, verifiedInstancedMeshes };
}

function checkDistBundle(distDir, requiredEntryRel, maxBytes, extraPatterns, errors) {
  let totalBytes = 0;
  let fileCount = 0;
  let scannedTextFiles = 0;
  let mediaFiles = 0;
  let mediaBytes = 0;
  let entryBytes = 0;

  if (!existsSync(distDir)) {
    errors.push(`Build output directory missing: ${relative(ROOT, distDir)}`);
    return { totalBytes, fileCount, scannedTextFiles, mediaFiles, mediaBytes, entryBytes };
  }

  const requiredEntry = join(distDir, requiredEntryRel);
  if (!existsSync(requiredEntry)) {
    errors.push(`Required build artifact missing: ${relative(ROOT, requiredEntry)}`);
  } else {
    entryBytes = statSync(requiredEntry).size;
  }

  for (const relAsset of REQUIRED_MEDIA_ASSETS) {
    const assetPath = join(distDir, relAsset);
    if (!existsSync(assetPath)) {
      errors.push(`Required media asset missing: ${relative(ROOT, assetPath)}`);
    }
  }

  const files = walkFiles(distDir);
  fileCount = files.length;
  if (files.length === 0) {
    errors.push(`Build directory is empty: ${relative(ROOT, distDir)}`);
    return { totalBytes, fileCount, scannedTextFiles, mediaFiles, mediaBytes, entryBytes };
  }

  for (const file of files) {
    const size = statSync(file).size;
    totalBytes += size;
    const ext = extname(file).toLowerCase();
    if (MEDIA_EXTS.has(ext)) {
      mediaFiles += 1;
      mediaBytes += size;
      verifyMediaMagicBytes(file, ext, errors);
    }
    if (TEXT_EXTS.has(ext)) {
      scannedTextFiles += 1;
      const content = readFileSync(file, 'utf8');
      scanPatterns(content, file, FORBIDDEN_PROD_PATTERNS, errors);
      if (extraPatterns && extraPatterns.length > 0) {
        scanPatterns(content, file, extraPatterns, errors);
      }
    }
  }

  if (totalBytes > maxBytes) {
    errors.push(
      `${relative(ROOT, distDir)} size ${formatBytes(totalBytes)} exceeds budget ${formatBytes(maxBytes)}`,
    );
  }

  return { totalBytes, fileCount, scannedTextFiles, mediaFiles, mediaBytes, entryBytes };
}

function checkWechatGameJson(errors) {
  const distGameJson = join(DIST_WECHAT_DIR, 'game.json');
  if (!existsSync(distGameJson)) {
    errors.push(`Missing WeChat config in dist: ${relative(ROOT, distGameJson)}`);
    return;
  }
  try {
    const parsed = JSON.parse(readFileSync(distGameJson, 'utf8'));
    if (parsed.deviceOrientation !== 'landscape') {
      errors.push(
        `dist/wechat/game.json deviceOrientation must be "landscape" (got "${parsed.deviceOrientation}")`,
      );
    }
    if (parsed.openDataContext !== undefined || parsed.plugins !== undefined) {
      errors.push('dist/wechat/game.json must not declare openDataContext or plugins');
    }
  } catch (err) {
    errors.push(`Invalid JSON in ${relative(ROOT, distGameJson)}: ${String(err)}`);
  }
}

function main() {
  const errors = [];

  // 1. Copy & anti-slop hard gates
  const itemCount = checkItemNames(errors);
  const copyCount = checkCopyTableAndSlop(errors);

  // 2. Pure ES2017, render redlines & zero-DOM source scans
  const { scannedSources, verifiedInstancedMeshes } = checkPurePackagesAndRenderRedlines(errors);

  // 3. Retrospective CSV ID uniqueness gate (P1-08 / P2-02)
  const retroEntryCount = checkRetrospectiveCsv(errors);

  // 4. Dual-package existence, size budgets, media magic-byte checks & backdoor/DOM scans
  const webStats = checkDistBundle(
    DIST_WEB_DIR,
    'index.html',
    MAX_WEB_PACK_BYTES,
    [],
    errors,
  );
  const wechatStats = checkDistBundle(
    DIST_WECHAT_DIR,
    'game.js',
    MAX_WECHAT_PACK_BYTES,
    [...FORBIDDEN_WECHAT_BUNDLE_DOM_PATTERNS, ...FORBIDDEN_WECHAT_PRIVACY_PATTERNS],
    errors,
  );
  checkWechatGameJson(errors);

  if (errors.length > 0) {
    console.error('[verify-pack] FAIL:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    webBytes: webStats.totalBytes,
    webMiB: Number((webStats.totalBytes / (1024 * 1024)).toFixed(4)),
    webFileCount: webStats.fileCount,
    webTextFileCount: webStats.scannedTextFiles,
    webMediaFileCount: webStats.mediaFiles,
    webMediaBytes: webStats.mediaBytes,
    wechatBytes: wechatStats.totalBytes,
    wechatMiB: Number((wechatStats.totalBytes / (1024 * 1024)).toFixed(4)),
    wechatGameJsBytes: wechatStats.entryBytes,
    wechatMediaBytes: wechatStats.mediaBytes,
    wechatFileCount: wechatStats.fileCount,
    wechatTextFileCount: wechatStats.scannedTextFiles,
    wechatMediaFileCount: wechatStats.mediaFiles,
    verifiedSourceFiles: scannedSources,
    verifiedInstancedMeshes,
    verifiedItemDefs: itemCount,
    verifiedCopyEntries: copyCount,
    verifiedRetroEntries: retroEntryCount,
  };
  mkdirSync(dirname(BUILD_MANIFEST_PATH), { recursive: true });
  writeFileSync(BUILD_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log('[verify-pack] PASS');
  console.log(
    `  - dist/web size: ${formatBytes(webStats.totalBytes)} / ${formatBytes(MAX_WEB_PACK_BYTES)} (${webStats.fileCount} files: ${webStats.scannedTextFiles} text, ${webStats.mediaFiles} media / ${Math.round(webStats.mediaBytes / 1024)} KiB)`,
  );
  console.log(
    `  - dist/wechat size: ${formatBytes(wechatStats.totalBytes)} / ${formatBytes(MAX_WECHAT_PACK_BYTES)} (game.js ${wechatStats.entryBytes.toLocaleString('en-US')} bytes, ${wechatStats.fileCount} files: ${wechatStats.scannedTextFiles} text, ${wechatStats.mediaFiles} media / ${Math.round(wechatStats.mediaBytes / 1024)} KiB, game.json landscape OK)`,
  );
  console.log(
    `  - verified source files (ES2017 / render / zero-DOM): ${scannedSources} (${verifiedInstancedMeshes} InstancedMesh instances individually verified)`,
  );
  console.log(
    `  - verified copy & catalog: ${itemCount} ITEM_DEFS (<= 4 chars), ${copyCount} copy-table entries (buttons <= 2 / titles <= 4 / goals <= 12), H5 favicon OK`,
  );
  console.log(
    `  - verified retrospective CSV IDs: ${retroEntryCount} unique entries; wrote ${relative(ROOT, BUILD_MANIFEST_PATH)}`,
  );
}

main();
