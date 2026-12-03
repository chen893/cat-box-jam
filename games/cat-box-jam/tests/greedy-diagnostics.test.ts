import { describe, expect, it } from 'vitest';
import { MAIN_LEVELS, VERIFIED_DAILY_POOL } from '../packages/core/src/levels.ts';
import type { CatBreedId, Direction, LevelDefinition } from '../packages/core/src/types.ts';
import { evaluateGreedyDiagnostics } from '../scripts/greedy-diagnostics.ts';

function board(
  cats: [CatBreedId, number, number, Direction][],
  boxes: CatBreedId[],
): LevelDefinition {
  return {
    id: 'greedy-fixture', title: '贪心反例', tier: 'standard', levelNumber: 0, cols: 6, rows: 6,
    cats: cats.map(([color, x, y, direction], i) => ({ id: String(i), head: { x, y }, color, direction, length: 2 })),
    boxes: boxes.map((color, i) => ({ id: String(i), color, capacity: 2 })),
  };
}

const tiedBoxes = board([
  ['cow', 0, 0, 'left'], ['cow', 5, 0, 'right'], ['cow', 3, 2, 'right'],
  ['orange', 4, 2, 'down'], ['siamese', 5, 2, 'up'], ['siamese', 4, 4, 'down'],
  ['cow', 1, 5, 'down'], ['orange', 5, 5, 'right'],
], ['orange', 'cow', 'siamese', 'cow']);

describe('离线贪心诊断', () => {
  it('最高分同分箱有胜有败时返回 mixed', () => {
    expect(evaluateGreedyDiagnostics(tiedBoxes).most_available).toBe('mixed');
  });

  it('解堵按原先受阻的猫计数，优先移走挡路猫', () => {
    const unblock = board([
      ['orange', 1, 0, 'right'], ['siamese', 0, 1, 'up'], ['siamese', 0, 3, 'left'],
      ['orange', 0, 4, 'up'], ['orange', 1, 5, 'left'], ['orange', 3, 5, 'left'],
    ], ['siamese', 'orange', 'orange']);
    expect(evaluateGreedyDiagnostics(unblock).most_unblock).toBe('win');
  });

  it('用尽预算且未证明结果时返回 unknown', () => {
    expect(evaluateGreedyDiagnostics(tiedBoxes, 1).most_available).toBe('unknown');
  });

  it('全部题目重排猫数组、重命名猫和箱后，各策略的诊断稳定', () => {
    for (const level of [...MAIN_LEVELS, ...VERIFIED_DAILY_POOL]) {
      const renamed: LevelDefinition = {
        ...level,
        cats: level.cats.slice().reverse().map((cat, i) => ({ ...cat, id: `relabel-cat-${i}` })),
        boxes: level.boxes.map((box, i) => ({ ...box, id: `relabel-box-${i}` })),
      };
      expect(evaluateGreedyDiagnostics(renamed), level.id).toEqual(evaluateGreedyDiagnostics(level));
    }
  });
});
