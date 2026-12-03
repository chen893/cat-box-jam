import { COMPACT_DAILY_LEVELS } from './daily-pool.generated.ts';
import { COMPACT_MAIN_LEVELS, type CompactLevelTuple } from './levels.generated.ts';
import type {
  BoardCat,
  BoxCapacity,
  BoxSpec,
  CatBreedId,
  CatLength,
  DifficultyTier,
  Direction,
  LevelDefinition,
} from './types.ts';

export interface LevelChapterMeta {
  readonly id: number;
  readonly name: string;
  readonly startLevel: number;
  readonly endLevel: number;
  readonly tagline: string;
}

export const LEVEL_CHAPTERS: readonly LevelChapterMeta[] = [
  { id: 1, name: '阳光打包台', startLevel: 1, endLevel: 10, tagline: '三选箱 · 双台留白' },
  { id: 2, name: '交叉小巷', startLevel: 11, endLevel: 20, tagline: '大小箱双分歧' },
  { id: 3, name: '闪电猫窝', startLevel: 21, endLevel: 30, tagline: '胆小猫 · 180°掉头' },
  { id: 4, name: '午夜快递', startLevel: 31, endLevel: 40, tagline: '深巷多箱博弈' },
  { id: 5, name: '双台迷阵', startLevel: 41, endLevel: 50, tagline: '闪电 × 双分歧' },
  { id: 6, name: '大师打包站', startLevel: 51, endLevel: 60, tagline: '终章大师挑战' },
] as const;

const CHAR_BREED: Record<string, CatBreedId> = {
  o: 'orange',
  c: 'calico',
  s: 'siamese',
  k: 'cow',
  v: 'void',
};

const CHAR_DIR: Record<string, Direction> = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
};

const TIERS: readonly DifficultyTier[] = ['breeze', 'standard', 'crux'];

function decodeLevel(row: CompactLevelTuple): LevelDefinition {
  const [n, tierIdx, cols, rows, flags, boxesStr, catsStr] = row;
  const boxes: BoxSpec[] = boxesStr.split(',').map((token, idx) => ({
    id: `box-${idx + 1}`,
    color: CHAR_BREED[token[0]!]!,
    capacity: Number(token[1]) as BoxCapacity,
  }));

  const cats: BoardCat[] = catsStr.split('|').map((token, idx) => {
    const mod = token.slice(5);
    const timid = mod.indexOf('z') !== -1;
    return {
      id: `c-${idx + 1}`,
      color: CHAR_BREED[token[0]!]!,
      length: Number(token[1]) as CatLength,
      direction: CHAR_DIR[token[2]!]!,
      head: { x: Number(token[3]), y: Number(token[4]) },
      ...(timid ? { timid: true } : {}),
    };
  });

  return {
    id: `lv-${String(n).padStart(2, '0')}`,
    levelNumber: n,
    title: `第 ${n} 关`,
    tier: TIERS[tierIdx] ?? 'standard',
    cols,
    rows,
    cats,
    boxes,
    ...(flags & 1 ? { firstDeadEndFreeRevive: true } : {}),
  };
}

/**
 * 《猫猫钻纸箱》2.0 60 关主线题库（6 章节 × 10 关）：
 * 主线和每日盘面在生成及发行前通过引擎回放和题型验证。
 */
export const MAIN_LEVELS: readonly LevelDefinition[] = COMPACT_MAIN_LEVELS.map(decodeLevel);

export const VERIFIED_DAILY_POOL: readonly LevelDefinition[] = COMPACT_DAILY_LEVELS.map((row) => {
  const level = decodeLevel(row);
  return {
    ...level,
    id: `daily-pool-${row[0]}`,
    levelNumber: 0,
    title: `每日题 ${row[0]}`,
  };
});

export function getMainLevel(levelNumber: number): LevelDefinition {
  const clamped = Math.max(1, Math.min(MAIN_LEVELS.length, Math.floor(levelNumber)));
  return MAIN_LEVELS[clamped - 1]!;
}

export function getLevelChapter(levelNumber: number): LevelChapterMeta {
  const clamped = Math.max(1, Math.min(MAIN_LEVELS.length, Math.floor(levelNumber)));
  for (let i = 0; i < LEVEL_CHAPTERS.length; i++) {
    const ch = LEVEL_CHAPTERS[i]!;
    if (clamped >= ch.startLevel && clamped <= ch.endLevel) {
      return ch;
    }
  }
  return LEVEL_CHAPTERS[0]!;
}

export function formatLocalDateSeed(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function cloneLevelDefinition(level: LevelDefinition): LevelDefinition {
  return {
    ...level,
    cats: level.cats.map((c) => ({
      ...c,
      head: { x: c.head.x, y: c.head.y },
    })),
    boxes: level.boxes.map((b) => ({ ...b })),
  };
}

const MS_PER_DAY = 86400000;
const DAILY_ROTATION_START = Date.UTC(2026, 10, 26) / MS_PER_DAY;

function parseDateSeedToEpochDay(dateSeed: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateSeed)) {
    throw new RangeError(`Invalid daily date: ${dateSeed}`);
  }
  const date = new Date(`${dateSeed}T00:00:00.000Z`);
  const millis = date.getTime();
  if (!Number.isFinite(millis) || date.toISOString().slice(0, 10) !== dateSeed) {
    throw new RangeError(`Invalid daily date: ${dateSeed}`);
  }
  return millis / MS_PER_DAY;
}

export function getDailyLevel(dateSeed: string = formatLocalDateSeed()): LevelDefinition {
  const seed = dateSeed.trim() || formatLocalDateSeed();
  const offset = parseDateSeedToEpochDay(seed) - DAILY_ROTATION_START;
  const count = VERIFIED_DAILY_POOL.length;
  const index = ((offset % count) + count) % count;
  const cloned = cloneLevelDefinition(VERIFIED_DAILY_POOL[index]!);
  return {
    ...cloned,
    id: `daily-${seed}`,
    title: `今日残局 · ${seed}`,
  };
}
