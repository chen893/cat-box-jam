import {
  checkForwardRayBlock,
  createGameState,
  getCatCells,
  getForwardRay,
  getTunnelSpawnFootprint,
  isCellInBounds,
} from './engine.ts';
import { createRng, type Rng } from './rng.ts';
import { simulateGreedyBot, solveLevelAStar } from './solver.ts';
import {
  ALL_BREEDS,
  type BoardCat,
  type BoxCapacity,
  type BoxSpec,
  type CatBreedId,
  type CatLength,
  type CatTunnel,
  type DifficultyTier,
  type Direction,
  type GridCell,
  type LevelDefinition,
  type TunnelQueuedCat,
} from './types.ts';

export interface GeneratorBlueprint {
  id: string;
  levelNumber: number;
  title: string;
  subtitle: string;
  tier: DifficultyTier;
  cols: number;
  rows: number;
  boxCapacities: BoxCapacity[];
  breedCount: number;
  sleepingCount: number;
  tunnelSpecs: Array<{ queueLengths: CatLength[] }>;
  paperBagCount: number;
  /** Lv.21+ 胶带封印猫数量（封满第 1 个箱子自动撕开解封） */
  tapedCount?: number;
  /** Lv.26+ 传送带是否开启盲盒视野（仅展示当前 + 下 1 箱） */
  blindConveyor?: boolean;
  /** 控制颜色打乱强度（0 = 顺滑浅层，1 = 高迷惑性深埋） */
  scrambleIntensity: number;
  /** 期望偏向阻挡深度的权重 */
  blockerWeight: number;
  firstDeadEndFreeRevive?: boolean;
}

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

function cellKey(c: GridCell): string {
  return `${c.x},${c.y}`;
}

function tryPlaceEdgeTunnel(
  cols: number,
  rows: number,
  maxQueueLen: CatLength,
  occupiedCells: Set<string>,
  forbiddenRayCells: Set<string>,
  rng: Rng,
  tunnelIndex: number
): CatTunnel | null {
  const candidates: Array<{ pos: GridCell; direction: Direction }> = [];

  for (let x = 1; x < cols - 1; x++) {
    candidates.push({ pos: { x, y: 0 }, direction: 'down' });
    candidates.push({ pos: { x, y: rows - 1 }, direction: 'up' });
  }
  for (let y = 1; y < rows - 1; y++) {
    candidates.push({ pos: { x: 0, y }, direction: 'right' });
    candidates.push({ pos: { x: cols - 1, y }, direction: 'left' });
  }

  for (const cand of rng.shuffle(candidates)) {
    const tKey = cellKey(cand.pos);
    if (occupiedCells.has(tKey) || forbiddenRayCells.has(tKey)) continue;

    const fp = getTunnelSpawnFootprint(cand, maxQueueLen);
    const fpValid = fp.cells.every(
      (c) => isCellInBounds(cols, rows, c) && !occupiedCells.has(cellKey(c))
    );
    if (!fpValid) continue;

    return {
      id: `tunnel-${tunnelIndex + 1}`,
      pos: cand.pos,
      direction: cand.direction,
      queue: [],
    };
  }
  return null;
}

/**
 * 逆向/拓扑序防死锁盘面构造器：
 * 按预定可解出场顺序 k = 0..N-1 依次放猫：
 * - 新猫 C_k 绝不落在任何前序猫 C_j (j < k) 的前方逃逸射线上 -> 保证前序猫一定能先溜走；
 * - 新猫 C_k 自身的前方射线允许穿过前序猫 C_j -> 自然形成无环阻挡 DAG（零拓扑死锁！）。
 */
