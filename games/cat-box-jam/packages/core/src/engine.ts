import type {
  BoardCat,
  BoxState,
  CatBreedId,
  CatLength,
  CatTunnel,
  Direction,
  GameEvent,
  GameState,
  GridCell,
  LevelDefinition,
  ReviveOption,
  ReviveOptionType,
  SlotCat,
  TransitionResult,
} from './types.ts';

export const MAX_REVIVES_PER_LEVEL = 2;
export const MAX_BUFFER_SLOTS = 2;
export const MAX_EVACUATE_PER_LEVEL = 1;

export function getDirectionDelta(direction: Direction): { dx: number; dy: number } {
  switch (direction) {
    case 'up':
      return { dx: 0, dy: -1 };
    case 'down':
      return { dx: 0, dy: 1 };
    case 'left':
      return { dx: -1, dy: 0 };
    case 'right':
      return { dx: 1, dy: 0 };
  }
}

export function isCellInBounds(cols: number, rows: number, cell: GridCell): boolean {
  return cell.x >= 0 && cell.x < cols && cell.y >= 0 && cell.y < rows;
}

/**
 * 返回猫咪占用的全部网格坐标，顺序从头部 cells[0] 到尾部 cells[length - 1]
 */
export function getCatCells(
  cat: Pick<BoardCat, 'head' | 'direction' | 'length'>
): GridCell[] {
  const { dx, dy } = getDirectionDelta(cat.direction);
  const cells: GridCell[] = [];
  for (let i = 0; i < cat.length; i++) {
    cells.push({
      x: cat.head.x - i * dx,
      y: cat.head.y - i * dy,
    });
  }
  return cells;
}

/**
 * 返回从猫头沿朝向直到棋盘边缘外的射线格序列（不含猫头自身）
 */
export function getForwardRay(
  cols: number,
  rows: number,
  head: GridCell,
  direction: Direction
): GridCell[] {
  const { dx, dy } = getDirectionDelta(direction);
  const ray: GridCell[] = [];
  let cx = head.x + dx;
  let cy = head.y + dy;
  while (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
    ray.push({ x: cx, y: cy });
    cx += dx;
    cy += dy;
  }
  return ray;
}

export function getTunnelSpawnFootprint(
  tunnel: Pick<CatTunnel, 'pos' | 'direction'>,
  length: CatLength
): { head: GridCell; cells: GridCell[] } {
  const { dx, dy } = getDirectionDelta(tunnel.direction);
  const head: GridCell = {
    x: tunnel.pos.x + length * dx,
    y: tunnel.pos.y + length * dy,
  };
  const cells = getCatCells({ head, direction: tunnel.direction, length });
  return { head, cells };
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...state,
    cats: state.cats.map((c) => ({
      ...c,
      head: { ...c.head },
    })),
    tunnels: state.tunnels.map((t) => ({
      ...t,
      pos: { ...t.pos },
      queue: t.queue.map((q) => ({ ...q })),
    })),
    boxes: state.boxes.map((b) => ({ ...b })),
    slots: state.slots.map((s) => ({ ...s })),
    bufferSlots: (state.bufferSlots ?? []).map((s) => ({ ...s })),
    evacuateUsed: state.evacuateUsed ?? 0,
    maxEvacuate: state.maxEvacuate ?? MAX_EVACUATE_PER_LEVEL,
    moveHistory: [...state.moveHistory],
    blockedTapCoords: state.blockedTapCoords.map((p) => ({ ...p })),
  };
}

export function createGameState(
  level: LevelDefinition,
  options?: { allowFreeLv4Rescue?: boolean }
): GameState {
  const cats: BoardCat[] = level.cats.map((c) => ({
    ...c,
    head: { ...c.head },
    taped: Boolean(c.taped),
  }));
  const tunnels: CatTunnel[] = level.tunnels.map((t) => ({
    ...t,
    pos: { ...t.pos },
    queue: t.queue.map((q) => ({ ...q })),
  }));
  const boxes: BoxState[] = level.boxes.map((b) => ({
    ...b,
    filled: 0,
    sealed: false,
  }));

  const totalTunnelCats = tunnels.reduce((acc, t) => acc + t.queue.length, 0);
  const totalCatsCount = cats.length + totalTunnelCats;

  const state: GameState = {
    levelId: level.id,
    levelNumber: level.levelNumber,
    cols: level.cols,
    rows: level.rows,
    cats,
    tunnels,
    boxes,
    activeBoxIndex: 0,
    slots: [],
    maxSlots: 5,
    bufferSlots: [],
    evacuateUsed: 0,
    maxEvacuate: MAX_EVACUATE_PER_LEVEL,
    status: 'playing',
    revivesUsed: 0,
    maxRevives: MAX_REVIVES_PER_LEVEL,
    freeReviveAvailable: Boolean(
      level.firstDeadEndFreeRevive && (options?.allowFreeLv4Rescue ?? true)
    ),
    freeReviveConsumed: false,
    moveCount: 0,
    totalCatsCount,
    packedCatsCount: 0,
    moveHistory: [],
    blockedTapCoords: [],
    blindConveyor: Boolean(level.blindConveyor),
  };

  validateLevelGeometry(state);
  return state;
}

