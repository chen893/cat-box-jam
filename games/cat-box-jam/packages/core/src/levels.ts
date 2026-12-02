import { VERIFIED_DAILY_POOL } from './daily-pool.ts';
import { COMPACT_MAIN_LEVELS, type CompactLevelTuple } from './levels.generated.ts';
import { hashSeed } from './rng.ts';
import type {
  BoardCat,
  BoxCapacity,
  BoxSpec,
  CatBreedId,
  CatLength,
  CatTunnel,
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
  { id: 1, name: '阳光初见', startLevel: 1, endLevel: 10, tagline: '基础封箱 · 呼呼睡猫' },
  { id: 2, name: '暗管分拣', startLevel: 11, endLevel: 20, tagline: '猫隧道 · 牛皮纸袋' },
  { id: 3, name: '胶带封印', startLevel: 21, endLevel: 30, tagline: '胶带锁猫 · 盲盒传送带' },
  { id: 4, name: '午夜快线', startLevel: 31, endLevel: 40, tagline: '8×9 全机关交锋' },
  { id: 5, name: '旗舰枢纽', startLevel: 41, endLevel: 50, tagline: '双深洞 · 高压周转' },
  { id: 6, name: '传奇总舵', startLevel: 51, endLevel: 60, tagline: '终极大师波浪试炼' },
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
  const [n, title, subtitle, tierIdx, cols, rows, flags, boxesStr, catsStr, tunnelsStr] = row;
  const boxes: BoxSpec[] = boxesStr.split(',').map((token, idx) => ({
    id: `box-${idx + 1}`,
    color: CHAR_BREED[token[0]!]!,
    capacity: Number(token[1]) as BoxCapacity,
  }));

  const cats: BoardCat[] = catsStr.split('|').map((token, idx) => {
    const mod = token.slice(5);
    return {
      id: `c-${idx + 1}`,
      color: CHAR_BREED[token[0]!]!,
      length: Number(token[1]) as CatLength,
      direction: CHAR_DIR[token[2]!]!,
      head: { x: Number(token[3]), y: Number(token[4]) },
      sleeping: mod.indexOf('s') !== -1,
      paperBag: mod.indexOf('p') !== -1,
      taped: mod.indexOf('t') !== -1,
    };
  });

  const tunnels: CatTunnel[] = tunnelsStr
    ? tunnelsStr.split('|').map((entry, ti) => {
        const [meta, queueStr] = entry.split(':');
        const queue = queueStr
          ? queueStr.split(',').map((qTok, qi) => ({
              id: `tc-${ti + 1}-${qi + 1}`,
              color: CHAR_BREED[qTok[0]!]!,
              length: Number(qTok[1]) as CatLength,
            }))
          : [];
        return {
          id: `tunnel-${ti + 1}`,
          pos: { x: Number(meta![0]), y: Number(meta![1]) },
          direction: CHAR_DIR[meta![2]!]!,
          queue,
        };
      })
    : [];

  return {
    id: `lv-${String(n).padStart(2, '0')}`,
    levelNumber: n,
    title,
    subtitle,
    tier: TIERS[tierIdx] ?? 'standard',
    cols,
    rows,
    cats,
    tunnels,
    boxes,
    firstDeadEndFreeRevive: Boolean(flags & 1),
    blindConveyor: Boolean(flags & 2),
  };
}

/**
 * 《猫猫钻纸箱》60 关商业波浪主线题库（6 章节 × 10 关）：
 * 全部由离线生成脚本写入 levels.generated.ts（与手写逻辑物理隔离），经 A* 精确求解器与双 Bot 严格分档校准。
 */
export const MAIN_LEVELS: readonly LevelDefinition[] = COMPACT_MAIN_LEVELS.map(decodeLevel);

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
    cats: level.cats.map((c) => ({ ...c, head: { ...c.head } })),
    tunnels: level.tunnels.map((t) => ({
      ...t,
      pos: { ...t.pos },
      queue: t.queue.map((q) => ({ ...q })),
    })),
    boxes: level.boxes.map((b) => ({ ...b })),
  };
}

export function getDailyLevel(dateSeed: string = formatLocalDateSeed()): LevelDefinition {
  const exact = VERIFIED_DAILY_POOL.find((entry) => entry.seed === dateSeed);
  const picked =
    exact ?? VERIFIED_DAILY_POOL[hashSeed(`daily-pool-v2:${dateSeed}`) % VERIFIED_DAILY_POOL.length]!;
  const cloned = cloneLevelDefinition(picked.level);
  cloned.id = `daily-${dateSeed}`;
  cloned.title = `每日残局 · ${dateSeed}`;
  return cloned;
}
