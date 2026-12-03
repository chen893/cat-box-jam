import { createGameState, openCandidateBox, tapCat } from '../packages/core/src/engine.ts';
import { applyVerifiedExpandDockRevive, type SolverMove } from '../packages/core/src/solver.ts';
import type { LevelDefinition } from '../packages/core/src/types.ts';

export function inBoardOrder(level: LevelDefinition): LevelDefinition {
  return { ...level, cats: level.cats.slice().sort((a, b) => a.head.y - b.head.y || a.head.x - b.head.x) };
}

export function hasRightmostBoxRescue(level: LevelDefinition): boolean {
  let state = createGameState(level);
  for (let step = 0; state.status === 'playing' && step < 30; step++) {
    if (state.docks.length < state.maxDocks && state.candidates.length > 0) {
      state = openCandidateBox(state, state.candidates.length - 1).state;
      continue;
    }
    const moved = state.cats.map((cat) => tapCat(state, cat.id)).find((result) => result.changed);
    if (!moved) break;
    state = moved.state;
  }
  return state.status === 'lost' && applyVerifiedExpandDockRevive(state).changed;
}

export function replaySolution(level: LevelDefinition, route: readonly SolverMove[]): boolean {
  let state = createGameState(level);
  for (const move of route) {
    const next = move.type === 'box'
      ? openCandidateBox(state, move.candidateIndex)
      : tapCat(state, move.catId);
    if (!next.changed) return false;
    state = next.state;
  }
  return state.status === 'won';
}