export function validateLevelGeometry(state: GameState): void {
  const occupied = new Map<string, string>();

  for (const tunnel of state.tunnels) {
    if (!isCellInBounds(state.cols, state.rows, tunnel.pos)) {
      throw new Error(`Tunnel ${tunnel.id} out of bounds at (${tunnel.pos.x},${tunnel.pos.y})`);
    }
    const isEdge =
      tunnel.pos.x === 0 ||
      tunnel.pos.x === state.cols - 1 ||
      tunnel.pos.y === 0 ||
      tunnel.pos.y === state.rows - 1;
    if (!isEdge) {
      throw new Error(`Tunnel ${tunnel.id} must sit on board edge`);
    }
    const key = `${tunnel.pos.x},${tunnel.pos.y}`;
    if (occupied.has(key)) {
      throw new Error(`Cell overlap at ${key}`);
    }
    occupied.set(key, `tunnel:${tunnel.id}`);
    for (const q of tunnel.queue) {
      if (q.length !== 2 && q.length !== 3) {
        throw new Error(`Invalid tunnel cat length ${String(q.length)} in ${tunnel.id}`);
      }
      const fp = getTunnelSpawnFootprint(tunnel, q.length);
      for (const c of fp.cells) {
        if (!isCellInBounds(state.cols, state.rows, c)) {
          throw new Error(`Tunnel ${tunnel.id} spawn footprint out of bounds`);
        }
      }
    }
  }

  for (const cat of state.cats) {
    if (cat.length !== 2 && cat.length !== 3) {
      throw new Error(`1x1 cats are forbidden! Invalid cat length on ${cat.id}`);
    }
    const cells = getCatCells(cat);
    for (const c of cells) {
      if (!isCellInBounds(state.cols, state.rows, c)) {
        throw new Error(`Cat ${cat.id} out of bounds at (${c.x},${c.y})`);
      }
      const key = `${c.x},${c.y}`;
      if (occupied.has(key)) {
        throw new Error(`Cat ${cat.id} overlaps ${occupied.get(key)} at ${key}`);
      }
      occupied.set(key, `cat:${cat.id}`);
    }
  }

  const catColorTotals = new Map<CatBreedId, number>();
  for (const cat of state.cats) {
    catColorTotals.set(cat.color, (catColorTotals.get(cat.color) ?? 0) + 1);
  }
  for (const tunnel of state.tunnels) {
    for (const q of tunnel.queue) {
      catColorTotals.set(q.color, (catColorTotals.get(q.color) ?? 0) + 1);
    }
  }

  const boxColorTotals = new Map<CatBreedId, number>();
  for (const box of state.boxes) {
    if (box.capacity !== 2 && box.capacity !== 3 && box.capacity !== 4) {
      throw new Error(`Invalid box capacity ${String(box.capacity)} on ${box.id}`);
    }
    boxColorTotals.set(box.color, (boxColorTotals.get(box.color) ?? 0) + box.capacity);
  }

  const allColors = new Set([...catColorTotals.keys(), ...boxColorTotals.keys()]);
  for (const color of allColors) {
    const cCount = catColorTotals.get(color) ?? 0;
    const bCount = boxColorTotals.get(color) ?? 0;
    if (cCount !== bCount) {
      throw new Error(
        `Level ${state.levelId} color mismatch for ${color}: cats=${cCount}, boxCapacity=${bCount}`
      );
    }
  }
}

export interface ForwardRayCheck {
  clear: boolean;
  rayCells: GridCell[];
  hitCell?: GridCell;
  blockerCat?: BoardCat;
  blockerTunnel?: CatTunnel;
}

export function checkForwardRayBlock(state: GameState, cat: BoardCat): ForwardRayCheck {
  const rayCells = getForwardRay(state.cols, state.rows, cat.head, cat.direction);
  if (rayCells.length === 0) {
    return { clear: true, rayCells };
  }

  const catByCell = new Map<string, BoardCat>();
  for (const other of state.cats) {
    if (other.id === cat.id) continue;
    for (const c of getCatCells(other)) {
      catByCell.set(`${c.x},${c.y}`, other);
    }
  }

  const tunnelByCell = new Map<string, CatTunnel>();
  for (const t of state.tunnels) {
    tunnelByCell.set(`${t.pos.x},${t.pos.y}`, t);
  }

  for (const rCell of rayCells) {
    const key = `${rCell.x},${rCell.y}`;
    const hitCat = catByCell.get(key);
    if (hitCat) {
      return {
        clear: false,
        rayCells,
        hitCell: rCell,
        blockerCat: hitCat,
      };
    }
    const hitTunnel = tunnelByCell.get(key);
    if (hitTunnel) {
      return {
        clear: false,
        rayCells,
        hitCell: rCell,
        blockerTunnel: hitTunnel,
      };
    }
  }

  return { clear: true, rayCells };
}

export function findCatAtCell(state: GameState, x: number, y: number): BoardCat | undefined {
  for (const cat of state.cats) {
    const cells = getCatCells(cat);
    if (cells.some((c) => c.x === x && c.y === y)) {
      return cat;
    }
  }
  return undefined;
}

/**
 * 处理盘面连锁反应：
 * 1) 猫隧道前格腾空自动钻出新猫
 * 2) 钻纸袋猫前方阻挡首次清空自动探头亮出颜色
 */
export function resolveBoardReactions(state: GameState, events: GameEvent[]): void {
  let spawned = true;
  while (spawned) {
    spawned = false;
    const occupiedKeys = new Set<string>();
    for (const c of state.cats) {
      for (const cell of getCatCells(c)) {
        occupiedKeys.add(`${cell.x},${cell.y}`);
      }
    }
    for (const t of state.tunnels) {
      occupiedKeys.add(`${t.pos.x},${t.pos.y}`);
    }

    for (const tunnel of state.tunnels) {
      if (tunnel.queue.length === 0) continue;
      const nextQueued = tunnel.queue[0]!;
      const { head, cells } = getTunnelSpawnFootprint(tunnel, nextQueued.length);
      const canSpawn = cells.every(
        (c) =>
          isCellInBounds(state.cols, state.rows, c) && !occupiedKeys.has(`${c.x},${c.y}`)
      );
      if (canSpawn) {
        tunnel.queue.shift();
        const spawnedCat: BoardCat = {
          id: nextQueued.id,
          color: nextQueued.color,
          head,
          direction: tunnel.direction,
          length: nextQueued.length,
          sleeping: Boolean(nextQueued.sleeping),
          paperBag: Boolean(nextQueued.paperBag),
        };
        state.cats.push(spawnedCat);
        for (const c of cells) {
          occupiedKeys.add(`${c.x},${c.y}`);
        }
        events.push({
          type: 'tunnel_spawned',
          tunnelId: tunnel.id,
          cat: { ...spawnedCat, head: { ...spawnedCat.head } },
          remaining: tunnel.queue.length,
        });
        spawned = true;
      }
    }
  }

  for (const cat of state.cats) {
    if (cat.paperBag) {
      const check = checkForwardRayBlock(state, cat);
      if (check.clear) {
        cat.paperBag = false;
        events.push({
          type: 'paper_bag_revealed',
          catId: cat.id,
          color: cat.color,
        });
      }
    }
  }
}

