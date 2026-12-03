import { describe, expect, it } from 'vitest';
import { createGameState, openCandidateBox, tapCat } from '../packages/core/src/engine.ts';
import { solveStateHonest } from '../packages/core/src/solver.ts';
import type { BoardCat, CatBreedId, Direction, GameState } from '../packages/core/src/types.ts';
import { ONBOARDING_LEVELS } from '../scripts/onboarding-levels.ts';

function cat(id: string, color: CatBreedId, x: number, y: number, direction: Direction): BoardCat {
  return { id, color, head: { x, y }, direction, length: 2 };
}

function lastSeatBoard(): GameState {
  const state = createGameState({
    id: 'last-seat', levelNumber: 18, tier: 'standard', title: '同色猫争最后一席',
    cols: 7, rows: 7,
    cats: [
      cat('c4', 'calico', 6, 1, 'down'), cat('c6', 'orange', 1, 2, 'up'),
      cat('c7', 'void', 3, 2, 'down'), cat('c9', 'siamese', 2, 3, 'left'),
      cat('c10', 'orange', 6, 3, 'down'), cat('c12', 'siamese', 3, 4, 'left'),
      cat('c13', 'siamese', 6, 5, 'down'), cat('c15', 'siamese', 2, 6, 'down'),
      cat('c16', 'void', 3, 6, 'down'), cat('c17', 'siamese', 4, 6, 'down'),
    ],
    boxes: [
      { id: 'next-void', color: 'void', capacity: 2 },
      { id: 'next-orange', color: 'orange', capacity: 2 },
      { id: 'next-siamese', color: 'siamese', capacity: 4 },
    ],
  });
  state.docks = [
    { id: 'partial-calico', color: 'calico', capacity: 2, filled: 1 },
    { id: 'partial-siamese', color: 'siamese', capacity: 2, filled: 1 },
  ];
  return state;
}

describe('求解器保留所有会改变通关结果的动作', () => {
  it('旧第 18 关剩余箱位反例有可逐步重放的胜线', () => {
    const start = lastSeatBoard();
    for (const cats of [start.cats, start.cats.slice().reverse()]) {
      let state = { ...start, cats };
      const result = solveStateHonest(state);
      expect(result.verdict).toBe('solvable');
      for (const move of result.winningMoves) {
        const step = move.type === 'cat' ? tapCat(state, move.catId) : openCandidateBox(state, move.candidateIndex);
        expect(step.changed).toBe(true);
        state = step.state;
      }
      expect(state.status).toBe('won');
    }
  });

  it('小盘的每个可达局面与枚举全部合法点击的胜负相同', () => {
    const counts = { solvable: 0, unsolvable: 0 };
    for (const level of ONBOARDING_LEVELS.slice(0, 3)) {
      const wins = new Map<string, boolean>();
      function enumerate(state: GameState): boolean {
        const key = JSON.stringify([state.cats, state.candidates, state.reserve, state.docks, state.status]);
        const cached = wins.get(key);
        if (cached !== undefined) return cached;
        const actions = [
          ...state.cats.map(c => tapCat(state, c.id)),
          ...state.candidates.map((_, i) => openCandidateBox(state, i)),
        ];
        const descendants = actions.filter(action => action.changed).map(action => enumerate(action.state));
        const canWin = state.status === 'won' || descendants.includes(true);
        wins.set(key, canWin);
        const expected = canWin ? 'solvable' : 'unsolvable';
        expect(solveStateHonest(state).verdict, key).toBe(expected);
        counts[expected]++;
        return canWin;
      }
      expect(enumerate(createGameState(level))).toBe(true);
    }
    expect(counts.solvable).toBeGreaterThan(0);
    expect(counts.unsolvable).toBeGreaterThan(0);
  });

  it('可赢中局在预算耗尽时保留未知状态', () => {
    expect(solveStateHonest(lastSeatBoard(), { maxExpandedStates: 1 }).verdict).toBe('budget_exceeded');
  });
});
