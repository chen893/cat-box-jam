import { getCatCells, isCellInBounds } from '../packages/core/src/engine.ts';
import { solveLevelHonest } from '../packages/core/src/solver.ts';
import { ALL_BREEDS, type LevelDefinition } from '../packages/core/src/types.ts';
import { checkPuzzleIntent } from './decision-evidence.ts';
import { countBlockedCats, hasBalancedBlocking, type LevelPlan } from './level-design.ts';
import { hasRightmostBoxRescue, inBoardOrder, replaySolution } from './level-replay.ts';

function checkGeometryAndBalance(level: LevelDefinition): string | null {
  const occupied = new Set<string>();
  const catCounts: Record<string, number> = {};
  const boxCounts: Record<string, number> = {};

  for (const cat of level.cats) {
    catCounts[cat.color] = (catCounts[cat.color] ?? 0) + 1;
    for (const p of getCatCells(cat)) {
      if (!isCellInBounds(level.cols, level.rows, p)) {
        return `猫 ${cat.id} 越界 (${p.x},${p.y})`;
      }
      const k = `${p.x},${p.y}`;
      if (occupied.has(k)) return `网格重叠 (${p.x},${p.y})`;
      occupied.add(k);
    }
  }
  for (const b of level.boxes) {
    boxCounts[b.color] = (boxCounts[b.color] ?? 0) + b.capacity;
  }
  for (const breed of ALL_BREEDS) {
    if ((catCounts[breed] ?? 0) !== (boxCounts[breed] ?? 0)) {
      return `${breed} 供需不平 (猫=${catCounts[breed] ?? 0}, 箱=${boxCounts[breed] ?? 0})`;
    }
  }
  return null;
}

export function assessLevel(input: LevelDefinition, plan: LevelPlan) {
  const level = inBoardOrder(input);
  const reasons: string[] = [];
  const geometryError = checkGeometryAndBalance(level);
  if (geometryError) reasons.push(geometryError);
  if (new Set(level.cats.map(cat => cat.id)).size !== level.cats.length ||
      new Set(level.boxes.map(box => box.id)).size !== level.boxes.length) {
    reasons.push('猫或箱子的 ID 重复');
  }
  if (level.levelNumber === 0 || level.levelNumber > 3) {
    const blocked = countBlockedCats(level);
    if (!hasBalancedBlocking(level.cats.length, blocked)) reasons.push(`初始阻挡数 ${blocked} 超出设计范围`);
  }
  if (level.tier !== plan.tier) reasons.push(`预期难度 ${plan.tier}`);
  if (level.boxes.length !== plan.boxes) reasons.push(`预期 ${plan.boxes} 箱`);
  if (level.boxes.filter(box => box.capacity === 4).length !== plan.largeBoxes) reasons.push(`预期 ${plan.largeBoxes} 个大箱`);
  if (level.cats.filter(cat => cat.timid).length !== plan.timidCats) reasons.push(`预期 ${plan.timidCats} 只胆小猫`);
  if (reasons.length) return { reasons, detail: '' };

  const route = solveLevelHonest(level, { maxExpandedStates: 8000 });
  if (route.verdict !== 'solvable') {
    return { reasons: [`初始盘面 ${route.verdict}`], detail: '' };
  }
  if (!replaySolution(level, route.winningMoves)) reasons.push('通关路线引擎回放失败');
  if (level.levelNumber === 4 && (!level.firstDeadEndFreeRevive || !hasRightmostBoxRescue(level))) {
    reasons.push('首次限免扩台无法从教学陷阱恢复');
  }
  const evidence = checkPuzzleIntent(level, plan.intent);
  if (!evidence.passed) reasons.push(`${plan.intent} ${evidence.detail}`);
  return { reasons, detail: evidence.detail };
}