/**
 * 当前箱封箱后推进新箱，并自动将猫垫暂存位上同色猫咪吸入新纸箱（支持连续封箱连锁）
 */
export function advanceAndDrainBoxes(state: GameState, events: GameEvent[]): void {
  while (state.activeBoxIndex < state.boxes.length) {
    const activeBox = state.boxes[state.activeBoxIndex]!;
    if (activeBox.filled >= activeBox.capacity) {
      activeBox.sealed = true;
      const nextBox = state.boxes[state.activeBoxIndex + 1];
      state.activeBoxIndex += 1;
      events.push({
        type: 'box_sealed',
        boxId: activeBox.id,
        color: activeBox.color,
        capacity: activeBox.capacity,
        nextBoxId: nextBox?.id,
      });
      // 任意纸箱封箱成功：自动撕开盘面上全部「胶带封印猫」的封箱胶带！
      const peeledIds: string[] = [];
      for (const c of state.cats) {
        if (c.taped) {
          c.taped = false;
          peeledIds.push(c.id);
        }
      }
      if (peeledIds.length > 0) {
        events.push({
          type: 'cat_tape_peeled',
          catIds: peeledIds,
        });
      }
      continue;
    }

    const needed = activeBox.capacity - activeBox.filled;
    if (needed <= 0) continue;

    let matchSlotIdx = state.slots.findIndex((s) => s.color === activeBox.color);
    if (matchSlotIdx === -1) {
      break;
    }

    while (matchSlotIdx !== -1 && activeBox.filled < activeBox.capacity) {
      const [slotCat] = state.slots.splice(matchSlotIdx, 1);
      if (!slotCat) break;
      activeBox.filled += 1;
      state.packedCatsCount += 1;
      events.push({
        type: 'cat_entered_box',
        catId: slotCat.id,
        boxId: activeBox.id,
        color: slotCat.color,
        fromSlotIndex: matchSlotIdx,
        filled: activeBox.filled,
        capacity: activeBox.capacity,
      });
      matchSlotIdx = state.slots.findIndex((s) => s.color === activeBox.color);
    }

    if (activeBox.filled < activeBox.capacity) {
      break;
    }
  }
}

/**
 * 判定当前盘面（含 2 格临时缓冲槽）是否仍有「可直接飞入当前打开纸箱」的合法同色猫
 * （不经过猫垫，允许 5 垫满格绝境反杀）
 */
export function hasDirectBoxMove(state: GameState): boolean {
  const activeBox = state.boxes[state.activeBoxIndex];
  if (!activeBox || activeBox.sealed) return false;
  const buf = state.bufferSlots ?? [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i]!.color === activeBox.color) {
      return true;
    }
  }
  for (let i = 0; i < state.cats.length; i++) {
    const c = state.cats[i]!;
    if (c.sleeping || c.taped || c.paperBag) continue;
    if (c.color !== activeBox.color) continue;
    if (checkForwardRayBlock(state, c).clear) {
      return true;
    }
  }
  return false;
}

export function canEvacuateTrayCats(state: GameState): boolean {
  return (
    state.status === 'playing' &&
    state.slots.length > 0 &&
    (state.bufferSlots?.length ?? 0) === 0 &&
    (state.evacuateUsed ?? 0) < (state.maxEvacuate ?? MAX_EVACUATE_PER_LEVEL)
  );
}

/**
 * 主动道具「移出 2 猫」：
 * - 硬上限 2 格缓冲槽，非空时禁止叠加使用，单局限用 1 次（独立于死局复活额度）；
 * - 优先移出离当前/后续箱需求最远的猫到 bufferSlots；
 * - 缓冲槽内猫咪绝不自动吸入纸箱，必须由玩家手动点按同色入箱。
 */
export function evacuateTrayCats(state: GameState, count = 2): TransitionResult {
  if (!canEvacuateTrayCats(state)) {
    return { state, changed: false, events: [] };
  }
  const moveCount = Math.min(
    Math.max(1, Math.floor(count)),
    MAX_BUFFER_SLOTS,
    state.slots.length
  );
  const nextState = cloneGameState(state);

  const nextBoxRank = (color: CatBreedId): number => {
    const idx = nextState.boxes.findIndex(
      (b, i) => i >= nextState.activeBoxIndex && b.color === color
    );
    return idx === -1 ? 999 : idx;
  };

  // 按距离当前需求的远近排序（最不急需的优先移入缓冲槽，给暂存垫腾出周转空间）
  const ranked = nextState.slots
    .map((s, idx) => ({ idx, rank: nextBoxRank(s.color) }))
    .sort((a, b) => b.rank - a.rank || b.idx - a.idx);

  const pickIndices = ranked
    .slice(0, moveCount)
    .map((item) => item.idx)
    .sort((a, b) => b - a);

  const movedCats: SlotCat[] = [];
  for (let i = 0; i < pickIndices.length; i++) {
    const [removed] = nextState.slots.splice(pickIndices[i]!, 1);
    if (removed) {
      movedCats.push(removed);
    }
  }
  movedCats.reverse();
  nextState.bufferSlots.push(...movedCats);
  nextState.evacuateUsed += 1;

  return {
    state: nextState,
    changed: true,
    events: [{ type: 'tray_evacuated', movedCats: movedCats.map((c) => ({ ...c })) }],
  };
}

