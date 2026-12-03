import {
  cellKey,
  createGameState,
  getCatCells,
  isCellInBounds,
  MAX_CANDIDATE_BOXES,
  openCandidateBox,
  tapCat,
} from '../packages/core/src/engine.ts';
import type { Rng } from '../packages/core/src/rng.ts';
import {
  ALL_BREEDS,
  type BoardCat,
  type BoxSpec,
  type CatLength,
  type Direction,
  type GridCell,
  type LevelDefinition,
} from '../packages/core/src/types.ts';
import { couldStartle, exitPath, reverseCat, type LevelPlan } from './level-design.ts';

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

function makeBoxes(plan: LevelPlan, rng: Rng): BoxSpec[] {
  const breeds = rng.shuffle(ALL_BREEDS).slice(0, Math.min(plan.boxes - 1, 5));
  const colors = rng.shuffle([
    ...breeds,
    ...Array.from({ length: plan.boxes - breeds.length }, () => rng.pick(breeds)),
  ]);
  const sizes = rng.shuffle([
    ...Array.from({ length: plan.largeBoxes }, (): 4 => 4),
    ...Array.from({ length: plan.boxes - plan.largeBoxes }, (): 2 => 2),
  ]);
  return colors.map((color, index) => ({ id: `box-${index + 1}`, color, capacity: sizes[index]! }));
}

interface DockPlan {
  box: BoxSpec;
  remaining: number;
}

interface DeparturePlan {
  steps: BoxSpec[];
  blockingChoice?: { blocker: number; blocked: number };
}

function planDepartures(boxes: readonly BoxSpec[], intent: LevelPlan['intent'], rng: Rng): DeparturePlan | null {
  const candidates = boxes.slice(0, MAX_CANDIDATE_BOXES);
  const reserve = boxes.slice(MAX_CANDIDATE_BOXES);
  const docks: DockPlan[] = [];
  const steps: BoxSpec[] = [];
  const choices: { step: number; held: BoxSpec }[] = [];
  while (docks.length || candidates.length) {
    const eligible = candidates.filter((box) => docks.every((dock) => dock.box.color !== box.color));
    if (docks.length === 0 || (docks.length === 1 && eligible.length > 0 && rng.next() < 0.65)) {
      const box = rng.pick(eligible);
      if (docks.length === 1 && new Set(eligible.map((candidate) => candidate.color)).size >= 2) {
        choices.push({ step: steps.length, held: docks[0]!.box });
      }
      const slot = candidates.indexOf(box);
      const next = reserve.shift();
      candidates.splice(slot, 1, ...(next ? [next] : []));
      docks.push({ box, remaining: box.capacity - 1 });
      steps.push(box);
    } else {
      const dock = rng.pick(docks);
      steps.push(dock.box);
      if (--dock.remaining === 0) docks.splice(docks.indexOf(dock), 1);
    }
  }
  if (intent !== 'dock_choice') return { steps };
  if (!choices.length) return null;
  const choice = rng.pick(choices);
  const blocked = steps.findIndex((box, i) => i > choice.step && box === choice.held);
  return { steps, blockingChoice: { blocker: choice.step, blocked } };
}

function boardSize(cats: number, rng: Rng): { cols: number; rows: number } {
  if (cats < 12) return { cols: 6, rows: rng.int(5, 6) };
  if (cats < 16) return { cols: rng.int(6, 7), rows: 6 };
  if (cats < 20) return { cols: 7, rows: rng.int(6, 7) };
  return { cols: 7, rows: 8 };
}

interface Placement {
  pose: Pick<BoardCat, 'head' | 'direction' | 'length'>;
  cells: string[];
  exit: string[];
}

function placements(board: { cols: number; rows: number }, longCats: boolean): Placement[] {
  const result: Placement[] = [];
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      for (const direction of DIRECTIONS) {
        const lengths: CatLength[] = longCats ? [2, 3] : [2];
        for (const length of lengths) {
          const cat: BoardCat = {
            id: '',
            color: 'orange',
            head: { x, y },
            direction,
            length,
          };
          const body = getCatCells(cat);
          if (body.some((point) => !isCellInBounds(board.cols, board.rows, point))) continue;
          const key = (point: GridCell) => cellKey(point.x, point.y);
          result.push({
            pose: { head: cat.head, direction, length },
            cells: body.map(key),
            exit: exitPath(board, cat).slice(length).map(key),
          });
        }
      }
    }
  }
  return result;
}

