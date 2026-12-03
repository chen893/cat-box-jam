import {
  checkForwardRayBlock,
  createGameState,
  findMatchingDockIndex,
  openCandidateBox,
  tapCat,
} from '../packages/core/src/engine.ts';
import type { BoardCat, CatBreedId, GameState, LevelDefinition } from '../packages/core/src/types.ts';

type GreedyPolicy = 'most_available' | 'small_first' | 'most_unblock';
type GreedyOutcome = 'win' | 'loss' | 'mixed' | 'unknown';

function byScreenPosition(a: BoardCat, b: BoardCat): number {
  return a.head.y - b.head.y || a.head.x - b.head.x;
}

// Every policy taps available cats in visible reading order, including after a timid cat turns.
function packAvailable(start: GameState, color?: CatBreedId): GameState {
  let state = start;
  while (state.status === 'playing') {
    const cat = state.cats
      .filter((c) => (color === undefined || c.color === color) && findMatchingDockIndex(state, c.color) >= 0)
      .sort(byScreenPosition)
      .find((c) => checkForwardRayBlock(state, c).clear);
    if (!cat) break;
    state = tapCat(state, cat.id).state;
  }
  return state;
}

interface BoxChoice {
  opened: GameState;
  capacity: number;
  packed: number;
  newlyFree: number;
}

function compareChoices(a: BoxChoice, b: BoxChoice, policy: GreedyPolicy): number {
  switch (policy) {
    case 'most_available':
      return b.packed - a.packed || b.capacity - a.capacity;
    case 'small_first':
      return Number(b.packed > 0) - Number(a.packed > 0) || a.capacity - b.capacity || b.packed - a.packed;
    case 'most_unblock':
      return b.newlyFree - a.newlyFree || b.packed - a.packed;
  }
}

function preferredBoxes(state: GameState, policy: GreedyPolicy): BoxChoice[] {
  const blocked = state.cats.filter((cat) => !checkForwardRayBlock(state, cat).clear);
  const blockedIds = new Set(blocked.map((cat) => cat.id));

  const choices = state.candidates.map((box, index) => {
    const opened = openCandidateBox(state, index).state;
    const projected = packAvailable(opened, box.color);
    // A blocked cat that was packed during the projection also had its exit cleared.
    const stillBlocked = projected.cats.filter((cat) => blockedIds.has(cat.id) && !checkForwardRayBlock(projected, cat).clear);
    return {
      opened,
      capacity: box.capacity,
      packed: state.cats.length - projected.cats.length,
      newlyFree: blockedIds.size - stillBlocked.length,
    };
  });
  choices.sort((a, b) => compareChoices(a, b, policy));
  return choices.filter((choice) => compareChoices(choice, choices[0]!, policy) === 0);
}

function decisionKey(state: GameState): string {
  // Fixed cat footprints and a fixed reserve queue belong to this level.
  return JSON.stringify([
    state.cats.slice().sort(byScreenPosition).map((c) => [c.head.x, c.head.y, c.direction]),
    state.docks.map((b) => [b.color, b.capacity, b.filled]),
    state.candidates.map((b) => [b.color, b.capacity]),
    state.reserve.length,
  ]);
}

function policyOutcome(initial: GameState, policy: GreedyPolicy, maxDecisionStates: number): GreedyOutcome {
  const pending = [initial];
  const seen = new Set<string>();
  let won = false;
  let lost = false;
  let truncated = false;

  while (pending.length) {
    const state = packAvailable(pending.pop()!);
    if (state.status === 'won') won = true;
    else if (state.status === 'lost') lost = true;
    else {
      const key = decisionKey(state);
      if (seen.has(key)) continue;
      if (seen.size >= maxDecisionStates) {
        truncated = true;
        continue;
      }
      seen.add(key);
      for (const choice of preferredBoxes(state, policy)) pending.push(choice.opened);
    }
    if (won && lost) return 'mixed';
  }
  if (truncated) return 'unknown';
  return won ? 'win' : 'loss';
}

export function evaluateGreedyDiagnostics(
  level: LevelDefinition,
  maxDecisionStates = 8000,
): Record<GreedyPolicy, GreedyOutcome> {
  const initial = createGameState(level);
  return {
    most_available: policyOutcome(initial, 'most_available', maxDecisionStates),
    small_first: policyOutcome(initial, 'small_first', maxDecisionStates),
    most_unblock: policyOutcome(initial, 'most_unblock', maxDecisionStates),
  };
}