/**
 * 手动点按临时缓冲槽中的猫咪：
 * - 仅当与当前打开纸箱同色时直飞入箱（并可触发连消与封箱）；
 * - 异色点按返回 buffer_cat_rejected（轻震拒绝，不改变状态）。
 */
export function tapBufferCat(state: GameState, bufferIndex: number): TransitionResult {
  if (state.status !== 'playing') {
    return { state, changed: false, events: [] };
  }
  const buf = state.bufferSlots ?? [];
  if (bufferIndex < 0 || bufferIndex >= buf.length) {
    return { state, changed: false, events: [] };
  }
  const target = buf[bufferIndex]!;
  const activeBox = state.boxes[state.activeBoxIndex];
  if (!activeBox || activeBox.sealed || activeBox.color !== target.color) {
    return {
      state,
      changed: false,
      events: [
        {
          type: 'buffer_cat_rejected',
          catId: target.id,
          bufferIndex,
          color: target.color,
        },
      ],
    };
  }

  const nextState = cloneGameState(state);
  const events: GameEvent[] = [];
  const [moved] = nextState.bufferSlots.splice(bufferIndex, 1);
  if (!moved) {
    return { state, changed: false, events: [] };
  }

  nextState.moveCount += 1;
  nextState.moveHistory.push(`buffer:${moved.id}`);
  const box = nextState.boxes[nextState.activeBoxIndex]!;
  box.filled += 1;
  nextState.packedCatsCount += 1;

  events.push({
    type: 'buffer_cat_entered_box',
    catId: moved.id,
    bufferIndex,
    boxId: box.id,
    color: moved.color,
  });
  events.push({
    type: 'cat_entered_box',
    catId: moved.id,
    boxId: box.id,
    color: moved.color,
    filled: box.filled,
    capacity: box.capacity,
  });

  if (box.filled >= box.capacity) {
    advanceAndDrainBoxes(nextState, events);
  }

  if (nextState.activeBoxIndex >= nextState.boxes.length) {
    nextState.status = 'won';
    events.push({ type: 'game_won' });
  } else if (
    nextState.slots.length >= nextState.maxSlots &&
    nextState.status === 'playing' &&
    !hasDirectBoxMove(nextState)
  ) {
    nextState.status = 'lost';
    events.push({ type: 'game_lost' });
  }

  return { state: nextState, changed: true, events };
}

export function tapGridCell(state: GameState, x: number, y: number): TransitionResult {
  const cat = findCatAtCell(state, x, y);
  if (!cat) {
    return { state, changed: false, events: [] };
  }
  return tapCat(state, cat.id, { x, y });
}

