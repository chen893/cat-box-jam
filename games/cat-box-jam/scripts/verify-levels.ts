import {
  getDailyLevel,
  MAIN_LEVELS,
  simulateSmartHumanBot,
  solveLevelAStar,
  type LevelDefinition,
} from '@cat-box-jam/core';

const SMART_RUNS_PER_LEVEL = 160;
const DAILY_SEEDS = ['2026-11-26', '2026-11-27', '2026-11-28'] as const;

interface VerificationRow {
  id: string;
  title: string;
  grid: string;
  totalCats: number;
  mechanics: string;
  tierLabel: string;
  solvable: boolean;
  deadlock: boolean;
  minPeakSlots: number;
  optMoves: number;
  winRatePct: string;
  winsText: string;
  passed: boolean;
  failReason?: string;
}

function describeMechanics(level: LevelDefinition): string {
  const tags: string[] = [];
  const sleepCount = level.cats.filter((c) => c.sleeping).length;
  const tunnelCount = level.tunnels.length;
  const bagCount = level.cats.filter((c) => c.paperBag).length;
  const tapedCount = level.cats.filter((c) => c.taped).length;
  if (sleepCount > 0) tags.push(`睡×${sleepCount}`);
  if (tunnelCount > 0) {
    const qSum = level.tunnels.reduce((s, t) => s + t.queue.length, 0);
    tags.push(`洞×${tunnelCount}(${qSum})`);
  }
  if (bagCount > 0) tags.push(`袋×${bagCount}`);
  if (tapedCount > 0) tags.push(`胶×${tapedCount}`);
  if (level.blindConveyor) tags.push('盲带');
  if (level.firstDeadEndFreeRevive) tags.push('限免');
  return tags.length > 0 ? tags.join('+') : '基础';
}

function verifySingleLevel(level: LevelDefinition): VerificationRow {
  const astar = solveLevelAStar(level, {
    maxExpandedStates: 45000,
    maxAllowedPeakSlots: 4,
  });
  const smart = simulateSmartHumanBot(level, SMART_RUNS_PER_LEVEL);

  const reasons: string[] = [];
  if (!astar.solvable) reasons.push('A* 判定无解');
  if (astar.hasTopologicalDeadlock) reasons.push('存在拓扑死锁');
  if (astar.minPeakSlots > 4) {
    reasons.push(`最优峰值占垫 ${astar.minPeakSlots} > 4`);
  }
  if (smart.wins === 0) {
    reasons.push('0% 暗改死关');
  }
  if (level.levelNumber > 0 && level.levelNumber <= 5 && level.tier === 'breeze' && smart.winRate < 0.65) {
    reasons.push(`新手爽关胜率偏低 ${(smart.winRate * 100).toFixed(1)}%`);
  }

  const totalCats =
    level.cats.length + level.tunnels.reduce((s, t) => s + t.queue.length, 0);
  const tierLabel =
    level.tier === 'breeze' ? '爽关' : level.tier === 'standard' ? '标准关' : '卡点关';

  return {
    id: level.id,
    title: level.title,
    grid: `${level.cols}×${level.rows}`,
    totalCats,
    mechanics: describeMechanics(level),
    tierLabel,
    solvable: astar.solvable,
    deadlock: astar.hasTopologicalDeadlock,
    minPeakSlots: astar.minPeakSlots,
    optMoves: astar.winningMoves.length,
    winRatePct: `${(smart.winRate * 100).toFixed(1)}%`,
    winsText: `${smart.wins}/${smart.runs}`,
    passed: reasons.length === 0,
    failReason: reasons.join('; '),
  };
}

function main(): void {
  console.log('================================================================================');
  console.log(' 《猫猫钻纸箱》60 关无头双 Bot 验关系统 (A* 精确求解器 + 聪明人类前瞻 Bot × 160 局/关)');
  console.log('================================================================================\n');

  if (MAIN_LEVELS.length !== 60) {
    throw new Error(`Expected 60 main levels, got ${MAIN_LEVELS.length}`);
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
    '| 关卡 ID | 标题 | 网格 | 猫数 | 机关配置 | 梯度 | A*可解 | 零死锁 | 最优峰垫 | 聪明人类胜率 | 结论 |'
  );
  console.log(
    '| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |'
  );

  for (const r of rows) {
    console.log(
      `| ${r.id} | ${r.title} | ${r.grid} | ${r.totalCats} | ${r.mechanics} | ${r.tierLabel} | ${
        r.solvable ? 'YES' : 'NO'
      } | ${!r.deadlock ? 'YES' : 'NO'} | ${r.minPeakSlots}/5 | ${r.winRatePct} (${r.winsText}) | ${
        r.passed ? 'PASS' : `FAIL (${r.failReason})`
      } |`
    );
  }

  console.log('\n--------------------------------------------------------------------------------');
  console.log(
    `汇总：共校验 ${rows.length} 个关卡（60 主线关 + ${DAILY_SEEDS.length} 每日残局种子），通过 ${
      rows.length - failedCount
    }/${rows.length}`
  );
  console.log('--------------------------------------------------------------------------------');

  if (failedCount > 0) {
    throw new Error(`Dual-Bot level verification failed on ${failedCount} level(s)!`);
  }
}

main();
