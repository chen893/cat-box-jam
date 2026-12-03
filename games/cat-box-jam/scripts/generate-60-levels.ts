import { writeFileSync } from 'node:fs';
import { createRng } from '../packages/core/src/rng.ts';
import type { LevelDefinition } from '../packages/core/src/types.ts';
import { buildBoard } from './generate-board.ts';
import {
  compactLevel,
  DAILY_LEVEL_PLANS,
  dependencyFingerprint,
  geometryFingerprint,
  MAIN_LEVEL_PLANS,
  type LevelPlan,
} from './level-design.ts';
import { assessLevel } from './level-acceptance.ts';
import { ONBOARDING_LEVELS } from './onboarding-levels.ts';

const usedGeometry = new Set<string>();
const usedDependencies = new Set<string>();

function selectLevel(number: number, plan: LevelPlan, seed: string, tutorial?: LevelDefinition): LevelDefinition {
  const rng = createRng(seed);
  const limit = tutorial ? 1 : 24000;
  for (let attempt = 1; attempt <= limit; attempt++) {
    const board = tutorial ?? buildBoard(number, plan, rng);
    if (!board) continue;
    const shape = geometryFingerprint(board);
    const links = dependencyFingerprint(board);
    if (usedGeometry.has(shape) || usedDependencies.has(links)) continue;

    const assessment = assessLevel(board, plan);
    if (assessment.reasons.length) {
      if (tutorial) throw new Error(`${seed} 教学验关失败：${assessment.reasons.join('，')}`);
      continue;
    }
    usedGeometry.add(shape);
    usedDependencies.add(links);
    console.log(`${seed} | ${plan.intent} | ${assessment.detail} | 尝试 ${attempt}`);
    return board;
  }
  throw new Error(`未生成符合设计的关卡：${seed}`);
}

const mainLevels = MAIN_LEVEL_PLANS.map((plan, index) =>
  selectLevel(index + 1, plan, `main-${index + 1}`, ONBOARDING_LEVELS[index])
);
const dailyLevels = DAILY_LEVEL_PLANS.map((plan, index) =>
  selectLevel(0, plan, `daily-pool-${index + 1}`)
);

const compactType = `export type CompactLevelTuple = readonly [
  levelNumber: number,
  tierIdx: number,
  cols: number,
  rows: number,
  flags: number,
  boxes: string,
  cats: string,
];`;
const header = '// 由 scripts/generate-60-levels.ts 自动生成。\n';
const main = `${header}${compactType}

export const COMPACT_MAIN_LEVELS: readonly CompactLevelTuple[] = [
${mainLevels.map((level) => compactLevel(level)).join('\n')}
];
`;
const daily = `${header}import type { CompactLevelTuple } from './levels.generated.ts';

export const COMPACT_DAILY_LEVELS: readonly CompactLevelTuple[] = [
${dailyLevels.map((level, index) => compactLevel(level, index + 1)).join('\n')}
];
`;

writeFileSync(new URL('../packages/core/src/levels.generated.ts', import.meta.url), main);
writeFileSync(new URL('../packages/core/src/daily-pool.generated.ts', import.meta.url), daily);