export function tapCat(
  state: GameState,
  catId: string,
  tappedCell?: GridCell
): TransitionResult {
  if (state.status !== 'playing') {
    return { state, changed: false, events: [] };
  }

  const catIndex = state.cats.findIndex((c) => c.id === catId);
  if (catIndex === -1) {
    return { state, changed: false, events: [] };
  }

  const nextState = cloneGameState(state);
  const events: GameEvent[] = [];
  const cat = nextState.cats[catIndex]!;
  const recordCell = tappedCell ? { ...tappedCell } : { ...cat.head };

  // 1. 呼呼睡猫 / 胶带封印猫不可直接点击溜出
  if (cat.sleeping) {
    nextState.blockedTapCoords.push(recordCell);
    events.push({
      type: 'cat_sleeping_tapped',
      catId: cat.id,
      cell: recordCell,
    });
    return { state: nextState, changed: false, events };
  }

  if (cat.taped) {
    nextState.blockedTapCoords.push(recordCell);
    events.push({
      type: 'cat_taped_tapped',
      catId: cat.id,
      cell: recordCell,
    });
    return { state: nextState, changed: false, events };
  }

  // 2. 检测前方射线阻挡
  const rayCheck = checkForwardRayBlock(nextState, cat);
  if (!rayCheck.clear) {
    nextState.blockedTapCoords.push(recordCell);
    const wokeCatIds: string[] = [];

    // 被后方猫撞屁股回弹时惊醒呼呼睡猫！
    if (rayCheck.blockerCat && rayCheck.blockerCat.sleeping) {
      rayCheck.blockerCat.sleeping = false;
      wokeCatIds.push(rayCheck.blockerCat.id);
      nextState.moveCount += 1;
      nextState.moveHistory.push(`bump:${cat.id}->${rayCheck.blockerCat.id}`);
    }

    events.push({
      type: 'cat_blocked_bump',
      catId: cat.id,
      direction: cat.direction,
      hitCell: rayCheck.hitCell ?? { ...cat.head },
      blockerCatId: rayCheck.blockerCat?.id,
      blockerTunnelId: rayCheck.blockerTunnel?.id,
      wokeCatIds,
    });

    for (const wokeId of wokeCatIds) {
      events.push({
        type: 'cat_woke_up',
        catId: wokeId,
        reason: 'bumped',
      });
    }

    return {
      state: nextState,
      changed: wokeCatIds.length > 0,
      events,
    };
  }

  // 3. 前方无挡：猫咪沿头朝向溜出
  const fromCells = getCatCells(cat);
  nextState.cats.splice(catIndex, 1);
  nextState.moveCount += 1;
  nextState.moveHistory.push(cat.id);

  // 邻格有猫溜过时惊醒呼呼睡猫
  const slipPathSet = new Set<string>();
  for (const c of fromCells) slipPathSet.add(`${c.x},${c.y}`);
  for (const c of rayCheck.rayCells) slipPathSet.add(`${c.x},${c.y}`);

  for (const other of nextState.cats) {
    if (!other.sleeping) continue;
    const otherCells = getCatCells(other);
    const adjacentToSlip = otherCells.some(
      (oc) =>
        slipPathSet.has(`${oc.x + 1},${oc.y}`) ||
        slipPathSet.has(`${oc.x - 1},${oc.y}`) ||
        slipPathSet.has(`${oc.x},${oc.y + 1}`) ||
        slipPathSet.has(`${oc.x},${oc.y - 1}`)
    );
    if (adjacentToSlip) {
      other.sleeping = false;
      events.push({
        type: 'cat_woke_up',
        catId: other.id,
        reason: 'adjacent_pass',
      });
    }
  }

  // 盘面连锁反应：猫隧道自动钻出 + 钻纸袋猫首次无挡亮色
  resolveBoardReactions(nextState, events);

  // 4. 判定直飞当前打开纸箱 还是 进入猫垫暂存位
  const activeBox = nextState.boxes[nextState.activeBoxIndex];
  if (activeBox && activeBox.color === cat.color) {
    events.push({
      type: 'cat_slid_out',
      catId: cat.id,
      color: cat.color,
      length: cat.length,
      fromCells,
      rayCells: rayCheck.rayCells,
      direction: cat.direction,
      destination: 'box',
      boxId: activeBox.id,
    });

    activeBox.filled += 1;
    nextState.packedCatsCount += 1;
    events.push({
      type: 'cat_entered_box',
      catId: cat.id,
      boxId: activeBox.id,
      color: cat.color,
      filled: activeBox.filled,
      capacity: activeBox.capacity,
    });

    if (activeBox.filled >= activeBox.capacity) {
      advanceAndDrainBoxes(nextState, events);
    }
  } else {
    // 猫垫已满格（绝境反杀态）：拒绝异色猫入垫，仅允许点击同色无挡猫直飞入箱！
    if (nextState.slots.length >= nextState.maxSlots) {
      return {
        state,
        changed: false,
        events: [{ type: 'slots_full_need_match', catId: cat.id }],
      };
    }

    const slotIndex = nextState.slots.length;
    const slotCat: SlotCat = {
      id: cat.id,
      color: cat.color,
      length: cat.length,
    };
    nextState.slots.push(slotCat);
    events.push({
      type: 'cat_slid_out',
      catId: cat.id,
      color: cat.color,
      length: cat.length,
      fromCells,
      rayCells: rayCheck.rayCells,
      direction: cat.direction,
      destination: 'slot',
      slotIndex,
    });

    if (nextState.slots.length >= nextState.maxSlots) {
      // 若盘面仍有可直接进当前箱的同色无挡猫，不强制判负，允许玩家绝境反杀！
      if (!hasDirectBoxMove(nextState)) {
        nextState.status = 'lost';
        events.push({ type: 'game_lost' });
        return { state: nextState, changed: true, events };
      }
      events.push({
        type: 'warning_triggered',
        occupied: nextState.slots.length,
        maxSlots: nextState.maxSlots,
      });
    } else if (nextState.slots.length === nextState.maxSlots - 1) {
      events.push({
        type: 'warning_triggered',
        occupied: nextState.slots.length,
        maxSlots: nextState.maxSlots,
      });
    }
  }

  // 5. 通关或真实死局判定
  if (nextState.activeBoxIndex >= nextState.boxes.length) {
    nextState.status = 'won';
    events.push({ type: 'game_won' });
  } else if (
    nextState.slots.length >= nextState.maxSlots &&
    nextState.status === 'playing' &&
    !hasDirectBoxMove(nextState)
  ) {
    nextState.status = 'lost';
    events.push({ type: 'game_lost' });
  }

  return { state: nextState, changed: true, events };
}

export function isWarningState(state: GameState): boolean {
  return state.status === 'playing' && state.slots.length >= state.maxSlots - 1;
}

export function canPreUnlockSixthSlot(state: GameState): boolean {
  return (
    state.status === 'playing' &&
    state.maxSlots === 5 &&
    state.slots.length >= 4
  );
}

export function applyPreUnlockSixthSlot(state: GameState): TransitionResult {
  if (!canPreUnlockSixthSlot(state)) {
    return { state, changed: false, events: [] };
  }
  const nextState = cloneGameState(state);
  nextState.maxSlots = 6;
  return {
    state: nextState,
    changed: true,
    events: [{ type: 'sixth_slot_preunlocked' }],
  };
}

/**
 * 死局弹窗仅限 2 项（单关最多复活 2 次）：
 * 1) 【退 2 猫回场边 + 本局永开第 6 垫】
 * 2) 【精准吸猫】（仅当前箱差 1 只封箱时动态出现）
 */
export function getAvailableReviveOptions(state: GameState): ReviveOption[] {
  if (state.status !== 'lost' || state.revivesUsed >= state.maxRevives) {
    return [];
  }

  const isFreeOnce = state.freeReviveAvailable && !state.freeReviveConsumed;
  const options: ReviveOption[] = [];

  if (state.slots.length >= 2) {
    options.push({
      type: 'return_two',
      label: '退 2 猫回场边 + 本局永开第 6 垫',
      description: '腾出猫垫缓冲位，并永久解锁第 6 格应急猫垫',
      isFreeOnce,
    });
  }

  const activeBox = state.boxes[state.activeBoxIndex];
  const hasVisibleBoardMatch = Boolean(
    activeBox &&
      state.cats.some((c) => !c.paperBag && c.color === activeBox.color)
  );
  if (
    activeBox &&
    activeBox.capacity - activeBox.filled === 1 &&
    hasVisibleBoardMatch
  ) {
    options.push({
      type: 'magnet',
      label: '精准吸猫',
      description: '直接吸走盘面 1 只明牌同色猫立即封箱，触发下一箱连消',
      isFreeOnce,
    });
  }

  return options;
}

