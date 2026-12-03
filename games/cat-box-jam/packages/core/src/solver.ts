import {
  applyExpandDockRevive,
  createGameState,
  checkForwardRayBlock,
  findMatchingDockIndex,
  openCandidateBox,
  tapCat,
} from './engine.ts';
import type {
  BoardCat,
  GameState,
  LevelDefinition,
  TransitionResult,
} from './types.ts';

export type SolveVerdict = 'solvable' | 'unsolvable' | 'budget_exceeded';

export type SolverMove =
  | {
      type: 'box';
      candidateIndex: number;
      boxId: string;
    }
  | {
      type: 'cat';
      catId: string;
    };

export interface HonestSolveResult {
  verdict: SolveVerdict;
  solvable: boolean;
  nextMove: SolverMove | null;
  winningMoves: SolverMove[];
  expandedStates: number;
}

function serializeStateKey(state: GameState): string {
  return JSON.stringify([
    state.cats.map(cat => [cat.id, cat.direction]),
    state.docks.map(box => [box.id, box.filled]),
    state.candidates.map(box => box.id),
    state.reserve.length,
  ]);
}

// Even after removing every timid cat and ignoring box limits, these cats cannot exit first.
function hasFixedBlockade(state: GameState): boolean {
  let fixed = state.cats.filter(cat => !cat.timid);
  while (fixed.length) {
    const board = { ...state, cats: fixed };
    const blocked = fixed.filter(cat => !checkForwardRayBlock(board, cat).clear);
    if (blocked.length === fixed.length) return true;
    fixed = blocked;
  }
  return false;
}

interface SearchNode {
  state: GameState;
  parent: SearchNode | null;
  move: SolverMove | null;
}

function catsInStackOrder(board: GameState): BoardCat[] {
  const movable: BoardCat[] = [];
  const blockedRays = new Map<string, number>();
  for (const cat of board.cats) {
    const { blockerCat } = checkForwardRayBlock(board, cat);
    if (blockerCat) {
      blockedRays.set(blockerCat.id, (blockedRays.get(blockerCat.id) ?? 0) + 1);
    } else if (findMatchingDockIndex(board, cat.color) >= 0) {
      movable.push(cat);
    }
  }
  // The bucket is a stack. Try the cat blocking the most rays first, then use screen order.
  return movable.sort((a, b) =>
    (blockedRays.get(a.id) ?? 0) - (blockedRays.get(b.id) ?? 0)
    || b.head.y - a.head.y || b.head.x - a.head.x);
}

function winningResult(node: SearchNode, expandedStates: number): HonestSolveResult {
  const moves: SolverMove[] = [];
  for (let cursor: SearchNode | null = node; cursor?.move; cursor = cursor.parent) {
    moves.push(cursor.move);
  }
  moves.reverse();
  return { verdict: 'solvable', solvable: true, nextMove: moves[0] ?? null, winningMoves: moves, expandedStates };
}

export function solveStateHonest(
  initialState: GameState,
  options?: { maxExpandedStates?: number }
): HonestSolveResult {
  const state = { ...initialState, cats: initialState.cats.slice().sort((a, b) => a.head.y - b.head.y || a.head.x - b.head.x) };
  const root: SearchNode = { state, parent: null, move: null };
  if (state.status === 'won') return winningResult(root, 0);
  const buckets: SearchNode[][] = Array.from({ length: state.cats.length + 1 }, () => []);
  let remaining = state.cats.length;
  if (state.status === 'playing' && !hasFixedBlockade(state)) buckets[remaining]!.push(root);
  const seen = new Set([serializeStateKey(state)]);
  const budget = options?.maxExpandedStates ?? 25000;
  let expanded = 0;

  while (remaining < buckets.length) {
    const current = buckets[remaining]!.pop();
    if (!current) {
      remaining++;
      continue;
    }
    if (expanded >= budget) {
      return { verdict: 'budget_exceeded', solvable: false, winningMoves: [], nextMove: null, expandedStates: expanded };
    }
    expanded++;
    const board = current.state;
    const enqueue = (next: GameState, move: SolverMove) => {
      if (next.status === 'lost') return;
      const key = serializeStateKey(next);
      if (seen.has(key)) return;
      seen.add(key);
      buckets[next.cats.length]!.push({ state: next, move, parent: current });
      remaining = Math.min(remaining, next.cats.length);
    };
    if (board.docks.length < board.maxDocks) {
      for (let i = board.candidates.length - 1; i >= 0; i--) {
        const box = board.candidates[i]!;
        enqueue(openCandidateBox(board, i).state, { type: 'box', candidateIndex: i, boxId: box.id });
      }
    }
    for (const cat of catsInStackOrder(board)) {
      const next = tapCat(board, cat.id).state;
      const move: SolverMove = { type: 'cat', catId: cat.id };
      if (next.status === 'won') return winningResult({ state: next, move, parent: current }, expanded);
      enqueue(next, move);
    }
  }
  return { verdict: 'unsolvable', solvable: false, winningMoves: [], nextMove: null, expandedStates: expanded };
}

export function solveLevelHonest(
  level: LevelDefinition,
  options?: { maxExpandedStates?: number }
): HonestSolveResult {
  return solveStateHonest(createGameState(level), options);
}

export function isStateSolvableHonest(
  state: GameState,
  maxExpandedStates = 15000
): boolean {
  return solveStateHonest(state, { maxExpandedStates }).verdict === 'solvable';
}

export function applyVerifiedExpandDockRevive(
  state: GameState
): TransitionResult {
  return applyExpandDockRevive(state, (cand) => isStateSolvableHonest(cand, 12000));
}
