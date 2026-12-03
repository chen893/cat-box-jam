import { MAIN_LEVELS, VERIFIED_DAILY_POOL } from '../packages/core/src/levels.ts';
import { DAILY_LEVEL_PLANS, dependencyFingerprint, geometryFingerprint, MAIN_LEVEL_PLANS } from './level-design.ts';
import { assessLevel } from './level-acceptance.ts';
import { evaluateGreedyDiagnostics } from './greedy-diagnostics.ts';

const geometries = new Map<string, string>();
const dependencies = new Map<string, string>();
const pools = [
  { levels: MAIN_LEVELS, plans: MAIN_LEVEL_PLANS, daily: false },
  { levels: VERIFIED_DAILY_POOL, plans: DAILY_LEVEL_PLANS, daily: true },
];
let failures = 0;
let total = 0;
for (const { levels, plans, daily } of pools) {
  if (levels.length !== plans.length) throw new Error(`关卡与设计表长度不符：${levels.length}/${plans.length}`);
  for (const [index, level] of levels.entries()) {
    total++;
    const plan = plans[index]!;
    const assessment = assessLevel(level, plan);
    const reasons = assessment.reasons;
    const number = index + 1;
    const expectedId = daily ? `daily-pool-${number}` : `lv-${String(number).padStart(2, '0')}`;
    if (level.id !== expectedId || level.levelNumber !== (daily ? 0 : number)) reasons.push(`预期关卡编号 ${expectedId}`);
    for (const [key, seen] of [
      [geometryFingerprint(level), geometries],
      [dependencyFingerprint(level), dependencies],
    ] as const) {
      if (seen.has(key)) reasons.push(`与 ${seen.get(key)} 的布局或阻挡结构重复`);
      seen.set(key, level.id);
    }
    if (reasons.length) failures++;
    const diagnostics = evaluateGreedyDiagnostics(level);
    console.log(`${level.id}  ${plan.intent}  ${reasons.length ? 'FAIL ' + reasons.join('、') : 'PASS ' + assessment.detail}  [多/小/解 ${diagnostics.most_available}/${diagnostics.small_first}/${diagnostics.most_unblock}]`);
  }
}
console.log(`总计 ${total} 关，通过 ${total - failures}，失败 ${failures}。贪心结果仅作诊断。`);
if (failures) process.exitCode = 1;