export function getCandidateEdgePlacements(
  state: GameState,
  length: CatLength
): Array<{ head: GridCell; direction: Direction; cells: GridCell[] }> {
  const occupied = new Set<string>();
  for (const c of state.cats) {
    for (const cell of getCatCells(c)) {
      occupied.add(`${cell.x},${cell.y}`);
    }
  }
  for (const t of state.tunnels) {
    occupied.add(`${t.pos.x},${t.pos.y}`);
    if (t.queue.length > 0) {
      const fp = getTunnelSpawnFootprint(t, t.queue[0]!.length);
      for (const cell of fp.cells) {
        occupied.add(`${cell.x},${cell.y}`);
      }
    }
  }

  const candidates: Array<{
    head: GridCell;
    direction: Direction;
    cells: GridCell[];
    priority: number;
  }> = [];

  // 优先放在四条场边且头朝外（0 射线阻挡，绝不产生拓扑死锁）
  for (let y = 0; y < state.rows; y++) {
    // 左边缘朝左
    candidates.push({
      head: { x: 0, y },
      direction: 'left',
      cells: getCatCells({ head: { x: 0, y }, direction: 'left', length }),
      priority: 0,
    });
    // 右边缘朝右
    candidates.push({
      head: { x: state.cols - 1, y },
      direction: 'right',
      cells: getCatCells({
        head: { x: state.cols - 1, y },
        direction: 'right',
        length,
      }),
      priority: 0,
    });
  }

  for (let x = 0; x < state.cols; x++) {
    // 上边缘朝上
    candidates.push({
      head: { x, y: 0 },
      direction: 'up',
      cells: getCatCells({ head: { x, y: 0 }, direction: 'up', length }),
      priority: 0,
    });
    // 下边缘朝下
    candidates.push({
      head: { x, y: state.rows - 1 },
      direction: 'down',
      cells: getCatCells({
        head: { x, y: state.rows - 1 },
        direction: 'down',
        length,
      }),
      priority: 0,
    });
  }

  // 次选：紧贴边缘沿边顺向且前方无挡的位置
  const dirs: Direction[] = ['up', 'down', 'left', 'right'];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      const onPerimeter =
        x === 0 || x === state.cols - 1 || y === 0 || y === state.rows - 1;
      if (!onPerimeter) continue;
      for (const direction of dirs) {
        const cells = getCatCells({ head: { x, y }, direction, length });
        candidates.push({
          head: { x, y },
          direction,
          cells,
          priority: 1,
        });
      }
    }
  }

  // 兜底：任意合法空格且前方射线无猫阻挡的位置
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      for (const direction of dirs) {
        const cells = getCatCells({ head: { x, y }, direction, length });
        candidates.push({
          head: { x, y },
          direction,
          cells,
          priority: 2,
        });
      }
    }
  }

  const seen = new Set<string>();
  const scoredValid: Array<{
    head: GridCell;
    direction: Direction;
    cells: GridCell[];
    priority: number;
    rayBlockPenalty: number;
  }> = [];

  // 统计盘面现有猫的前方射线格，优先把退回场边的猫放到不挡任何现有猫出路的角落/安全边缘
  const activeColor = state.boxes[state.activeBoxIndex]?.color;
  const rayHeat = new Map<string, number>();
  for (const c of state.cats) {
    const weight = c.color === activeColor ? 4 : 1;
    for (const r of getForwardRay(state.cols, state.rows, c.head, c.direction)) {
      const k = `${r.x},${r.y}`;
      rayHeat.set(k, (rayHeat.get(k) ?? 0) + weight);
    }
  }

  for (const cand of candidates) {
    const sig = `${cand.head.x},${cand.head.y},${cand.direction}`;
    if (seen.has(sig)) continue;
    seen.add(sig);

    const fits = cand.cells.every(
      (c) => isCellInBounds(state.cols, state.rows, c) && !occupied.has(`${c.x},${c.y}`)
    );
    if (!fits) continue;

    // 确保放置后自身前方射线畅通无阻（可随时再次点出）
    const ray = getForwardRay(state.cols, state.rows, cand.head, cand.direction);
    const rayFree = ray.every((r) => !occupied.has(`${r.x},${r.y}`));
    if (!rayFree && cand.priority > 0) continue;

    let rayBlockPenalty = 0;
    for (const cell of cand.cells) {
      rayBlockPenalty += rayHeat.get(`${cell.x},${cell.y}`) ?? 0;
    }

    scoredValid.push({
      head: cand.head,
      direction: cand.direction,
      cells: cand.cells,
      priority: cand.priority,
      rayBlockPenalty,
    });
  }

  scoredValid.sort(
    (a, b) => a.rayBlockPenalty - b.rayBlockPenalty || a.priority - b.priority
  );

  return scoredValid.map(({ head, direction, cells }) => ({ head, direction, cells }));
}

function prioritizeUpcomingBoxesForSlots(state: GameState): void {
  if (state.activeBoxIndex + 1 >= state.boxes.length || state.slots.length === 0) {
    return;
  }
  const slotCounts = new Map<CatBreedId, number>();
  for (const s of state.slots) {
    slotCounts.set(s.color, (slotCounts.get(s.color) ?? 0) + 1);
  }

  const upcoming = state.boxes.slice(state.activeBoxIndex + 1);
  upcoming.sort((a, b) => {
    const ca = slotCounts.get(a.color) ?? 0;
    const cb = slotCounts.get(b.color) ?? 0;
    return cb - ca;
  });
  state.boxes.splice(state.activeBoxIndex + 1, upcoming.length, ...upcoming);
}