export function buildCandidateLevelFromSeed(
  blueprint: GeneratorBlueprint,
  seed: string | number
): LevelDefinition | null {
  const rng = createRng(seed);
  const { cols, rows } = blueprint;

  const totalCatsNeeded = blueprint.boxCapacities.reduce<number>((a, b) => a + b, 0);
  const totalTunnelCats = blueprint.tunnelSpecs.reduce(
    (acc, s) => acc + s.queueLengths.length,
    0
  );
  const boardCatsNeeded = totalCatsNeeded - totalTunnelCats;
  if (boardCatsNeeded < 4) return null;

  // 1. 生成纸箱颜色序列（相邻纸箱不重色，增强卡槽轮转感）
  const breeds = rng.shuffle(ALL_BREEDS).slice(0, blueprint.breedCount);
  const boxes: BoxSpec[] = [];
  let prevColor: CatBreedId | null = null;

  for (let i = 0; i < blueprint.boxCapacities.length; i++) {
    const cap = blueprint.boxCapacities[i]!;
    const pool = breeds.filter((b) => b !== prevColor);
    // 确保所有选定品种至少出现一次
    const unused = pool.filter((b) => !boxes.some((bx) => bx.color === b));
    const chosenColor = unused.length > 0 ? rng.pick(unused) : rng.pick(pool);
    prevColor = chosenColor;
    boxes.push({
      id: `box-${i + 1}`,
      color: chosenColor,
      capacity: cap,
    });
  }

  // 2. 放置猫隧道（若有）
  const tunnels: CatTunnel[] = [];
  const tunnelMouthKeys = new Set<string>();
  const occupiedCells = new Set<string>();
  const forbiddenRayCells = new Set<string>();

  for (let ti = 0; ti < blueprint.tunnelSpecs.length; ti++) {
    const spec = blueprint.tunnelSpecs[ti]!;
    const maxLen: CatLength = spec.queueLengths.includes(3) ? 3 : 2;
    const tunnel = tryPlaceEdgeTunnel(
      cols,
      rows,
      maxLen,
      occupiedCells,
      forbiddenRayCells,
      rng,
      ti
    );
    if (!tunnel) return null;
    tunnels.push(tunnel);
    const mKey = cellKey(tunnel.pos);
    tunnelMouthKeys.add(mKey);
    occupiedCells.add(mKey);
  }

  // 3. 若有猫隧道，优先在前序位置放置至少一只压住隧道口前格的阻挡猫（使开局洞口前格被占，腾空后才自动钻出）
  const placedCatsOrdered: Array<{
    id: string;
    head: GridCell;
    direction: Direction;
    length: CatLength;
  }> = [];

  for (let ti = 0; ti < tunnels.length; ti++) {
    const tunnel = tunnels[ti]!;
    const fp = getTunnelSpawnFootprint(tunnel, 2);
    const targetFrontCells = new Set(fp.cells.map(cellKey));

    // 在隧道口前方横向或顺向放一只可自由溜出的猫压住洞口前格
    const blockerCandidates: Array<{
      head: GridCell;
      direction: Direction;
      length: CatLength;
    }> = [];

    for (const length of [2, 3] as CatLength[]) {
      for (const direction of DIRECTIONS) {
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const head = { x, y };
            const cells = getCatCells({ head, direction, length });
            if (!cells.every((c) => isCellInBounds(cols, rows, c))) continue;
            if (cells.some((c) => occupiedCells.has(cellKey(c)))) continue;
            if (cells.some((c) => forbiddenRayCells.has(cellKey(c)))) continue;
            if (!cells.some((c) => targetFrontCells.has(cellKey(c)))) continue;

            const ray = getForwardRay(cols, rows, head, direction);
            if (ray.some((r) => tunnelMouthKeys.has(cellKey(r)))) continue;
            // 同时确保隧道后续钻出猫的前方射线也不会撞到别的隧道口
            blockerCandidates.push({ head, direction, length });
          }
        }
      }
    }

    if (blockerCandidates.length === 0) return null;
    const chosen = rng.pick(blockerCandidates);
    const cells = getCatCells(chosen);
    const ray = getForwardRay(cols, rows, chosen.head, chosen.direction);
    for (const c of cells) occupiedCells.add(cellKey(c));
    for (const r of ray) forbiddenRayCells.add(cellKey(r));
    placedCatsOrdered.push({
      id: `c-${placedCatsOrdered.length + 1}`,
      ...chosen,
    });

    // 重要：隧道钻出猫未来出场后的逃逸射线也加入 forbiddenRayCells，确保后放的深层猫不会反过来死锁隧道新猫！
    const maxQ: CatLength = blueprint.tunnelSpecs[ti]!.queueLengths.includes(3) ? 3 : 2;
    const spawnFp = getTunnelSpawnFootprint(tunnel, maxQ);
    const spawnRay = getForwardRay(cols, rows, spawnFp.head, tunnel.direction);
    if (spawnRay.some((r) => tunnelMouthKeys.has(cellKey(r)))) return null;
    for (const r of spawnRay) forbiddenRayCells.add(cellKey(r));
    // 同时预留隧道钻出格不被“晚于阻挡猫且无法先走”的猫永久卡死：将其加入 forbiddenRayCells 即可保证后续猫不压住钻出位！
    for (const sc of spawnFp.cells) forbiddenRayCells.add(cellKey(sc));
  }

  // 4. 依次按 DAG 顺序放置剩余盘面猫
  while (placedCatsOrdered.length < boardCatsNeeded) {
    const candidates: Array<{
      head: GridCell;
      direction: Direction;
      length: CatLength;
      weight: number;
    }> = [];

    for (const length of [2, 3] as CatLength[]) {
      for (const direction of DIRECTIONS) {
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const head = { x, y };
            const cells = getCatCells({ head, direction, length });
            if (!cells.every((c) => isCellInBounds(cols, rows, c))) continue;
            if (cells.some((c) => occupiedCells.has(cellKey(c)))) continue;
            if (cells.some((c) => forbiddenRayCells.has(cellKey(c)))) continue;

            const ray = getForwardRay(cols, rows, head, direction);
            if (ray.some((r) => tunnelMouthKeys.has(cellKey(r)))) continue;

            // 计算该位置前方穿过了多少已放置前序猫的格子（阻挡层数）
            let hitsExisting = 0;
            for (const r of ray) {
              if (occupiedCells.has(cellKey(r))) hitsExisting += 1;
            }

            const lengthBias =
              boardCatsNeeded >= 16
                ? length === 2
                  ? 1.5
                  : 0.65
                : length === 3
                  ? 1.15
                  : 1.0;
            const blockFactor =
              hitsExisting > 0
                ? 1 + hitsExisting * blueprint.blockerWeight
                : Math.max(0.15, 1.3 - blueprint.blockerWeight * 0.25);

            candidates.push({
              head,
              direction,
              length,
              weight: lengthBias * blockFactor,
            });
          }
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    const totalW = candidates.reduce((s, c) => s + c.weight, 0);
    let r = rng.next() * totalW;
    let picked = candidates[candidates.length - 1]!;
    for (const cand of candidates) {
      r -= cand.weight;
      if (r <= 0) {
        picked = cand;
        break;
      }
    }

    const cells = getCatCells(picked);
    const ray = getForwardRay(cols, rows, picked.head, picked.direction);
    for (const c of cells) occupiedCells.add(cellKey(c));
    for (const rCell of ray) forbiddenRayCells.add(cellKey(rCell));

    placedCatsOrdered.push({
      id: `c-${placedCatsOrdered.length + 1}`,
      head: picked.head,
      direction: picked.direction,
      length: picked.length,
    });
  }

  // 5. 构建总出场槽位序列（盘面猫 + 隧道猫排在中段出场时机），并分配花色以精确控制卡槽博弈强度！
  // 先生成理想顺向颜色池（与 boxes 顺序对齐）
  const orderedColors: CatBreedId[] = [];
  for (const b of boxes) {
    for (let k = 0; k < b.capacity; k++) {
      orderedColors.push(b.color);
    }
  }

  // 根据 scrambleIntensity 执行“前顺后紧”受控花色对调：
  // 前 ~45% 出场位保持顺畅连消建立心流，后 ~55% 集中制造卡槽陷阱，达成「70%~85% 进度惜败高转化死局」！
  const safePrefix = Math.max(
    2,
    Math.min(
      orderedColors.length - 4,
      Math.floor(orderedColors.length * (0.52 - blueprint.scrambleIntensity * 0.16))
    )
  );
  const swapCount = Math.round(orderedColors.length * blueprint.scrambleIntensity * 2.6);
  for (let s = 0; s < swapCount; s++) {
    const startMin = rng.next() < 0.85 ? safePrefix : Math.max(1, safePrefix - 2);
    if (startMin >= orderedColors.length - 1) break;
    const i = rng.int(startMin, orderedColors.length - 2);
    const j = rng.int(i + 1, orderedColors.length - 1);
    const tmp = orderedColors[i]!;
    orderedColors[i] = orderedColors[j]!;
    orderedColors[j] = tmp;
  }

  // 切分给隧道队列（放在颜色序列中后段，契合洞口前猫移走后钻出的节奏）与盘面猫
  const tunnelColorSlices: CatBreedId[][] = [];
  let colorCursor = Math.min(
    placedCatsOrdered.length,
    Math.max(2, Math.floor(orderedColors.length * 0.35))
  );

  const remainingColors = [...orderedColors];
  for (let ti = 0; ti < blueprint.tunnelSpecs.length; ti++) {
    const qLens = blueprint.tunnelSpecs[ti]!.queueLengths;
    const slice: CatBreedId[] = [];
    for (let qi = 0; qi < qLens.length; qi++) {
      const pickAt = Math.min(remainingColors.length - 1, colorCursor);
      const [col] = remainingColors.splice(pickAt, 1);
      slice.push(col!);
    }
    tunnelColorSlices.push(slice);
  }

  const boardCats: BoardCat[] = placedCatsOrdered.map((pc, idx) => ({
    id: pc.id,
    color: remainingColors[idx]!,
    head: pc.head,
    direction: pc.direction,
    length: pc.length,
    sleeping: false,
    paperBag: false,
  }));

  for (let ti = 0; ti < tunnels.length; ti++) {
    const qLens = blueprint.tunnelSpecs[ti]!.queueLengths;
    const qCols = tunnelColorSlices[ti]!;
    const queue: TunnelQueuedCat[] = qLens.map((len, qi) => ({
      id: `tc-${ti + 1}-${qi + 1}`,
      color: qCols[qi]!,
      length: len,
    }));
    tunnels[ti]!.queue = queue;
  }

  // 6. 注入机关 1：呼呼睡猫 (Lv.7+)
  // 选取具备前序邻格溜过猫或前序后方撞臀猫的猫咪设为 sleeping = true
  if (blueprint.sleepingCount > 0) {
    const sleepCandidates: number[] = [];
    for (let idx = 1; idx < boardCats.length; idx++) {
      const target = boardCats[idx]!;
      const targetCells = getCatCells(target);

      // 检查是否有更早序号 j < idx 的猫溜过其邻格，或能撞到它
      const canWake = boardCats.slice(0, idx).some((earlier) => {
        const eCells = getCatCells(earlier);
        const eRay = getForwardRay(cols, rows, earlier.head, earlier.direction);
        const path = [...eCells, ...eRay];
        return targetCells.some((tc) =>
          path.some(
            (p) => Math.abs(tc.x - p.x) + Math.abs(tc.y - p.y) === 1
          )
        );
      });

      if (canWake) {
        sleepCandidates.push(idx);
      }
    }

    const chosenSleep = rng.shuffle(sleepCandidates).slice(0, blueprint.sleepingCount);
    if (chosenSleep.length < blueprint.sleepingCount) {
      return null;
    }
    for (const idx of chosenSleep) {
      boardCats[idx]!.sleeping = true;
    }
  }

  // 7. 注入机关 3：钻纸袋猫 (Lv.16+)
  // 必须满足开局前方确实有阻挡（套牛皮纸袋只露尾，前方阻挡首次清空才探头亮出颜色）
  if (blueprint.paperBagCount > 0) {
    const tempLevel: LevelDefinition = {
      id: blueprint.id,
      levelNumber: blueprint.levelNumber,
      title: blueprint.title,
      subtitle: blueprint.subtitle,
      tier: blueprint.tier,
      cols,
      rows,
      cats: boardCats,
      tunnels,
      boxes,
      firstDeadEndFreeRevive: blueprint.firstDeadEndFreeRevive,
    };
    const tempState = createGameState(tempLevel);

    const bagCandidates: number[] = [];
    for (let idx = 1; idx < boardCats.length; idx++) {
      if (boardCats[idx]!.sleeping) continue; // 不与睡猫重叠在同一只猫上，视觉更纯粹清晰
      const check = checkForwardRayBlock(tempState, tempState.cats[idx]!);
      if (!check.clear) {
        bagCandidates.push(idx);
      }
    }

    if (bagCandidates.length < blueprint.paperBagCount) {
      return null;
    }
    for (const idx of rng.shuffle(bagCandidates).slice(0, blueprint.paperBagCount)) {
      boardCats[idx]!.paperBag = true;
    }
  }

  // 8. 注入机关 4：胶带封印猫 (Lv.21+)
  // 仅从非首箱必需的醒着明牌猫中挑选，确保第 1 个箱子一定能顺畅封箱解封
  const tapedCount = blueprint.tapedCount ?? 0;
  if (tapedCount > 0) {
    const firstBoxColor = boxes[0]?.color;
    const firstBoxCap = boxes[0]?.capacity ?? 2;
    let firstBoxUntapedCount = boardCats.filter(
      (c) => c.color === firstBoxColor && !c.sleeping
    ).length;

    const tapeCandidates: number[] = [];
    for (let idx = 2; idx < boardCats.length; idx++) {
      const c = boardCats[idx]!;
      if (c.sleeping || c.paperBag) continue;
      if (c.color === firstBoxColor && firstBoxUntapedCount <= firstBoxCap) {
        continue;
      }
      tapeCandidates.push(idx);
    }

    if (tapeCandidates.length < tapedCount) {
      return null;
    }
    const chosenTape = rng.shuffle(tapeCandidates).slice(0, tapedCount);
    for (const idx of chosenTape) {
      if (boardCats[idx]!.color === firstBoxColor) {
        if (firstBoxUntapedCount <= firstBoxCap) continue;
        firstBoxUntapedCount -= 1;
      }
      boardCats[idx]!.taped = true;
    }
  }

  return {
    id: blueprint.id,
    levelNumber: blueprint.levelNumber,
    title: blueprint.title,
    subtitle: blueprint.subtitle,
    tier: blueprint.tier,
    cols,
    rows,
    cats: boardCats,
    tunnels,
    boxes,
    firstDeadEndFreeRevive: blueprint.firstDeadEndFreeRevive,
    blindConveyor: Boolean(blueprint.blindConveyor),
  };
}

