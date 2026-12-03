import {
  cellKey,
  getCatCells,
  getDirectionDelta,
  getOppositeDirection,
  isCellInBounds,
} from '../packages/core/src/engine.ts';
import type { BoardCat, DifficultyTier, GridCell, LevelDefinition } from '../packages/core/src/types.ts';
import type { PuzzleIntent } from './decision-evidence.ts';

export interface LevelPlan {
  tier: DifficultyTier;
  boxes: number;
  largeBoxes: number;
  timidCats: number;
  intent: PuzzleIntent;
}

const chapterBoxes = [
  [2, 3, 4, 5, 5, 4, 5, 6, 6, 5],
  [5, 6, 6, 7, 6, 5, 6, 7, 8, 7],
  [5, 6, 6, 7, 7, 6, 7, 7, 8, 8],
  [6, 7, 7, 8, 8, 7, 8, 8, 9, 8],
  [7, 8, 8, 9, 8, 7, 8, 9, 9, 9],
  [8, 8, 9, 9, 9, 8, 9, 9, 10, 10],
];

const cruxLevels = new Set([4, 9, 14, 19, 20, 25, 30, 35, 40, 45, 50, 55, 59, 60]);
const timidLevels = new Set([7, 10, 15, 18, 21, 22, 24, 26, 28, 34, 38, 41, 43, 45, 47, 49, 52, 54, 56, 58, 60]);

export const MAIN_LEVEL_PLANS: readonly LevelPlan[] = chapterBoxes.flatMap((chapter, chapterIndex) =>
  chapter.map((boxes, index) => {
    const number = chapterIndex * 10 + index + 1;
    const tier: DifficultyTier = cruxLevels.has(number) ? 'crux'
      : number <= 3 || number % 5 === 1 || number % 5 === 4 ? 'breeze' : 'standard';
    const timidCats = timidLevels.has(number) ? (number < 24 ? 1 : number < 40 ? 2 : 3) : 0;
    return {
      tier,
      boxes,
      largeBoxes: number === 1 ? 0 : number < 7 || tier === 'breeze' ? 1 : boxes === 10 ? 2 : 2 + Number(number > 38 && boxes < 9),
      timidCats,
      intent: timidCats > 0 ? 'timid_flip'
        : tier === 'breeze' && number !== 2 && number !== 3 ? 'free_play' : 'dock_choice',
    };
  })
);

export const DAILY_LEVEL_PLANS: readonly LevelPlan[] = Array.from({ length: 12 }, (_, idx) => {
  const timidCats = [1, 3, 6, 8, 11].includes(idx) ? 1 + idx % 2 : 0;
  return {
    tier: 'crux',
    boxes: 7 + idx % 3,
    largeBoxes: idx % 4 === 0 ? 3 : 2,
    timidCats,
    intent: timidCats > 0 ? 'timid_flip' : 'dock_choice',
  };
});

export function exitPath(
  board: Pick<LevelDefinition, 'cols' | 'rows'>,
  cat: BoardCat,
): GridCell[] {
  const cells = getCatCells(cat);
  const delta = getDirectionDelta(cat.direction);
  let cell = { x: cat.head.x + delta.x, y: cat.head.y + delta.y };
  while (isCellInBounds(board.cols, board.rows, cell)) {
    cells.push(cell);
    cell = { x: cell.x + delta.x, y: cell.y + delta.y };
  }
  return cells;
}

export function couldStartle(path: ReadonlySet<string>, cells: readonly GridCell[]): boolean {
  return cells.some(({ x, y }) => (
    path.has(cellKey(x + 1, y)) || path.has(cellKey(x - 1, y)) ||
    path.has(cellKey(x, y + 1)) || path.has(cellKey(x, y - 1))
  ));
}

export function reverseCat(cat: BoardCat): BoardCat {
  return { ...cat, head: getCatCells(cat)[cat.length - 1]!, direction: getOppositeDirection(cat.direction) };
}

