import { checkForwardRayBlock, createGameState, findMatchingDockIndex, openCandidateBox, tapCat } from '../packages/core/src/engine.ts';
import { solveStateHonest, type SolverMove } from '../packages/core/src/solver.ts';
import type { BoxSpec, GameState, GridCell, LevelDefinition } from '../packages/core/src/types.ts';
import { inBoardOrder } from './level-replay.ts';

export type PuzzleIntent = 'free_play' | 'dock_choice' | 'timid_flip';

type VisibleMove = { type: 'box'; candidateIndex: number } | { type: 'cat'; head: GridCell };
type VisibleBox = Pick<BoxSpec, 'color' | 'capacity'> & { candidateIndex: number };

interface DockChoice {
  prefix: VisibleMove[];
  winningBox: VisibleBox;
  losingBox: VisibleBox;
}

type IntentEvidence =
  | { passed: true; verdict: 'proved'; detail: string; witness?: DockChoice }
  | { passed: false; verdict: 'contradicted' | 'inconclusive'; detail: string };

function contradicted(detail: string): IntentEvidence {
  return { passed: false, verdict: 'contradicted', detail };
}

function inconclusive(detail: string): IntentEvidence {
  return { passed: false, verdict: 'inconclusive', detail };
}

function sameBox(a: VisibleBox, b: VisibleBox): boolean {
  return a.color === b.color && a.capacity === b.capacity;
}

function boxAt(state: GameState, candidateIndex: number): VisibleBox {
  const { color, capacity } = state.candidates[candidateIndex]!;
  return { candidateIndex, color, capacity };
}

export function checkPuzzleIntent(
  level: LevelDefinition,
  intent: PuzzleIntent,
  maxExpandedStates = 8000,
): IntentEvidence {
  const ordered = inBoardOrder(level);
  const initial = createGameState(ordered);
  const solve = (state: GameState) => solveStateHonest(state, { maxExpandedStates });

  if (intent === 'timid_flip') {
    if (!ordered.cats.some(cat => cat.timid)) return contradicted('盘面没有胆小猫');
    const original = solve(initial).verdict;
    if (original === 'budget_exceeded') return inconclusive('原盘搜索超出预算');
    if (original === 'unsolvable') return contradicted('原盘已证无解');
    const frozen = { ...ordered, cats: ordered.cats.map(cat => ({ ...cat, timid: false })) };
    const withoutFlips = solve(createGameState(frozen)).verdict;
    if (withoutFlips === 'budget_exceeded') return inconclusive('禁用掉头的搜索超出预算');
    if (withoutFlips === 'solvable') return contradicted('禁用掉头后仍能通关');
    return { passed: true, verdict: 'proved', detail: '原盘可解，禁用掉头后已证无解' };
  }

  const openingRoutes: { state: GameState; prefix: VisibleMove[]; moves: SolverMove[] }[] = [];
  const winningOpenings: VisibleBox[] = [];
  let exceededBudget = false;
  for (let i = 0; i < initial.candidates.length; i++) {
    const state = openCandidateBox(initial, i).state;
    const solution = solve(state);
    if (solution.verdict === 'budget_exceeded') exceededBudget = true;
    if (solution.verdict !== 'solvable') continue;
    const option = boxAt(initial, i);
    if (!winningOpenings.some(other => sameBox(other, option))) winningOpenings.push(option);
    openingRoutes.push({ state, prefix: [{ type: 'box', candidateIndex: i }], moves: solution.winningMoves });
  }

  if (intent === 'free_play') {
    if (winningOpenings.length >= 2) {
      return { passed: true, verdict: 'proved', detail: `${winningOpenings.length} 种不同外观的首箱可各自通关` };
    }
    return exceededBudget ? inconclusive('另一个首箱的胜线未判定') : contradicted('可赢首箱的外观不足两种');
  }

  for (const route of openingRoutes) {
    let state = route.state;
    const prefix = route.prefix;
    for (const move of route.moves) {
      if (state.docks.length === 1 && state.candidates.length >= 2) {
        const winning: VisibleBox[] = [];
        const losing: VisibleBox[] = [];
        for (let i = 0; i < state.candidates.length; i++) {
          const box = boxAt(state, i);
          const afterOpen = openCandidateBox(state, i).state;
          const verdict = move.type === 'box' && move.candidateIndex === i
            ? 'solvable' : solve(afterOpen).verdict;
          if (verdict === 'solvable') winning.push(box);
          if (verdict === 'budget_exceeded') exceededBudget = true;
          if (verdict === 'unsolvable' && findMatchingDockIndex(afterOpen, box.color) === 1 &&
              afterOpen.cats.some(cat => cat.color === box.color && checkForwardRayBlock(afterOpen, cat).clear)) {
            losing.push(box);
          }
        }
        for (const losingBox of losing) {
          const winningBox = winning.find(box => !sameBox(box, losingBox));
          if (!winningBox) continue;
          return {
            passed: true, verdict: 'proved',
            detail: `第 ${prefix.length + 1} 步仅余一台，选 ${winningBox.color}/${winningBox.capacity} 可赢，选 ${losingBox.color}/${losingBox.capacity} 有猫可装但已无解`,
            witness: { prefix, winningBox, losingBox },
          };
        }
      }
      if (move.type === 'box') {
        prefix.push({ type: 'box', candidateIndex: move.candidateIndex });
        state = openCandidateBox(state, move.candidateIndex).state;
      } else {
        const cat = state.cats.find(candidate => candidate.id === move.catId)!;
        prefix.push({ type: 'cat', head: cat.head });
        state = tapCat(state, move.catId).state;
      }
    }
  }
  return inconclusive(exceededBudget
    ? '搜索超出预算，未找到第二台的胜负分叉'
    : '各可赢首箱的参考胜线中未见第二台的胜负分叉');
}
