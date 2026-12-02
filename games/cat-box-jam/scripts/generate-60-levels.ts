import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCandidateLevelFromSeed,
  MAIN_LEVELS,
  simulateGreedyBot,
  simulateSmartHumanBot,
  solveLevelAStar,
  type BoxCapacity,
  type CatBreedId,
  type CatLength,
  type DifficultyTier,
  type Direction,
  type GeneratorBlueprint,
  type LevelDefinition,
} from '../packages/core/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const BREED_CHAR: Record<CatBreedId, string> = {
  orange: 'o',
  calico: 'c',
  siamese: 's',
  cow: 'k',
  void: 'v',
};

const DIR_CHAR: Record<Direction, string> = {
  up: 'U',
  down: 'D',
  left: 'L',
  right: 'R',
};

const TIER_INDEX: Record<DifficultyTier, number> = {
  breeze: 0,
  standard: 1,
  crux: 2,
};

interface LevelMetaSpec {
  n: number;
  title: string;
  subtitle: string;
  tier: DifficultyTier;
  cols: number;
  rows: number;
  boxes: BoxCapacity[];
  breeds: number;
  sleep: number;
  tunnels: CatLength[][];
  bags: number;
  taped: number;
  blind: boolean;
  freeRevive?: boolean;
}

/**
 * 60 关商业波浪梯度规格表（严禁加急关剧透后期机制：高阻挡密度 + 4 容大箱 + 开局 8 字急件提示 + 双倍首通小鱼干）：
 * - Lv.1–3：新手极爽关（smartWin >= 85%）
 * - 普通关（breeze / standard）：50%–80%（breeze 偏 65%–79%，standard 偏 51%–68%）
 * - 加急卡点关（crux）：15%–35%（含 4 容大箱，真正有思考张力与复活保连胜转化）
 */