export function getTierWinRateBounds(tier: DifficultyTier): {
  min: number;
  max: number;
  label: string;
} {
  switch (tier) {
    case 'breeze':
      return { min: 0.35, max: 0.55, label: '爽关 (35%~55%)' };
    case 'standard':
      return { min: 0.1, max: 0.25, label: '标准关 (10%~25%)' };
    case 'crux':
      return { min: 0.01, max: 0.05, label: '卡点关 (1%~5%)' };
  }
}

/**
 * 基于当日日期固定种子生成《每日残局挑战》关卡
 * 在毫秒级内通过轻量级 A* 预筛确保 100% 可解且零拓扑死锁、峰值占垫 <= 4，并具备残局策略深度
 */
export function generateDailyEndgameLevel(
  dateSeed: string,
  options?: { verifyWinRate?: boolean }
): LevelDefinition {
  const baseBlueprint: GeneratorBlueprint = {
    id: `daily-${dateSeed}`,
    levelNumber: 0,
    title: `每日残局 · ${dateSeed}`,
    subtitle: '睡猫 × 猫隧道 × 牛皮纸袋全机关残局试炼',
    tier: 'standard',
    cols: 7,
    rows: 8,
    boxCapacities: [3, 2, 4, 3, 2],
    breedCount: 4,
    sleepingCount: 2,
    tunnelSpecs: [{ queueLengths: [2] }],
    paperBagCount: 2,
    scrambleIntensity: 0.68,
    blockerWeight: 2.3,
  };

  for (let attempt = 0; attempt < 250; attempt++) {
    // 随尝试微调混淆度以快速命中目标胜率带
    const tunedBlueprint: GeneratorBlueprint = {
      ...baseBlueprint,
      scrambleIntensity: 0.45 + (attempt % 9) * 0.06,
      blockerWeight: 1.8 + (attempt % 5) * 0.35,
    };
    const candidate = buildCandidateLevelFromSeed(
      tunedBlueprint,
      `daily:${dateSeed}:${attempt}`
    );
    if (!candidate) continue;

    if (options?.verifyWinRate ?? true) {
      // 先跑 2ms 级 80 局贪心粗筛过滤大部分过易/过难盘，再跑 A* 精确求解，提速 10 倍且结果完全一致
      const quick = simulateGreedyBot(candidate, 80);
      if (
        quick.winRate < 0.08 ||
        quick.winRate > 0.28 ||
        quick.avgRemainingCatsRatioOnLoss > 0.42
      ) {
        continue;
      }
    }

    const astar = solveLevelAStar(candidate, {
      maxExpandedStates: 15000,
      maxAllowedPeakSlots: 4,
    });
    if (!astar.solvable || astar.hasTopologicalDeadlock || astar.minPeakSlots > 4) {
      continue;
    }
    if (astar.minPeakSlots < 2) {
      continue; // 确保残局具备真实卡槽博弈而非无脑平推
    }

    if (options?.verifyWinRate ?? true) {
      const full = simulateGreedyBot(candidate, 320);
      if (
        full.winRate < 0.1 ||
        full.winRate > 0.25 ||
        full.avgRemainingCatsRatioOnLoss > 0.42
      ) {
        continue;
      }
    }

    return candidate;
  }

  throw new Error(`Failed to synthesize verified daily endgame for seed ${dateSeed}`);
}
