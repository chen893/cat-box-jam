import {
  cloneLevelDefinition,
  MAIN_LEVELS,
  simulateGreedyBot,
  simulateSmartHumanBot,
  solveLevelAStar,
  VERIFIED_DAILY_POOL,
  type LevelDefinition,
} from '@cat-box-jam/core';

const SMART_RUNS_PER_LEVEL = 160;
const GREEDY_RUNS_PER_LEVEL = 120;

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
  smartWinPct: string;
  greedyWinPct: string;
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

function verifySingleLevel(level: LevelDefinition, isDaily: boolean): VerificationRow {
  const astar = solveLevelAStar(level, {
    maxExpandedStates: 45000,
    maxAllowedPeakSlots: 4,
  });
  const smart = simulateSmartHumanBot(level, SMART_RUNS_PER_LEVEL, `smart-${level.id}`);
  const greedy = simulateGreedyBot(level, GREEDY_RUNS_PER_LEVEL, `greedy-${level.id}`);

  const reasons: string[] = [];
  if (!astar.solvable) reasons.push('A* 判定无解');
  if (astar.hasTopologicalDeadlock) reasons.push('存在拓扑死锁');
  if (astar.minPeakSlots > 4) {
    reasons.push(`最优峰值占垫 ${astar.minPeakSlots} > 4`);
  }
  if (smart.wins === 0) {
    reasons.push('0% 暗改死关');
  }

  if (!isDaily) {
    // 严格全 60 关分档胜率强断言（LL-020 防放水）：
    // Lv.1–3 >= 85%；普通关 50%–80%；卡点加急关 15%–35%
    if (level.levelNumber >= 1 && level.levelNumber <= 3) {
      if (smart.winRate < 0.85) {
        reasons.push(`新手关 Lv.${level.levelNumber} 聪明人类胜率 ${(smart.winRate * 100).toFixed(1)}% < 85%`);
      }
      if (greedy.winRate < 0.55) {
        reasons.push(`新手关 Lv.${level.levelNumber} 贪心直觉胜率 ${(greedy.winRate * 100).toFixed(1)}% < 55%`);
      }
    } else if (level.tier === 'crux') {
      if (smart.winRate < 0.15 || smart.winRate > 0.35) {
        reasons.push(
          `加急卡点关胜率 ${(smart.winRate * 100).toFixed(1)}% 偏离 [15%, 35%]`
        );
      }
      if (greedy.winRate > smart.winRate + 0.12) {
        reasons.push(
          `加急关策略失衡：贪心 ${(greedy.winRate * 100).toFixed(1)}% > 聪明 ${(smart.winRate * 100).toFixed(1)}%`
        );
      }
    } else {
      if (smart.winRate < 0.50 || smart.winRate > 0.80) {
        reasons.push(
          `普通关胜率 ${(smart.winRate * 100).toFixed(1)}% 偏离 [50%, 80%]`
        );
      }
    }
  } else {
    if (smart.winRate < 0.08) {
      reasons.push(`每日残局过难 ${(smart.winRate * 100).toFixed(1)}% < 8%`);
    }
  }

  const totalCats =
    level.cats.length + level.tunnels.reduce((s, t) => s + t.queue.length, 0);
  const tierLabel = isDaily
    ? '每日残局'
    : level.tier === 'breeze'
      ? '爽关'
      : level.tier === 'standard'
        ? '标准关'
        : '加急关';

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
    smartWinPct: `${(smart.winRate * 100).toFixed(1)}%`,
    greedyWinPct: `${(greedy.winRate * 100).toFixed(1)}%`,
    passed: reasons.length === 0,
    failReason: reasons.join('; '),
  };
}

function main(): void {
  console.log('===========================================================================================');
  console.log(' 《猫猫钻纸箱》60 关 + 12 每日题池全量双 Bot 强门禁验关 (A* + SmartHumanBot + GreedyBot)');
  console.log('===========================================================================================\n');

  if (MAIN_LEVELS.length !== 60) {
    throw new Error(`Expected 60 main levels, got ${MAIN_LEVELS.length}`);
  }
  if (VERIFIED_DAILY_POOL.length < 12) {
    throw new Error(`Expected >= 12 daily pool levels, got ${VERIFIED_DAILY_POOL.length}`);
  }

  const rows: VerificationRow[] = [];
  let failedCount = 0;

  for (let i = 0; i < MAIN_LEVELS.length; i++) {
    const level = cloneLevelDefinition(MAIN_LEVELS[i]!);
    const row = verifySingleLevel(level, false);
    rows.push(row);
    if (!row.passed) failedCount += 1;
  }

  for (let i = 0; i < VERIFIED_DAILY_POOL.length; i++) {
    const entry = VERIFIED_DAILY_POOL[i]!;
    const daily = cloneLevelDefinition(entry.level);
    daily.id = `daily-${entry.seed}`;
    daily.title = `每日残局 · ${entry.seed}`;
    const row = verifySingleLevel(daily, true);
    rows.push(row);
    if (!row.passed) failedCount += 1;
  }

  console.log(
    '| 关卡 ID | 标题 | 网格 | 猫数 | 机关配置 | 梯度 | A*可解 | 峰垫 | 聪明Bot | 贪心Bot | 结论 |'
  );
  console.log(
    '| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |'
  );

  for (const r of rows) {
    const verdict = r.passed ? 'PASS' : `FAIL (${r.failReason})`;
    console.log(
      `| ${r.id} | ${r.title} | ${r.grid} | ${r.totalCats} | ${r.mechanics} | ${r.tierLabel} | ${
        r.solvable ? 'YES' : 'NO'
      } | ${r.minPeakSlots}/5 | ${r.smartWinPct} | ${r.greedyWinPct} | ${verdict} |`
    );
  }

  console.log('\n-------------------------------------------------------------------------------------------');
  console.log(
    `总计验证：${rows.length} 关（60 主线 + ${VERIFIED_DAILY_POOL.length} 每日题池） | 通过：${
      rows.length - failedCount
    } | 失败：${failedCount}`
  );
  console.log('-------------------------------------------------------------------------------------------');

  if (failedCount > 0) {
    throw new Error(`关卡验关失败：共 ${failedCount} 关未达标`);
  }
}

main();