function chooseTimidCats(
  board: Pick<LevelDefinition, 'cols' | 'rows'>,
  cats: readonly BoardCat[],
  count: number,
  rng: Rng,
): BoardCat[] | null {
  const paths = cats.map((cat) => new Set(exitPath(board, cat).map(({ x, y }) => cellKey(x, y))));
  const candidates: number[] = [];
  const needsTurn: number[] = [];
  const remainingCells = new Set<string>();
  for (let index = cats.length - 1; index >= 0; index--) {
    const cat = cats[index]!;
    const ownCells = getCatCells(cat);
    const startles = paths.slice(0, index).filter((path) => couldStartle(path, ownCells)).length;
    if (startles % 2 === 1) {
      candidates.push(index);
      const frozenExit = exitPath(board, reverseCat(cat)).slice(cat.length);
      if (frozenExit.some(({ x, y }) => remainingCells.has(cellKey(x, y)))) needsTurn.push(index);
    }
    for (const { x, y } of ownCells) remainingCells.add(cellKey(x, y));
  }
  if (!needsTurn.length || candidates.length < count) return null;
  const anchor = rng.pick(needsTurn);
  const others = rng.shuffle(candidates.filter((index) => index !== anchor));
  const selected = new Set([anchor, ...others.slice(0, count - 1)]);
  return cats.map((cat, index) => selected.has(index) ? { ...reverseCat(cat), timid: true } : cat);
}

export function buildBoard(
  levelNumber: number,
  plan: LevelPlan,
  rng: Rng,
): LevelDefinition | null {
  const boxes = makeBoxes(plan, rng);
  const route = planDepartures(boxes, plan.intent, rng);
  if (!route) return null;
  const departures = route.steps;
  const board = boardSize(departures.length, rng);
  const available = placements(board, levelNumber === 0 || levelNumber >= 11);
  const occupied = new Set<string>();
  const laterPaths = new Map<string, number>();
  const departureCats: BoardCat[] = [];
  let heldExit: Set<string> | undefined;
  const bias = plan.tier === 'breeze' ? 0.17 : plan.tier === 'standard' ? 0.31 : 0.48;

  // Work backwards from a feasible departure order. New cats can block cats
  // already placed, but must be able to exit before any of them has moved.
  for (let i = departures.length - 1; i >= 0; i--) {
    const box = departures[i]!;
    let best = available[0];
    let bestScore = -1;
    for (const placement of available) {
      if (i === route.blockingChoice?.blocker && !placement.cells.some((key) => heldExit?.has(key))) continue;
      if (placement.cells.some((key) => occupied.has(key)) || placement.exit.some((key) => occupied.has(key))) {
        continue;
      }
      const blocked = placement.cells.reduce((count, key) => count + (laterPaths.get(key) ?? 0), 0);
      const score = rng.next() + Math.min(blocked, 4) * bias + (placement.pose.length === 3 ? -0.45 : 0);
      if (score > bestScore) {
        best = placement;
        bestScore = score;
      }
    }
    if (!best || bestScore < 0) return null;
    if (i === route.blockingChoice?.blocked) heldExit = new Set(best.exit);
    for (const key of best.cells) occupied.add(key);
    for (const key of best.exit) laterPaths.set(key, (laterPaths.get(key) ?? 0) + 1);
    departureCats.push({ ...best.pose, id: `c-${i + 1}`, color: box.color });
  }
  departureCats.reverse();
  const cats = plan.timidCats > 0 ? chooseTimidCats(board, departureCats, plan.timidCats, rng) : departureCats;
  if (!cats) return null;

  const level: LevelDefinition = {
    id: `lv-${String(levelNumber).padStart(2, '0')}`,
    title: `第 ${levelNumber} 关`,
    levelNumber,
    tier: plan.tier,
    ...board,
    cats: cats.slice().sort((a, b) => a.head.y - b.head.y || a.head.x - b.head.x),
    boxes,
  };

  // Confirm the synthesized route against the same engine used by the game.
  let state = createGameState(level);
  for (let i = 0; i < departures.length; i++) {
    const box = departures[i]!;
    const cat = cats[i]!;
    const candidate = state.candidates.findIndex((other) => other.id === box.id);
    if (candidate >= 0) state = openCandidateBox(state, candidate).state;
    const moved = tapCat(state, cat.id);
    if (!moved.changed) return null;
    state = moved.state;
  }
  return state.status === 'won' ? level : null;
}
