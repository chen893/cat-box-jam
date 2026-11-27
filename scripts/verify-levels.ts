import { getTierWinRateBounds } from '../src/core/generator.ts';
import { getDailyLevel, MAIN_LEVELS } from '../src/core/levels.ts';
import { simulateGreedyBot, solveLevelAStar } from '../src/core/solver.ts';
import type { LevelDefinition } from '../src/core/types.ts';

const GREEDY_RUNS_PER_LEVEL = 320;
const DAILY_SEEDS = ['2026-11-26', '2026-11-27', '2026-11-28'] as const;

interface VerificationRow {
  id: string;
  title: string;
  grid: string;
  mechanics: string;
  tierLabel: string;
  solvable: boolean;
  deadlock: boolean;
  minPeakSlots: number;
  optMoves: number;
  winRatePct: string;
  winsText: string;
  lossRemPct: string;
  passed: boolean;
  failReason?: string;
}

function describeMechanics(level: LevelDefinition): string {
  const tags: string[] = [];
  const sleepCount = level.cats.filter((c) => c.sleeping).length;
  const tunnelCount = level.tunnels.length;
  const bagCount = level.cats.filter((c) => c.paperBag).length;
  if (sleepCount > 0) tags.push(`睡猫×${sleepCount}`);
  if (tunnelCount > 0) {
    const qSum = level.tunnels.reduce((s, t) => s + t.queue.length, 0);
    tags.push(`隧道×${tunnelCount}(藏${qSum})`);
  }
  if (bagCount > 0) tags.push(`纸袋×${bagCount}`);
  if (level.firstDeadEndFreeRevive) tags.push('首死限免');
  return tags.length > 0 ? tags.join('+') : '基础博弈';
}

function verifySingleLevel(level: LevelDefinition): VerificationRow {
  const astar = solveLevelAStar(level, {
    maxExpandedStates: 35000,
    maxAllowedPeakSlots: 4,
  });
  const greedy = simulateGreedyBot(level, GREEDY_RUNS_PER_LEVEL);
  const bounds = getTierWinRateBounds(level.tier);

  const reasons: string[] = [];
  if (!astar.solvable) reasons.push('A* 判定无解');
  if (astar.hasTopologicalDeadlock) reasons.push('存在拓扑死锁');
  if (astar.minPeakSlots > 4) {
    reasons.push(`最优峰值占垫 ${astar.minPeakSlots} > 4`);
  }
  if (greedy.wins === 0) {
    reasons.push('0% 暗改死关');
  }
  if (greedy.winRate < bounds.min || greedy.winRate > bounds.max) {
    reasons.push(
      `贪心胜率 ${(greedy.winRate * 100).toFixed(1)}% 超出目标区间 ${(
        bounds.min * 100
      ).toFixed(0)}%-${(bounds.max * 100).toFixed(0)}%`
    );
  }

  return {
    id: level.id,
    title: level.title,
    grid: `${level.cols}×${level.rows}`,
    mechanics: describeMechanics(level),
    tierLabel: bounds.label,
    solvable: astar.solvable,
    deadlock: astar.hasTopologicalDeadlock,
    minPeakSlots: astar.minPeakSlots,
    optMoves: astar.winningMoves.length,
    winRatePct: `${(greedy.winRate * 100).toFixed(1)}%`,
    winsText: `${greedy.wins}/${greedy.runs}`,
    lossRemPct: `${(greedy.avgRemainingCatsRatioOnLoss * 100).toFixed(1)}%`,
    passed: reasons.length === 0,
    failReason: reasons.join('; '),
  };
}

function main(): void {
  console.log('================================================================================');
  console.log(' 《猫猫钻纸箱》无头双 Bot 验关系统 (A* 精确求解器 + 拟人贪心 Bot × 320 局/关)');
  console.log('================================================================================\n');

  if (MAIN_LEVELS.length !== 20) {
    throw new Error(`Expected 20 main levels, got ${MAIN_LEVELS.length}`);
  }

  const allLevels: LevelDefinition[] = [
    ...MAIN_LEVELS.map((l) => structuredClone(l)),
    ...DAILY_SEEDS.map((seed) => getDailyLevel(seed)),
  ];

  const rows: VerificationRow[] = [];
  let failedCount = 0;

  for (const level of allLevels) {
    const row = verifySingleLevel(level);
    rows.push(row);
    if (!row.passed) failedCount += 1;
  }

  console.log(
    '| 关卡 ID | 标题 | 网格 | 机关配置 | 目标梯度 | A*可解 | 零死锁 | 最优峰垫 | 最优步数 | 贪心胜率 (胜/总) | 死局剩余猫比例 | 结论 |'
  );
  console.log(
    '| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |'
  );

  for (const r of rows) {
    console.log(
      `| ${r.id} | ${r.title} | ${r.grid} | ${r.mechanics} | ${r.tierLabel} | ${
        r.solvable ? 'YES' : 'NO'
      } | ${!r.deadlock ? 'YES' : 'NO'} | ${r.minPeakSlots}/5 | ${r.optMoves} | ${
        r.winRatePct
      } (${r.winsText}) | ${r.lossRemPct} | ${r.passed ? 'PASS' : `FAIL (${r.failReason})`} |`
    );
  }

  console.log('\n--------------------------------------------------------------------------------');
  console.log(
    `汇总：共校验 ${rows.length} 个关卡（20 主线关 + ${DAILY_SEEDS.length} 每日残局种子），通过 ${
      rows.length - failedCount
    }/${rows.length}`
  );
  console.log('--------------------------------------------------------------------------------');

  if (failedCount > 0) {
    throw new Error(`Dual-Bot level verification failed on ${failedCount} level(s)!`);
  }
}

main();