function boardGeometryKey(level: LevelDefinition, flipX: boolean, flipY: boolean, swapAxes: boolean): string {
  const point = ({ x, y }: GridCell): string => {
    const transformedX = flipX ? level.cols - 1 - x : x;
    const transformedY = flipY ? level.rows - 1 - y : y;
    return swapAxes ? `${transformedY},${transformedX}` : `${transformedX},${transformedY}`;
  };
  const dims = swapAxes ? `${level.rows}x${level.cols}` : `${level.cols}x${level.rows}`;
  const cats = level.cats.map((cat) => {
    const cells = getCatCells(cat);
    return `${point(cat.head)}>${point(cells[cat.length - 1]!)}`;
  });
  return `${dims}|${cats.sort().join('|')}`;
}

export function geometryFingerprint(level: LevelDefinition): string {
  const keys: string[] = [];
  for (const flipX of [false, true]) {
    for (const flipY of [false, true]) {
      for (const swapAxes of [false, true]) {
        keys.push(boardGeometryKey(level, flipX, flipY, swapAxes));
      }
    }
  }
  return keys.sort()[0]!;
}

export function blockingGraph(level: LevelDefinition): number[][] {
  const occupancy = new Map<string, number>();
  level.cats.forEach((cat, index) => {
    for (const { x, y } of getCatCells(cat)) occupancy.set(cellKey(x, y), index);
  });
  return level.cats.map((cat) => {
    const path = exitPath(level, cat).slice(cat.length);
    const points = path.map(({ x, y }) => occupancy.get(cellKey(x, y)));
    return [...new Set(points.filter((index) => index !== undefined))];
  });
}

export function countBlockedCats(level: LevelDefinition): number {
  return blockingGraph(level).filter((edges) => edges.length > 0).length;
}

export function hasBalancedBlocking(catCount: number, blocked: number): boolean {
  return blocked >= Math.ceil(catCount * 0.4) && blocked <= catCount - 3;
}

// Refine the color-free blocking graph using incoming and outgoing links.
// Any isomorphic graph has the same signature regardless of cat order.
export function dependencyFingerprint(level: LevelDefinition): string {
  const outgoing = blockingGraph(level);
  const incoming = outgoing.map((_, index) => outgoing.flatMap((edges, source) => edges.includes(index) ? [source] : []));
  let labels: string[] = level.cats.map((cat) => cat.timid ? '1' : '0');
  const refinement: string[] = [];
  for (let round = 0; round < level.cats.length; round++) {
    const descriptions = labels.map((label, n) => [
      label,
      incoming[n]!.map((id) => labels[id]).sort().join(','),
      outgoing[n]!.map((id) => labels[id]).join(','),
    ].join('/'));
    const unique = [...new Set(descriptions)].sort();
    const next = descriptions.map((description) => String(unique.indexOf(description)));
    refinement.push(`${unique.join(';')}:${next.slice().sort().join(',')}`);
    if (next.every((label, index) => label === labels[index])) break;
    labels = next;
  }
  return refinement.join('|');
}

export function compactLevel(
  level: LevelDefinition,
  number = level.levelNumber,
): string {
  const breed = { orange: 'o', calico: 'c', siamese: 's', cow: 'k', void: 'v' };
  const dir = { up: 'U', down: 'D', left: 'L', right: 'R' };
  const tiers: readonly DifficultyTier[] = ['breeze', 'standard', 'crux'];
  const boxes = level.boxes.map(({ color, capacity }) => `${breed[color]}${capacity}`).join(',');
  const cats = level.cats.map(({ color, length, direction, head, timid }) =>
    `${breed[color]}${length}${dir[direction]}${head.x}${head.y}${timid ? 'z' : ''}`
  ).join('|');
  return `  [${number}, ${tiers.indexOf(level.tier)}, ${level.cols}, ${level.rows}, ${Number(Boolean(level.firstDeadEndFreeRevive))}, '${boxes}', '${cats}'],`;
}