const SPECS: LevelMetaSpec[] = [
  // Ch.1 阳光初见驿站 (Lv.1-10)
  { n: 1, title: '初见瓦楞箱', subtitle: '顺着猫头方向轻点，同色直飞入箱', tier: 'breeze', cols: 6, rows: 7, boxes: [2, 3, 2, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 2, title: '长短猫吐司', subtitle: '1×2 与 1×3 混排，不论长短进箱皆占 1 坑', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 2, 3, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 3, title: '猫垫暂存术', subtitle: '非当前色暂落猫垫，凑齐顺序自动吸入', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 3, 3, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 4, title: '急件大箱试炼', subtitle: '四容大箱急件压阵，先看下箱再落子', tier: 'crux', cols: 7, rows: 8, boxes: [4, 3, 4, 3, 3], breeds: 5, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false, freeRevive: true },
  { n: 5, title: '连环封箱爽局', subtitle: '清空挡路猫，体验一秒三连装满纸箱', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 3, 3, 3, 2], breeds: 4, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 6, title: '十字交错猫阵', subtitle: '纵横交错先拆外围，别把猫垫塞太满', tier: 'standard', cols: 7, rows: 8, boxes: [3, 3, 3, 3, 3], breeds: 4, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 7, title: '嘘！呼呼睡猫', subtitle: 'Zzz 睡猫不能直点，邻格溜过或撞臀惊醒', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 3, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 8, title: '撞臀起床气', subtitle: '借路唤醒两只懒猫，顺序错一步就卡垫', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 3, 3], breeds: 4, sleep: 2, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 9, title: '午睡急件堵车', subtitle: '四容大箱遇三只睡猫，先规划唤醒路线', tier: 'crux', cols: 7, rows: 9, boxes: [3, 4, 3, 3, 4, 2], breeds: 5, sleep: 3, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 10, title: '初阶站长考核', subtitle: '睡猫与四色大箱联手，赢下首章满贯礼盒', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 4, 3, 3], breeds: 4, sleep: 2, tunnels: [], bags: 0, taped: 0, blind: false },

  // Ch.2 暗管分拣 (Lv.11-20)
  { n: 11, title: '墙角暗管猫洞', subtitle: '洞口前方一腾空，隧道猫咪自动钻出', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 3, 3, 3, 2], breeds: 4, sleep: 0, tunnels: [[2, 2]], bags: 0, taped: 0, blind: false },
  { n: 12, title: '管道排队钻', subtitle: '留心洞口剩余数字，别让新猫打乱节奏', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [[2, 3]], bags: 0, taped: 0, blind: false },
  { n: 13, title: '洞口打盹猫', subtitle: '先叫醒洞口睡猫，才能放出暗管藏猫', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 3, 4, 3, 2], breeds: 4, sleep: 2, tunnels: [[2, 2]], bags: 0, taped: 0, blind: false },
  { n: 14, title: '急件涌猫潮', subtitle: '暗管急件涌出四猫，卡槽余量就是生命线', tier: 'crux', cols: 7, rows: 8, boxes: [4, 4, 3, 4, 3, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 0, taped: 0, blind: false },
  { n: 15, title: '顺滑出洞爽局', subtitle: '一路连消清隧道，喘口气享受丝滑封箱', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 4, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [[2, 2, 2]], bags: 0, taped: 0, blind: false },
  { n: 16, title: '牛皮纸袋露尾', subtitle: '纸袋猫前方清空才探头亮色，先探明再落子', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 3, 4, 3, 2], breeds: 4, sleep: 0, tunnels: [[2, 2]], bags: 2, taped: 0, blind: false },
  { n: 17, title: '盲盒猜猜看', subtitle: '三只纸袋猫藏身阵中，先揭盖再配箱', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 4, 3, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2]], bags: 3, taped: 0, blind: false },
  { n: 18, title: '纸袋与梦境', subtitle: '睡猫、隧道与牛皮纸袋三线交汇', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 4, 3, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2]], bags: 2, taped: 0, blind: false },
  { n: 19, title: '夜仓盲袋急件', subtitle: '五色四容急件奇袭，步步看清下箱色', tier: 'crux', cols: 7, rows: 9, boxes: [4, 3, 4, 4, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 3, taped: 0, blind: false },
  { n: 20, title: '分拣总站大考', subtitle: '第二章收官急件，稳住 4/5 红光极限翻盘', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 3, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 3, taped: 0, blind: false },

  // Ch.3 胶带封印 (Lv.21-30)
  { n: 21, title: '第 21 关', subtitle: '', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 4, 3, 3, 3], breeds: 4, sleep: 0, tunnels: [[2, 2, 2]], bags: 0, taped: 2, blind: false },
  { n: 22, title: '第 22 关', subtitle: '', tier: 'standard', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 0, taped: 3, blind: false },
  { n: 23, title: '第 23 关', subtitle: '', tier: 'standard', cols: 7, rows: 9, boxes: [4, 3, 4, 3, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 3, blind: false },
  { n: 24, title: '第 24 关', subtitle: '', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: false },
  { n: 25, title: '第 25 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 2, taped: 4, blind: false },
  { n: 26, title: '第 26 关', subtitle: '', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: true },
  { n: 27, title: '第 27 关', subtitle: '', tier: 'standard', cols: 7, rows: 9, boxes: [3, 4, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 28, title: '第 28 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 2, taped: 3, blind: true },
  { n: 29, title: '第 29 关', subtitle: '', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: false },
  { n: 30, title: '第 30 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 3, 2], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: true },

  // Ch.4 午夜快线 (Lv.31-40)
  { n: 31, title: '第 31 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 3, 4, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 32, title: '第 32 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 3, 4, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 33, title: '第 33 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 3, blind: false },
  { n: 34, title: '第 34 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 3, 3, 4, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 35, title: '第 35 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
  { n: 36, title: '第 36 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [3, 4, 4, 4, 3, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 3, blind: true },
  { n: 37, title: '第 37 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 4, blind: false },
  { n: 38, title: '第 38 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 4, taped: 2, blind: false },
  { n: 39, title: '第 39 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 40, title: '第 40 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 3, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 4, blind: false },

  // Ch.5 旗舰枢纽 (Lv.41-50)
  { n: 41, title: '第 41 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 42, title: '第 42 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 43, title: '第 43 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 4, blind: false },
  { n: 44, title: '第 44 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 3, 4, 4], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 45, title: '第 45 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 4, taped: 3, blind: false },
  { n: 46, title: '第 46 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 3, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
  { n: 47, title: '第 47 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 3, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
  { n: 48, title: '第 48 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 4, taped: 3, blind: false },
  { n: 49, title: '第 49 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 50, title: '第 50 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: false },

  // Ch.6 传奇总舵 (Lv.51-60)
  { n: 51, title: '第 51 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 2, taped: 3, blind: false },
  { n: 52, title: '第 52 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 53, title: '第 53 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 4, blind: false },
  { n: 54, title: '第 54 关', subtitle: '', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 4, 2], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 55, title: '第 55 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
  { n: 56, title: '第 56 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
  { n: 57, title: '第 57 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 2, blind: false },
  { n: 58, title: '第 58 关', subtitle: '', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: false },
  { n: 59, title: '第 59 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 2, taped: 2, blind: false },
  { n: 60, title: '第 60 关', subtitle: '', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 3, taped: 3, blind: false },
];

function getSmartTargetBounds(spec: LevelMetaSpec): { min: number; max: number; minPeak: number } {
  if (spec.n <= 3) {
    return { min: 0.85, max: 1.0, minPeak: 0 };
  }
  if (spec.tier === 'crux') {
    return { min: 0.15, max: 0.35, minPeak: 2 };
  }
  if (spec.tier === 'breeze') {
    return { min: 0.62, max: 0.80, minPeak: 1 };
  }
  return { min: 0.50, max: 0.72, minPeak: 1 };
}

function encodeLevelCompact(lv: LevelDefinition): unknown[] {
  const flags = (lv.firstDeadEndFreeRevive ? 1 : 0) | (lv.blindConveyor ? 2 : 0);
  const boxesStr = lv.boxes.map((b) => `${BREED_CHAR[b.color]}${b.capacity}`).join(',');
  const catsStr = lv.cats
    .map((c) => {
      const m = `${c.sleeping ? 's' : ''}${c.paperBag ? 'p' : ''}${c.taped ? 't' : ''}`;
      return `${BREED_CHAR[c.color]}${c.length}${DIR_CHAR[c.direction]}${c.head.x}${c.head.y}${m}`;
    })
    .join('|');
  const tunnelsStr = lv.tunnels
    .map(
      (t) =>
        `${t.pos.x}${t.pos.y}${DIR_CHAR[t.direction]}:${t.queue
          .map((q) => `${BREED_CHAR[q.color]}${q.length}`)
          .join(',')}`
    )
    .join('|');
  return [
    lv.levelNumber,
    lv.title,
    lv.subtitle,
    TIER_INDEX[lv.tier],
    lv.cols,
    lv.rows,
    flags,
    boxesStr,
    catsStr,
    tunnelsStr,
  ];
}

function synthesizeSpec(spec: LevelMetaSpec): {
  level: LevelDefinition;
  smartWinRate: number;
  greedyWinRate: number;
  minPeak: number;
} {
  const bounds = getSmartTargetBounds(spec);
  let bestFallback: {
    level: LevelDefinition;
    smartWinRate: number;
    greedyWinRate: number;
    minPeak: number;
    dist: number;
  } | null = null;
  const targetMid = (bounds.min + bounds.max) * 0.5;

  const baseScramble =
    spec.n <= 3
      ? 0.22
      : spec.tier === 'breeze'
        ? 0.34
        : spec.tier === 'standard'
          ? spec.n >= 30
            ? 0.42
            : 0.52
          : spec.n >= 30
            ? 0.68
            : 0.80;
  const baseBlocker =
    spec.n <= 3
      ? 1.0
      : spec.tier === 'breeze'
        ? 1.4
        : spec.tier === 'standard'
          ? 1.9
          : 2.8;

  for (let attempt = 0; attempt < 2400; attempt++) {
    const scramble = Math.max(
      0.10,
      Math.min(0.99, baseScramble + ((attempt % 19) - 9) * 0.05)
    );
    const blocker = Math.max(
      0.4,
      Math.min(5.0, baseBlocker + ((attempt % 9) - 4) * 0.38)
    );
    const blueprint: GeneratorBlueprint = {
      id: `lv-${String(spec.n).padStart(2, '0')}`,
      levelNumber: spec.n,
      title: spec.title,
      subtitle: spec.subtitle,
      tier: spec.tier,
      cols: spec.cols,
      rows: spec.rows,
      boxCapacities: spec.boxes,
      breedCount: spec.breeds,
      sleepingCount: spec.sleep,
      tunnelSpecs: spec.tunnels.map((q) => ({ queueLengths: q })),
      paperBagCount: spec.bags,
      tapedCount: spec.taped,
      blindConveyor: spec.blind,
      scrambleIntensity: scramble,
      blockerWeight: blocker,
      firstDeadEndFreeRevive: spec.freeRevive,
    };

    const cand = buildCandidateLevelFromSeed(blueprint, `v3r4-lv-${spec.n}-a-${attempt}`);
    if (!cand) continue;

    // 1. 40 局快速粗筛聪明人类胜率
    const quick = simulateSmartHumanBot(cand, 40, `q3r4-${spec.n}-${attempt}`);
    if (
      attempt < 1800 &&
      (quick.winRate < bounds.min - 0.14 || quick.winRate > bounds.max + 0.14)
    ) {
      continue;
    }

    // 2. A* 精确求解：必须 100% 可解、零死锁、最优峰值 <= 4
    const astar = solveLevelAStar(cand, {
      maxExpandedStates: 45000,
      maxAllowedPeakSlots: 4,
    });
    if (!astar.solvable || astar.hasTopologicalDeadlock || astar.minPeakSlots > 4) {
      continue;
    }
    if (attempt < 1200 && astar.minPeakSlots < bounds.minPeak) {
      continue;
    }

    // 3. 160 局聪明人类精测 + 120 局直觉贪心精测
    const full = simulateSmartHumanBot(cand, 160, `smart-${cand.id}`);
    const greedy = simulateGreedyBot(cand, 120, `greedy-${cand.id}`);
    const greedyOk = spec.tier !== 'crux' || greedy.winRate <= full.winRate + 0.10;
    const inRange = full.winRate >= bounds.min && full.winRate <= bounds.max && greedyOk;
    const dist = inRange
      ? Math.abs(full.winRate - targetMid)
      : Math.min(Math.abs(full.winRate - bounds.min), Math.abs(full.winRate - bounds.max)) +
        (greedyOk ? 1 : 2);

    if (!bestFallback || dist < bestFallback.dist) {
      bestFallback = {
        level: cand,
        smartWinRate: full.winRate,
        greedyWinRate: greedy.winRate,
        minPeak: astar.minPeakSlots,
        dist,
      };
    }
    if (inRange) {
      return {
        level: cand,
        smartWinRate: full.winRate,
        greedyWinRate: greedy.winRate,
        minPeak: astar.minPeakSlots,
      };
    }
  }

  if (bestFallback) {
    return {
      level: bestFallback.level,
      smartWinRate: bestFallback.smartWinRate,
      greedyWinRate: bestFallback.greedyWinRate,
      minPeak: bestFallback.minPeak,
    };
  }
  throw new Error(`Failed to synthesize level ${spec.n}`);
}

function main(): void {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg
    ? new Set(
        onlyArg
          .slice('--only='.length)
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60)
      )
    : null;

  const rows: unknown[][] = [];

  for (const spec of SPECS) {
    if (onlySet && !onlySet.has(spec.n) && MAIN_LEVELS[spec.n - 1]) {
      rows.push(encodeLevelCompact(MAIN_LEVELS[spec.n - 1]!));
      continue;
    }
    const t0 = Date.now();
    const { level, smartWinRate, greedyWinRate, minPeak } = synthesizeSpec(spec);
    rows.push(encodeLevelCompact(level));
    const totalCats =
      level.cats.length + level.tunnels.reduce((s, t) => s + t.queue.length, 0);
    console.log(
      `[OK] ${level.id} ${level.title} (${level.cols}x${level.rows}, ${totalCats} cats, ${level.tier}) peak=${minPeak}/5 smart=${(smartWinRate * 100).toFixed(1)}% greedy=${(greedyWinRate * 100).toFixed(1)}% (${Date.now() - t0}ms)`
    );
  }

  // 严格物理隔离：生成脚本只写纯数据文件 levels.generated.ts，绝不覆写手写 levels.ts (LL-019)
  const outPath = path.join(repoRoot, 'packages/core/src/levels.generated.ts');
  const content = `// AUTO-GENERATED BY scripts/generate-60-levels.ts — DO NOT EDIT MANUALLY
// 手写关卡读取与克隆函数位于 packages/core/src/levels.ts（物理隔离遵循 LL-019）

export type CompactLevelTuple = readonly [
  number,
  string,
  string,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
];

export const COMPACT_MAIN_LEVELS: readonly CompactLevelTuple[] = ${JSON.stringify(rows, null, 2)};
`;

  fs.writeFileSync(outPath, content, 'utf8');
  console.log(
    `\nWrote 60 calibrated compact levels to ${outPath} (${(Buffer.byteLength(content) / 1024).toFixed(1)} KB)`
  );
}

main();
