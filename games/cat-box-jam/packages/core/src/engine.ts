import type {
  BoardCat,
  BoxState,
  CatBreedId,
  Direction,
  GameEvent,
  GameState,
  GridCell,
  LevelDefinition,
  ReviveOption,
  TransitionResult,
} from './types.ts';

export const DEFAULT_MAX_DOCKS: 2 = 2;
export const EXPANDED_MAX_DOCKS: 3 = 3;
export const MAX_CANDIDATE_BOXES = 3;
export const DEFAULT_MAX_REVIVES = 1;

export function getDirectionDelta(direction: Direction): GridCell {
  switch (direction) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

export function getOppositeDirection(direction: Direction): Direction {
  switch (direction) {
    case 'up':
      return 'down';
    case 'down':
      return 'up';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

export function getCatCells(cat: BoardCat): GridCell[] {
  const delta = getDirectionDelta(cat.direction);
  const cells: GridCell[] = [];
  for (let i = 0; i < cat.length; i++) {
    cells.push({
      x: cat.head.x - delta.x * i,
      y: cat.head.y - delta.y * i,
    });
  }
  return cells;
}

export function isCellInBounds(cols: number, rows: number, cell: GridCell): boolean {
  return cell.x >= 0 && cell.x < cols && cell.y >= 0 && cell.y < rows;
}

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function buildOccupancyMap(cats: readonly BoardCat[], excludeCatId?: string): Map<string, BoardCat> {
  const map = new Map<string, BoardCat>();
  for (let i = 0; i < cats.length; i++) {
    const cat = cats[i]!;
    if (excludeCatId && cat.id === excludeCatId) continue;
    const cells = getCatCells(cat);
    for (let j = 0; j < cells.length; j++) {
      const p = cells[j]!;
      map.set(cellKey(p.x, p.y), cat);
    }
  }
  return map;
}

export interface RayCheckResult {
  clear: boolean;
  rayCells: GridCell[];
  hitCell: GridCell | null;
  blockerCat: BoardCat | null;
}

export function checkForwardRayBlock(
  state: Pick<GameState, 'cols' | 'rows' | 'cats'>,
  cat: BoardCat
): RayCheckResult {
  const occ = buildOccupancyMap(state.cats, cat.id);
  const delta = getDirectionDelta(cat.direction);
  let x = cat.head.x + delta.x;
  let y = cat.head.y + delta.y;
  const rayCells: GridCell[] = [];

  while (x >= 0 && x < state.cols && y >= 0 && y < state.rows) {
    const blocker = occ.get(cellKey(x, y));
    if (blocker) {
      return {
        clear: false,
        rayCells,
        hitCell: { x, y },
        blockerCat: blocker,
      };
    }
    rayCells.push({ x, y });
    x += delta.x;
    y += delta.y;
  }

  return {
    clear: true,
    rayCells,
    hitCell: null,
    blockerCat: null,
  };
}

export function findCatAtCell(state: Pick<GameState, 'cats'>, cell: GridCell): BoardCat | null {
  for (let i = 0; i < state.cats.length; i++) {
    const cat = state.cats[i]!;
    const cells = getCatCells(cat);
    for (let j = 0; j < cells.length; j++) {
      const p = cells[j]!;
      if (p.x === cell.x && p.y === cell.y) {
        return cat;
      }
    }
  }
  return null;
}

export function cloneGameState(state: GameState): GameState {
  return {
    levelId: state.levelId,
    levelNumber: state.levelNumber,
    cols: state.cols,
    rows: state.rows,
    cats: state.cats.map((c) => ({
      id: c.id,
      color: c.color,
      head: { x: c.head.x, y: c.head.y },
      direction: c.direction,
      length: c.length,
      ...(c.timid ? { timid: true } : {}),
    })),
    docks: state.docks.map((d) => ({
      id: d.id,
      color: d.color,
      capacity: d.capacity,
      filled: d.filled,
    })),
    maxDocks: state.maxDocks,
    candidates: state.candidates.map((b) => ({
      id: b.id,
      color: b.color,
      capacity: b.capacity,
      filled: b.filled,
    })),
    reserve: state.reserve.map((b) => ({
      id: b.id,
      color: b.color,
      capacity: b.capacity,
      filled: b.filled,
    })),
    status: state.status,
    revivesUsed: state.revivesUsed,
    maxRevives: state.maxRevives,
    freeReviveAvailable: state.freeReviveAvailable,
    freeReviveConsumed: state.freeReviveConsumed,
    moveCount: state.moveCount,
    totalBoxesCount: state.totalBoxesCount,
    totalCatsCount: state.totalCatsCount,
    packedCatsCount: state.packedCatsCount,
    moveHistory: [...state.moveHistory],
  };
}

export function createGameState(level: LevelDefinition): GameState {
  for (let i = 0; i < level.cats.length; i++) {
    const cat = level.cats[i]!;
    if ((cat.length as number) < 2) {
      throw new Error(`1x1 cats are forbidden: ${cat.id}`);
    }
  }
  const allBoxes: BoxState[] = level.boxes.map((b) => ({
    id: b.id,
    color: b.color,
    capacity: b.capacity,
    filled: 0,
  }));
  const candidates = allBoxes.slice(0, MAX_CANDIDATE_BOXES);
  const reserve = allBoxes.slice(MAX_CANDIDATE_BOXES);

  return {
    levelId: level.id,
    levelNumber: level.levelNumber,
    cols: level.cols,
    rows: level.rows,
    cats: level.cats.map((c) => ({
      id: c.id,
      color: c.color,
      head: { x: c.head.x, y: c.head.y },
      direction: c.direction,
      length: c.length,
      ...(c.timid ? { timid: true } : {}),
    })),
    docks: [],
    maxDocks: DEFAULT_MAX_DOCKS,
    candidates,
    reserve,
    status: 'playing',
    revivesUsed: 0,
    maxRevives: DEFAULT_MAX_REVIVES,
    freeReviveAvailable: Boolean(level.firstDeadEndFreeRevive),
    freeReviveConsumed: false,
    moveCount: 0,
    totalBoxesCount: allBoxes.length,
    totalCatsCount: level.cats.length,
    packedCatsCount: 0,
    moveHistory: [],
  };
}

export function findMatchingDockIndex(state: Pick<GameState, 'docks'>, color: CatBreedId): number {
  let bestIdx = -1;
  let bestRem = 999;
  for (let i = 0; i < state.docks.length; i++) {
    const dock = state.docks[i]!;
    if (dock.color === color && dock.filled < dock.capacity) {
      const rem = dock.capacity - dock.filled;
      if (rem < bestRem) {
        bestRem = rem;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

export function hasAnyLegalMove(state: GameState): boolean {
  if (state.docks.length < state.maxDocks && state.candidates.length > 0) {
    return true;
  }
  for (let i = 0; i < state.cats.length; i++) {
    const cat = state.cats[i]!;
    if (findMatchingDockIndex(state, cat.color) === -1) continue;
    if (checkForwardRayBlock(state, cat).clear) {
      return true;
    }
  }
  return false;
}

function finalizeTurnStatus(state: GameState, events: GameEvent[]): void {
  if (
    state.cats.length === 0 &&
    state.docks.length === 0 &&
    state.candidates.length === 0 &&
    state.reserve.length === 0
  ) {
    state.status = 'won';
    events.push({ type: 'game_won' });
    return;
  }
  if (!hasAnyLegalMove(state)) {
    state.status = 'lost';
    events.push({ type: 'game_lost' });
  }
}

/**
 * 2.0 核心动作 ①：点击顶部候选纸箱，放上空打包台（原位从 reserve 补入下一只箱）
 */
export function openCandidateBox(
  prevState: GameState,
  candidateIndex: number
): TransitionResult {
  if (prevState.status !== 'playing') {
    return { state: prevState, changed: false, events: [] };
  }
  if (candidateIndex < 0 || candidateIndex >= prevState.candidates.length) {
    return { state: prevState, changed: false, events: [] };
  }
  if (prevState.docks.length >= prevState.maxDocks) {
    return {
      state: prevState,
      changed: false,
      events: [{ type: 'docks_full_rejected', candidateIndex }],
    };
  }

  const state = cloneGameState(prevState);
  const events: GameEvent[] = [];
  const removed = state.candidates.splice(candidateIndex, 1);
  const box = removed[0]!;
  if (state.reserve.length > 0) {
    const nextBox = state.reserve.shift()!;
    state.candidates.splice(candidateIndex, 0, nextBox);
  }

  const dockIndex = state.docks.length;
  state.docks.push(box);
  state.moveCount += 1;
  state.moveHistory.push(`box:${box.id}`);

  events.push({
    type: 'box_opened',
    boxId: box.id,
    candidateIndex,
    dockIndex,
    color: box.color,
    capacity: box.capacity,
  });

  finalizeTurnStatus(state, events);
  return { state, changed: true, events };
}

/**
 * 2.0 核心动作 ②：点击盘面猫咪
 * - 前方受阻：轻撞回弹并记录阻挡猫；
 * - 畅通但打包台无同色空座：提示先开同色箱；
 * - 畅通且匹配打包台：直接飞入最接近满座的同色箱（平手取先开箱），箱满即刻发货腾台；
 * - 离场路径紧邻胆小闪电猫（timid）：触发原地 180° 掉头。
 */
export function tapCat(prevState: GameState, catId: string): TransitionResult {
  if (prevState.status !== 'playing') {
    return { state: prevState, changed: false, events: [] };
  }
  const catIdx = prevState.cats.findIndex((c) => c.id === catId);
  if (catIdx === -1) {
    return { state: prevState, changed: false, events: [] };
  }

  const cat = prevState.cats[catIdx]!;
  const rayCheck = checkForwardRayBlock(prevState, cat);

  if (!rayCheck.clear) {
    const state = cloneGameState(prevState);
    const hitCell = rayCheck.hitCell ?? { x: cat.head.x, y: cat.head.y };
    return {
      state,
      changed: false,
      events: [
        {
          type: 'cat_blocked_bump',
          catId: cat.id,
          direction: cat.direction,
          hitCell,
          blockerCatId: rayCheck.blockerCat?.id,
        },
      ],
    };
  }

  const dockIndex = findMatchingDockIndex(prevState, cat.color);
  if (dockIndex === -1) {
    return {
      state: prevState,
      changed: false,
      events: [
        {
          type: 'cat_need_box',
          catId: cat.id,
          color: cat.color,
          cell: { x: cat.head.x, y: cat.head.y },
        },
      ],
    };
  }

  const state = cloneGameState(prevState);
  const events: GameEvent[] = [];
  const movingCat = state.cats.splice(catIdx, 1)[0]!;
  const fromCells = getCatCells(movingCat);
  const pathKeys = new Set<string>();
  for (let i = 0; i < fromCells.length; i++) {
    pathKeys.add(cellKey(fromCells[i]!.x, fromCells[i]!.y));
  }
  for (let i = 0; i < rayCheck.rayCells.length; i++) {
    pathKeys.add(cellKey(rayCheck.rayCells[i]!.x, rayCheck.rayCells[i]!.y));
  }

  const dock = state.docks[dockIndex]!;
  dock.filled += 1;
  state.moveCount += 1;
  state.packedCatsCount += 1;
  state.moveHistory.push(`cat:${movingCat.id}`);

  events.push({
    type: 'cat_slid_out',
    catId: movingCat.id,
    color: movingCat.color,
    length: movingCat.length,
    fromCells,
    rayCells: rayCheck.rayCells,
    direction: movingCat.direction,
    dockIndex,
    boxId: dock.id,
  });

  events.push({
    type: 'cat_entered_box',
    catId: movingCat.id,
    boxId: dock.id,
    dockIndex,
    color: movingCat.color,
    filled: dock.filled,
    capacity: dock.capacity,
  });

  if (dock.filled >= dock.capacity) {
    state.docks.splice(dockIndex, 1);
    events.push({
      type: 'box_sealed',
      boxId: dock.id,
      dockIndex,
      color: dock.color,
      capacity: dock.capacity,
    });
  }

  // 专题机关：掠过紧邻胆小闪电猫（上下左右曼哈顿距离=1）触发原地 180° 掉头
  for (let i = 0; i < state.cats.length; i++) {
    const other = state.cats[i]!;
    if (!other.timid) continue;
    const oCells = getCatCells(other);
    let startled = false;
    for (let j = 0; j < oCells.length; j++) {
      const p = oCells[j]!;
      if (
        pathKeys.has(cellKey(p.x + 1, p.y)) ||
        pathKeys.has(cellKey(p.x - 1, p.y)) ||
        pathKeys.has(cellKey(p.x, p.y + 1)) ||
        pathKeys.has(cellKey(p.x, p.y - 1))
      ) {
        startled = true;
        break;
      }
    }
    if (startled) {
      const tail = oCells[oCells.length - 1]!;
      other.head = { x: tail.x, y: tail.y };
      other.direction = getOppositeDirection(other.direction);
      events.push({
        type: 'cat_startled_flip',
        catId: other.id,
        color: other.color,
        newHead: { x: other.head.x, y: other.head.y },
        newDirection: other.direction,
      });
    }
  }

  finalizeTurnStatus(state, events);
  return { state, changed: true, events };
}

export function tapGridCell(prevState: GameState, cell: GridCell): TransitionResult {
  const cat = findCatAtCell(prevState, cell);
  if (!cat) {
    return { state: prevState, changed: false, events: [] };
  }
  return tapCat(prevState, cat.id);
}

export interface DockInspectInfo {
  color: CatBreedId;
  targetCatIds: string[];
  blockerCatIds: string[];
}

/**
 * 手机竖屏零悬停交互：轻点打包台上任意半满箱，计算盘面上该色剩余猫及直接挡路猫
 */
export function getDockInspectInfo(
  state: GameState,
  dockIndex: number
): DockInspectInfo | null {
  const dock = state.docks[dockIndex];
  if (!dock) return null;
  const targetCatIds: string[] = [];
  const blockerSet = new Set<string>();

  for (let i = 0; i < state.cats.length; i++) {
    const cat = state.cats[i]!;
    if (cat.color !== dock.color) continue;
    targetCatIds.push(cat.id);
    const rc = checkForwardRayBlock(state, cat);
    if (!rc.clear && rc.blockerCat) {
      blockerSet.add(rc.blockerCat.id);
    }
  }

  return {
    color: dock.color,
    targetCatIds,
    blockerCatIds: Array.from(blockerSet),
  };
}

export function canExpandDock(state: GameState): boolean {
  return (
    state.maxDocks < EXPANDED_MAX_DOCKS &&
    state.revivesUsed < state.maxRevives &&
    state.candidates.length > 0
  );
}

export function getAvailableReviveOptions(state: GameState): ReviveOption[] {
  if (state.status !== 'lost') return [];
  const options: ReviveOption[] = [];
  if (canExpandDock(state)) {
    const isFreeOnce = state.freeReviveAvailable && !state.freeReviveConsumed;
    options.push({
      type: 'expand_dock',
      label: '加开第 3 打包台',
      isFreeOnce,
    });
  }
  return options;
}

/**
 * 2.0 救场：加开临时第 3 打包台（必须经外部诚实求解器验证扩台后确有解，绝不放行死盘）
 */
export function applyExpandDockRevive(
  prevState: GameState,
  verifyCandidate?: (candidate: GameState) => boolean
): TransitionResult {
  if (prevState.status !== 'lost' || !canExpandDock(prevState)) {
    return { state: prevState, changed: false, events: [] };
  }

  const candidate = cloneGameState(prevState);
  candidate.maxDocks = EXPANDED_MAX_DOCKS;
  candidate.status = 'playing';

  if (!hasAnyLegalMove(candidate)) {
    return { state: prevState, changed: false, events: [] };
  }
  if (verifyCandidate && !verifyCandidate(candidate)) {
    return { state: prevState, changed: false, events: [] };
  }

  const usedFreeRescue = candidate.freeReviveAvailable && !candidate.freeReviveConsumed;
  if (usedFreeRescue) {
    candidate.freeReviveConsumed = true;
  }
  candidate.revivesUsed += 1;

  return {
    state: candidate,
    changed: true,
    events: [
      {
        type: 'revived',
        option: 'expand_dock',
        revivesUsed: candidate.revivesUsed,
        usedFreeRescue,
      },
    ],
  };
}