/**
 * 执行复活操作，接受可选的求解校验回调以确保复活后盘面 100% 必有解
 */
export function applyRevive(
  state: GameState,
  option: ReviveOptionType,
  isSolvableVerifier?: (candidate: GameState) => boolean
): TransitionResult {
  const available = getAvailableReviveOptions(state);
  const matched = available.find((o) => o.type === option);
  if (!matched) {
    return { state, changed: false, events: [] };
  }

  const usedFreeRescue = matched.isFreeOnce;

  if (option === 'magnet') {
    const activeBox = state.boxes[state.activeBoxIndex]!;
    // 严格仅吸取盘面明牌可见同色猫（严禁透视吸取 paperBag 盲袋猫与 tunnels.queue 未出洞隐藏猫）
    const boardMatches = state.cats
      .filter((c) => !c.paperBag && c.color === activeBox.color)
      .map((c) => {
        const ray = getForwardRay(state.cols, state.rows, c.head, c.direction);
        let blockers = 0;
        for (const r of ray) {
          if (findCatAtCell(state, r.x, r.y)) blockers += 1;
        }
        return { cat: c, score: blockers * 10 + (c.sleeping ? 5 : 0) };
      })
      .sort((a, b) => b.score - a.score);

    const buildMagnetCandidate = (
      catId: string,
      reorderUpcoming: boolean
    ): { candidate: GameState; events: GameEvent[]; magnetCatId: string } => {
      const cand = cloneGameState(state);
      const events: GameEvent[] = [];
      cand.status = 'playing';
      cand.revivesUsed += 1;
      if (usedFreeRescue) cand.freeReviveConsumed = true;

      const idx = cand.cats.findIndex((c) => c.id === catId);
      const [removed] = cand.cats.splice(idx, 1);
      const magnetCatId = removed!.id;
      resolveBoardReactions(cand, events);

      if (reorderUpcoming) {
        prioritizeUpcomingBoxesForSlots(cand);
      }

      const box = cand.boxes[cand.activeBoxIndex]!;
      box.filled += 1;
      cand.packedCatsCount += 1;
      events.push({
        type: 'cat_entered_box',
        catId: magnetCatId,
        boxId: box.id,
        color: box.color,
        filled: box.filled,
        capacity: box.capacity,
      });

      advanceAndDrainBoxes(cand, events);

      // 若下一箱仍未消解满垫，自动调配最近一个匹配猫垫花色的待开纸箱滑入
      if (cand.slots.length >= cand.maxSlots && cand.activeBoxIndex < cand.boxes.length) {
        const slotColors = new Set(cand.slots.map((s) => s.color));
        const matchBoxIdx = cand.boxes.findIndex(
          (b, idx2) => idx2 > cand.activeBoxIndex && slotColors.has(b.color)
        );
        if (matchBoxIdx !== -1 && cand.boxes[cand.activeBoxIndex]!.filled === 0) {
          const [matchedBox] = cand.boxes.splice(matchBoxIdx, 1);
          cand.boxes.splice(cand.activeBoxIndex, 0, matchedBox!);
          advanceAndDrainBoxes(cand, events);
        }
      }

      if (cand.activeBoxIndex >= cand.boxes.length) {
        cand.status = 'won';
        events.push({ type: 'game_won' });
      }

      events.unshift({
        type: 'revived',
        option: 'magnet',
        revivesUsed: cand.revivesUsed,
        usedFreeRescue,
        magnetCatId,
      });

      return { candidate: cand, events, magnetCatId };
    };

    const candidateCatIds: string[] = boardMatches.map((m) => m.cat.id);

    for (const reorder of [false, true]) {
      for (const catId of candidateCatIds) {
        const built = buildMagnetCandidate(catId, reorder);
        if (built.candidate.status === 'won') {
          return { state: built.candidate, changed: true, events: built.events };
        }
        if (
          built.candidate.slots.length < built.candidate.maxSlots &&
          (!isSolvableVerifier || isSolvableVerifier(built.candidate))
        ) {
          return { state: built.candidate, changed: true, events: built.events };
        }
      }
    }

    // 二级保底：同时开启第 6 垫后再对所有明牌候选逐一复验可解性，未通过验解绝不放行死盘面
    for (const reorder of [false, true]) {
      for (const catId of candidateCatIds) {
        const built = buildMagnetCandidate(catId, reorder);
        built.candidate.maxSlots = 6;
        if (
          built.candidate.status === 'won' ||
          !isSolvableVerifier ||
          isSolvableVerifier(built.candidate)
        ) {
          return { state: built.candidate, changed: true, events: built.events };
        }
      }
    }
    return { state, changed: false, events: [] };
  }

  // Option: 'return_two' — 【退 2 猫回场边 + 本局永开第 6 垫】
  const nextBoxRank = (color: CatBreedId): number => {
    const idx = state.boxes.findIndex(
      (b, i) => i >= state.activeBoxIndex && b.color === color
    );
    return idx === -1 ? 999 : idx;
  };

  // 构建所有槽位对 (i, j)，优先退回离当前需求最远的两只猫
  const slotPairs: Array<[number, number, number]> = [];
  for (let i = 0; i < state.slots.length; i++) {
    for (let j = i + 1; j < state.slots.length; j++) {
      const score =
        nextBoxRank(state.slots[i]!.color) + nextBoxRank(state.slots[j]!.color) + i + j;
      slotPairs.push([i, j, score]);
    }
  }
  slotPairs.sort((a, b) => b[2] - a[2]);

  const tryBuildReturnTwo = (
    pair: [number, number],
    reorderUpcoming: boolean,
    swapUnstartedActiveIfNeeded: boolean
  ): { candidate: GameState; events: GameEvent[] } | null => {
    const [idxA, idxB] = pair;
    const base = cloneGameState(state);
    base.status = 'playing';
    base.maxSlots = 6;
    base.revivesUsed += 1;
    if (usedFreeRescue) base.freeReviveConsumed = true;

    const catB = base.slots.splice(idxB, 1)[0]!;
    const catA = base.slots.splice(idxA, 1)[0]!;

    const placementsA = getCandidateEdgePlacements(base, catA.length).slice(0, 3);
    for (const pA of placementsA) {
      const withA = cloneGameState(base);
      const boardCatA: BoardCat = {
        id: catA.id,
        color: catA.color,
        head: pA.head,
        direction: pA.direction,
        length: catA.length,
        sleeping: false,
        paperBag: false,
      };
      withA.cats.push(boardCatA);

      const placementsB = getCandidateEdgePlacements(withA, catB.length).slice(0, 3);
      for (const pB of placementsB) {
        const withAB = cloneGameState(withA);
        const boardCatB: BoardCat = {
          id: catB.id,
          color: catB.color,
          head: pB.head,
          direction: pB.direction,
          length: catB.length,
          sleeping: false,
          paperBag: false,
        };
        withAB.cats.push(boardCatB);

        const events: GameEvent[] = [];
        if (reorderUpcoming) {
          prioritizeUpcomingBoxesForSlots(withAB);
        }
        if (
          swapUnstartedActiveIfNeeded &&
          withAB.slots.length > 0 &&
          withAB.boxes[withAB.activeBoxIndex]?.filled === 0
        ) {
          const slotColors = new Set(withAB.slots.map((s) => s.color));
          const matchIdx = withAB.boxes.findIndex(
            (b, k) => k > withAB.activeBoxIndex && slotColors.has(b.color)
          );
          if (matchIdx !== -1) {
            const [mBox] = withAB.boxes.splice(matchIdx, 1);
            withAB.boxes.splice(withAB.activeBoxIndex, 0, mBox!);
            advanceAndDrainBoxes(withAB, events);
          }
        }

        if (!isSolvableVerifier || isSolvableVerifier(withAB)) {
          events.unshift({
            type: 'revived',
            option: 'return_two',
            revivesUsed: withAB.revivesUsed,
            usedFreeRescue,
            returnedCats: [boardCatA, boardCatB],
          });
          return { candidate: withAB, events };
        }
      }
    }
    return null;
  };

  const topPairs = slotPairs.slice(0, 4);
  for (const [reorder, swapActive] of [
    [false, false],
    [true, true],
  ] as const) {
    for (const [i, j] of topPairs) {
      const res = tryBuildReturnTwo([i, j], reorder, swapActive);
      if (res) {
        return { state: res.candidate, changed: true, events: res.events };
      }
    }
  }

  // 兜底保活：极端半满深隧道死局下（例如当前箱已填半且剩余目标猫被 4 层隧道阻塞），
  // 仅退 2 猫数学上仍无法腾出足够缓冲位时，自动加退 3~N 只槽位猫到安全场边，确保复活后 100% 必有解！
  if (isSolvableVerifier && state.slots.length >= 3) {
    const slotOrder = state.slots
      .map((s, idx) => ({ idx, rank: nextBoxRank(s.color) }))
      .sort((a, b) => b.rank - a.rank);

    for (let returnCount = 3; returnCount <= state.slots.length; returnCount++) {
      for (const reorder of [false, true]) {
        const cand = cloneGameState(state);
        cand.status = 'playing';
        cand.maxSlots = 6;
        cand.revivesUsed += 1;
        if (usedFreeRescue) cand.freeReviveConsumed = true;

        const pickIndices = slotOrder
          .slice(0, returnCount)
          .map((item) => item.idx)
          .sort((a, b) => b - a);
        const returnedCats: BoardCat[] = [];
        let placedAll = true;

        for (const sIdx of pickIndices) {
          const slotCat = cand.slots.splice(sIdx, 1)[0]!;
          const placement = getCandidateEdgePlacements(cand, slotCat.length)[0];
          if (!placement) {
            placedAll = false;
            break;
          }
          const boardCat: BoardCat = {
            id: slotCat.id,
            color: slotCat.color,
            head: placement.head,
            direction: placement.direction,
            length: slotCat.length,
            sleeping: false,
            paperBag: false,
          };
          cand.cats.push(boardCat);
          returnedCats.push(boardCat);
        }

        if (!placedAll) continue;
        const events: GameEvent[] = [];
        if (reorder) {
          prioritizeUpcomingBoxesForSlots(cand);
          if (
            cand.slots.length > 0 &&
            cand.boxes[cand.activeBoxIndex]?.filled === 0
          ) {
            const slotColors = new Set(cand.slots.map((s) => s.color));
            const matchIdx = cand.boxes.findIndex(
              (b, k) => k > cand.activeBoxIndex && slotColors.has(b.color)
            );
            if (matchIdx !== -1) {
              const [mBox] = cand.boxes.splice(matchIdx, 1);
              cand.boxes.splice(cand.activeBoxIndex, 0, mBox!);
              advanceAndDrainBoxes(cand, events);
            }
          }
        }

        if (isSolvableVerifier(cand)) {
          events.unshift({
            type: 'revived',
            option: 'return_two',
            revivesUsed: cand.revivesUsed,
            usedFreeRescue,
            returnedCats,
          });
          return {
            state: cand,
            changed: true,
            events,
          };
        }
      }
    }
  }

  return { state, changed: false, events: [] };
}
