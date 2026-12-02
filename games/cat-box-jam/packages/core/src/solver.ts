import {
  applyRevive,
  checkForwardRayBlock,
  cloneGameState,
  createGameState,
  getCatCells,
  tapBufferCat,
  tapCat,
} from './engine.ts';
import { createRng } from './rng.ts';
import type {
  BoardCat,
  CatBreedId,
  GameState,
  LevelDefinition,
  ReviveOptionType,
} from './types.ts';

export interface AStarSolveResult {
  solvable: boolean;
  hasTopologicalDeadlock: boolean;
  minPeakSlots: number;
  winningMoves: string[];
  expandedStates: number;
}

export interface GreedySimulationReport {
  runs: number;
  wins: number;
  winRate: number;
  avgRemainingCatsRatioOnLoss: number;
  avgProgressOnLoss: number;
  avgMovesOnWin: number;
}

/**
 * 检测盘面是否存在静态拓扑环路死锁：
 * 若一组猫咪（忽略猫垫容量限制，仅看空间阻挡与唤醒/隧道规则）永远无法全部清空，则存在拓扑死锁。
 */
export function hasBoardTopologicalDeadlock(initialState: GameState): boolean {
  // 在无限暂存位下模拟：每一步任取一只可溜出的猫或可撞醒睡猫的动作，看能否清空所有盘面猫与隧道猫
  const state = cloneGameState(initialState);
  let progress = true;
  let guard = 0;

  while (progress && guard < 200) {
    guard += 1;
    progress = false;

    const activeColor = state.boxes[state.activeBoxIndex]?.color;

    // 优先找可以直接从缓冲槽点入当前打开纸箱的同色猫
    const buf = state.bufferSlots ?? [];
    if (activeColor) {
      const matchBufIdx = buf.findIndex((b) => b.color === activeColor);
      if (matchBufIdx !== -1) {
        (state as { maxSlots: number }).maxSlots = 999;
        const res = tapBufferCat(state, matchBufIdx);
        if (res.changed) {
          Object.assign(state, res.state);
          progress = true;
          continue;
        }
      }
    }

    // 优先找可以直接溜出的醒着且未贴胶带的猫咪（优先匹配当前打开纸箱以尽早触发首箱撕胶带）
    const clearCats = state.cats.filter(
      (c) => !c.sleeping && !c.taped && checkForwardRayBlock(state, c).clear
    );
    clearCats.sort((a, b) => (a.color === activeColor ? 0 : 1) - (b.color === activeColor ? 0 : 1));
    const clearCat = clearCats[0];
    if (clearCat) {
      // 给无限槽位避免因猫垫满而误报空间死锁
      (state as { maxSlots: number }).maxSlots = 999;
      const res = tapCat(state, clearCat.id);
      if (res.changed) {
        Object.assign(state, res.state);
        progress = true;
        continue;
      }
    }

    // 否则找可以撞醒呼呼睡猫的动作（贴胶带猫无法移动）
    const wakeBumper = state.cats.find((c) => {
      if (c.sleeping || c.taped) return false;
      const check = checkForwardRayBlock(state, c);
      return Boolean(!check.clear && check.blockerCat?.sleeping);
    });
    if (wakeBumper) {
      (state as { maxSlots: number }).maxSlots = 999;
      const res = tapCat(state, wakeBumper.id);
      if (res.changed) {
        Object.assign(state, res.state);
        progress = true;
      }
    }
  }

  const remainingTunnel = state.tunnels.reduce((s, t) => s + t.queue.length, 0);
  return state.cats.length > 0 || remainingTunnel > 0 || (state.bufferSlots?.length ?? 0) > 0;
}

function serializeStateKey(state: GameState): string {
  const catsPart = state.cats
    .map((c) => `${c.id}:${c.sleeping ? 1 : 0}${c.taped ? 1 : 0}`)
    .sort()
    .join('|');
  const tunnelsPart = state.tunnels.map((t) => `${t.id}:${t.queue.length}`).join('|');
  const activeFilled = state.boxes[state.activeBoxIndex]?.filled ?? 0;
  const slotsPart = state.slots
    .map((s) => s.color)
    .sort()
    .join(',');
  const bufferPart = (state.bufferSlots ?? [])
    .map((s) => s.color)
    .sort()
    .join(',');
  return `${state.activeBoxIndex}:${activeFilled}#${slotsPart}#${bufferPart}#${catsPart}#${tunnelsPart}`;
}

interface SearchNode {
  state: GameState;
  peakSlots: number;
  moves: string[];
  fScore: number;
}

class MinHeap {
  private data: SearchNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(node: SearchNode): void {
    this.data.push(node);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): SearchNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0]!;
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p]!.fScore <= this.data[i]!.fScore) break;
      const tmp = this.data[p]!;
      this.data[p] = this.data[i]!;
      this.data[i] = tmp;
      i = p;
    }
  }

  private sinkDown(idx: number): void {
    let i = idx;
    const n = this.data.length;
    while (true) {
      let smallest = i;
      const l = i * 2 + 1;
      const r = i * 2 + 2;
      if (l < n && this.data[l]!.fScore < this.data[smallest]!.fScore) {
        smallest = l;
      }
      if (r < n && this.data[r]!.fScore < this.data[smallest]!.fScore) {
        smallest = r;
      }
      if (smallest === i) break;
      const tmp = this.data[i]!;
      this.data[i] = this.data[smallest]!;
      this.data[smallest] = tmp;
      i = smallest;
    }
  }
}

export function getLegalProgressActions(state: GameState): BoardCat[] {
  if (state.status !== 'playing') return [];
  const actions: BoardCat[] = [];
  const slotsFull = state.slots.length >= state.maxSlots;
  const activeBox = state.boxes[state.activeBoxIndex];

  for (const cat of state.cats) {
    if (cat.sleeping || cat.taped) continue;
    const check = checkForwardRayBlock(state, cat);
    if (slotsFull) {
      if (check.clear && !cat.paperBag && activeBox && cat.color === activeBox.color) {
        actions.push(cat);
      }
      continue;
    }
    if (check.clear) {
      actions.push(cat);
    } else if (check.blockerCat && check.blockerCat.sleeping) {
      // 撞屁股唤醒呼呼睡猫是合法推进动作
      actions.push(cat);
    }
  }
  return actions;
}

/**
 * Bot 1：A* 求解器
 * 搜索最优解路径（优先最小化历史峰值占垫数 peakSlots，其次最小化步数）
 */
export function solveStateAStar(
  initialState: GameState,
  options?: { maxExpandedStates?: number; maxAllowedPeakSlots?: number }
): AStarSolveResult {
  const maxExpanded = options?.maxExpandedStates ?? 25000;
  const maxAllowedPeak = options?.maxAllowedPeakSlots ?? initialState.maxSlots;
  const deadlock = hasBoardTopologicalDeadlock(initialState);

  if (deadlock) {
    return {
      solvable: false,
      hasTopologicalDeadlock: true,
      minPeakSlots: 99,
      winningMoves: [],
      expandedStates: 0,
    };
  }

  if (initialState.status === 'won') {
    return {
      solvable: true,
      hasTopologicalDeadlock: false,
      minPeakSlots: initialState.slots.length,
      winningMoves: [],
      expandedStates: 0,
    };
  }

  const heap = new MinHeap();
  const bestSeenPeak = new Map<string, number>();

  const computeF = (st: GameState, peak: number, steps: number): number => {
    const remainingCats =
      st.cats.length +
      (st.bufferSlots?.length ?? 0) +
      st.tunnels.reduce((acc, t) => acc + t.queue.length, 0);
    // 主目标：压低 peakSlots；次目标：更快装完纸箱
    return peak * 1000 + st.slots.length * 40 + remainingCats * 12 + steps;
  };

  const startPeak = initialState.slots.length;
  heap.push({
    state: initialState,
    peakSlots: startPeak,
    moves: [],
    fScore: computeF(initialState, startPeak, 0),
  });
  bestSeenPeak.set(serializeStateKey(initialState), startPeak);

  let expanded = 0;

  while (heap.size > 0 && expanded < maxExpanded) {
    const current = heap.pop()!;
    expanded += 1;

    if (current.state.status === 'won') {
      return {
        solvable: true,
        hasTopologicalDeadlock: false,
        minPeakSlots: current.peakSlots,
        winningMoves: current.moves,
        expandedStates: expanded,
      };
    }

    const activeColor = current.state.boxes[current.state.activeBoxIndex]?.color;

    // 优先尝试点按缓冲槽中与当前打开纸箱同色的猫（动作编码为 buffer:<catId>，不占猫垫直接入箱）
    const curBuf = current.state.bufferSlots ?? [];
    for (let bi = 0; bi < curBuf.length; bi++) {
      const bCat = curBuf[bi]!;
      if (!activeColor || bCat.color !== activeColor) continue;
      const res = tapBufferCat(current.state, bi);
      if (!res.changed || res.state.status === 'lost') continue;
      const nextPeak = Math.max(current.peakSlots, res.state.slots.length);
      if (nextPeak > maxAllowedPeak) continue;

      const key = serializeStateKey(res.state);
      const prevBestPeak = bestSeenPeak.get(key);
      if (prevBestPeak !== undefined && prevBestPeak <= nextPeak) {
        continue;
      }
      bestSeenPeak.set(key, nextPeak);

      const nextMoves = [...current.moves, `buffer:${bCat.id}`];
      heap.push({
        state: res.state,
        peakSlots: nextPeak,
        moves: nextMoves,
        fScore: computeF(res.state, nextPeak, nextMoves.length),
      });
    }

    const actions = getLegalProgressActions(current.state);

    // 贪心剪枝加速：若有可直接飞入当前纸箱且无需占垫的同色无挡猫，且不会错过唤醒邻格睡猫，优先尝试；
    // 为保证完备性（防止某只同色猫需要留着稍后唤醒睡猫），这里只排序不硬裁剪！
    actions.sort((a, b) => {
      const aMatch = a.color === activeColor ? 0 : 1;
      const bMatch = b.color === activeColor ? 0 : 1;
      return aMatch - bMatch;
    });

    for (const actCat of actions) {
      const res = tapCat(current.state, actCat.id);
      if (!res.changed || res.state.status === 'lost') continue;

      const nextPeak = Math.max(current.peakSlots, res.state.slots.length);
      if (nextPeak > maxAllowedPeak) continue;

      const key = serializeStateKey(res.state);
      const prevBestPeak = bestSeenPeak.get(key);
      if (prevBestPeak !== undefined && prevBestPeak <= nextPeak) {
        continue;
      }
      bestSeenPeak.set(key, nextPeak);

      const nextMoves = [...current.moves, actCat.id];
      heap.push({
        state: res.state,
        peakSlots: nextPeak,
        moves: nextMoves,
        fScore: computeF(res.state, nextPeak, nextMoves.length),
      });
    }
  }

  return {
    solvable: false,
    hasTopologicalDeadlock: false,
    minPeakSlots: 99,
    winningMoves: [],
    expandedStates: expanded,
  };
}

export function solveLevelAStar(
  level: LevelDefinition,
  options?: { maxExpandedStates?: number; maxAllowedPeakSlots?: number }
): AStarSolveResult {
  const initialState = createGameState(level);
  return solveStateAStar(initialState, {
    maxExpandedStates: options?.maxExpandedStates ?? 35000,
    maxAllowedPeakSlots: options?.maxAllowedPeakSlots ?? 4,
  });
}

export function isStateSolvable(state: GameState, maxExpandedStates = 12000): boolean {
  if (state.status === 'won') return true;
  if (state.status === 'lost') return false;
  // 5/6 满垫绝境反杀规则下，tapCat 会在满垫且无直进箱猫时直接判 lost，因此真实合法峰值上限为 state.maxSlots
  const res = solveStateAStar(state, {
    maxExpandedStates,
    maxAllowedPeakSlots: state.maxSlots,
  });
  return res.solvable;
}

export function applyVerifiedRevive(
  state: GameState,
  option: ReviveOptionType
): ReturnType<typeof applyRevive> {
  // 统一采用真实合法峰值上限（state.maxSlots），A* 内部天然优先寻找更低峰值路径且耗时可控
  return applyRevive(state, option, (cand) => isStateSolvable(cand, 9000));
}

/**
 * Bot 2：拟人贪心 Bot（单手直觉玩家模型）
 * - 严格遵守信息隐藏：钻纸袋猫 (paperBag === true) 在探头前 Bot 无法偷看其真实颜色！
 * - 直觉策略：
 *   1. 看到能直飞当前打开纸箱的明牌同色无挡猫时，极大概率立即点走入箱；
 *   2. 无直配猫时，观察 1 层视线（谁挡住了当前箱同色明牌猫、谁匹配下一箱预览、谁能撞醒/溜醒睡猫），
 *      叠加人类单手点按外圈猫的随机冲动噪声（Softmax 采样），模拟真实玩家误占猫垫导致 80% 进度惜败的体验。
 */
export function simulateGreedyBot(
  level: LevelDefinition,
  runs = 320,
  seedInput: string | number = `greedy-${level.id}`
): GreedySimulationReport {
  const rng = createRng(seedInput);
  let wins = 0;
  let lossRemainingRatioSum = 0;
  let lossProgressSum = 0;
  let lossCount = 0;
  let winMovesSum = 0;

  for (let episode = 0; episode < runs; episode++) {
    let state = createGameState(level);
    let safety = 0;

    while (state.status === 'playing' && safety < 200) {
      safety += 1;
      const actions = getLegalProgressActions(state);
      if (actions.length === 0) {
        state.status = 'lost';
        break;
      }

      const activeBox = state.boxes[state.activeBoxIndex];
      const nextBox = state.boxes[state.activeBoxIndex + 1];
      const activeColor: CatBreedId | undefined = activeBox?.color;
      const nextColor: CatBreedId | undefined = nextBox?.color;

      // 找出盘面上明牌可见（非纸袋隐藏）且属于当前打开纸箱颜色的目标猫占格集合
      const visibleTargetBlockerIds = new Set<string>();
      for (const c of state.cats) {
        if (c.paperBag || c.color !== activeColor) continue;
        const check = checkForwardRayBlock(state, c);
        if (!check.clear && check.blockerCat) {
          visibleTargetBlockerIds.add(check.blockerCat.id);
        }
      }

      const weights: number[] = actions.map((cat) => {
        const rayCheck = checkForwardRayBlock(state, cat);
        const isWakeBump = !rayCheck.clear && Boolean(rayCheck.blockerCat?.sleeping);

        if (isWakeBump) {
          const targetCat = rayCheck.blockerCat!;
          if (!targetCat.paperBag && targetCat.color === activeColor) {
            return 14.0;
          }
          return 2.4;
        }

        // 钻纸袋猫在未探头前不可能无挡（探头后 paperBag 已为 false），此处仍做严谨保护
        const knownColor = cat.paperBag ? null : cat.color;

        // 1. 直接匹配当前打开纸箱：人类看到同色猫几乎必点！
        if (knownColor === activeColor) {
          return 65.0;
        }

        let score = 1.0;

        // 2. 1 层直觉：这只猫正面挡住了某只当前箱所需的明牌猫
        if (visibleTargetBlockerIds.has(cat.id)) {
          score += 2.6;
        }

        // 3. 瞥一眼传送带下一只预览箱的颜色
        if (knownColor && knownColor === nextColor) {
          // 如果猫垫上已经有同色猫，凑对意愿稍强；若已接近满垫则更谨慎
          score += state.slots.length >= 3 ? 1.8 : 1.1;
        }

        // 4. 人类对顺路溜醒邻格睡猫或揭开牛皮纸袋猫有好奇心倾向
        const fromCells = getCatCells(cat);
        const pathKeys = new Set<string>(
          [...fromCells, ...rayCheck.rayCells].map((p) => `${p.x},${p.y}`)
        );
        const wakesAdjacent = state.cats.some(
          (other) =>
            other.sleeping &&
            getCatCells(other).some(
              (oc) =>
                pathKeys.has(`${oc.x + 1},${oc.y}`) ||
                pathKeys.has(`${oc.x - 1},${oc.y}`) ||
                pathKeys.has(`${oc.x},${oc.y + 1}`) ||
                pathKeys.has(`${oc.x},${oc.y - 1}`)
            )
        );
        if (wakesAdjacent) {
          score += 1.5;
        }

        const revealsBag = state.cats.some((other) => {
          if (!other.paperBag) return false;
          const ch = checkForwardRayBlock(state, other);
          return ch.blockerCat?.id === cat.id;
        });
        if (revealsBag) {
          score += 1.3;
        }

        // 5. 边缘顺手度噪声（人类单手拇指偏爱点靠近外圈的大猫）
        if (cat.length === 3) {
          score += 0.25;
        }

        return score;
      });

      const totalW = weights.reduce((a, b) => a + b, 0);
      let r = rng.next() * totalW;
      let chosen = actions[actions.length - 1]!;
      for (let i = 0; i < actions.length; i++) {
        r -= weights[i]!;
        if (r <= 0) {
          chosen = actions[i]!;
          break;
        }
      }

      const step = tapCat(state, chosen.id);
      state = step.state;
    }

    if (state.status === 'won') {
      wins += 1;
      winMovesSum += state.moveCount;
    } else {
      lossCount += 1;
      const remainingOnBoardAndTunnels =
        state.cats.length + state.tunnels.reduce((s, t) => s + t.queue.length, 0);
      const boardRemainingRatio =
        state.totalCatsCount > 0
          ? remainingOnBoardAndTunnels / state.totalCatsCount
          : 0;
      // 统计死局时盘面（含隧道）剩余猫比例（例如剩 20% 猫 = 已推进 80% 盘面进度惜败）
      lossRemainingRatioSum += boardRemainingRatio;
      lossProgressSum += 1 - boardRemainingRatio;
    }
  }

  return {
    runs,
    wins,
    winRate: wins / runs,
    avgRemainingCatsRatioOnLoss: lossCount > 0 ? lossRemainingRatioSum / lossCount : 0,
    avgProgressOnLoss: lossCount > 0 ? lossProgressSum / lossCount : 1,
    avgMovesOnWin: wins > 0 ? winMovesSum / wins : 0,
  };
}

/**
 * Bot 3：聪明人类前瞻 Bot（真实高玩/专注休闲玩家模型）
 * - 严格遵守信息隐藏（纸袋未探头不可偷看颜色；blindConveyor 开启时绝不偷看 activeBox+2 以后纸箱）；
 * - 具备真实人类 2 层规划能力：
 *   1. 有直配当前箱的无挡猫时 98% 直接点走入箱；
 *   2. 否则追踪 2 层阻挡链（直接挡住当前箱目标猫、或挡住“挡路猫”的猫），优先清障；
 *   3. 猫垫尚宽裕时兼顾下一箱预览色，临近 4/5 预警时强避开无用废色猫；
 *   4. 仅在最高分 2 个候选间加入轻微人类失误扰动，用以校准真正有思考张力的波浪难度曲线。
 */
export function simulateSmartHumanBot(
  level: LevelDefinition,
  runs = 160,
  seedInput: string | number = `smart-${level.id}`
): GreedySimulationReport {
  const rng = createRng(seedInput);
  let wins = 0;
  let lossRemainingRatioSum = 0;
  let lossProgressSum = 0;
  let lossCount = 0;
  let winMovesSum = 0;

  for (let episode = 0; episode < runs; episode++) {
    let state = createGameState(level);
    let safety = 0;

    while (state.status === 'playing' && safety < 260) {
      safety += 1;
      const actions = getLegalProgressActions(state);
      if (actions.length === 0) {
        state.status = 'lost';
        break;
      }

      const activeBox = state.boxes[state.activeBoxIndex];
      const nextBox = state.boxes[state.activeBoxIndex + 1];
      const thirdBox = state.blindConveyor ? undefined : state.boxes[state.activeBoxIndex + 2];
      const activeColor = activeBox?.color;
      const nextColor = nextBox?.color;
      const thirdColor = thirdBox?.color;

      // 1) 若存在能直飞当前打开纸箱的无挡明牌猫，98% 概率直接点走
      const directMatches = actions.filter((cat) => {
        if (cat.paperBag || cat.color !== activeColor) return false;
        return checkForwardRayBlock(state, cat).clear;
      });
      if (directMatches.length > 0 && rng.next() < 0.98) {
        const picked = directMatches[Math.floor(rng.next() * directMatches.length)]!;
        state = tapCat(state, picked.id).state;
        continue;
      }

      // 2) 构建 2 层阻挡图：谁挡住了当前箱所需明牌猫（layer1），谁又挡住了 layer1（layer2）
      const layer1Blockers = new Set<string>();
      const layer2Blockers = new Set<string>();
      const targetCats = state.cats.filter(
        (c) => !c.paperBag && !c.taped && c.color === activeColor
      );
      for (const tc of targetCats) {
        const ch = checkForwardRayBlock(state, tc);
        if (!ch.clear && ch.blockerCat) {
          layer1Blockers.add(ch.blockerCat.id);
        }
      }
      for (const l1Id of layer1Blockers) {
        const l1Cat = state.cats.find((c) => c.id === l1Id);
        if (!l1Cat) continue;
        const ch = checkForwardRayBlock(state, l1Cat);
        if (!ch.clear && ch.blockerCat) {
          layer2Blockers.add(ch.blockerCat.id);
        }
      }

      const slotsLeft = state.maxSlots - state.slots.length;
      const scored = actions.map((cat) => {
        const rayCheck = checkForwardRayBlock(state, cat);
        const isWakeBump = !rayCheck.clear && Boolean(rayCheck.blockerCat?.sleeping);
        let score = 0;

        if (isWakeBump) {
          const target = rayCheck.blockerCat!;
          score += !target.paperBag && target.color === activeColor ? 26 : 9;
          return { cat, score };
        }

        const knownColor = cat.paperBag ? null : cat.color;
        if (knownColor === activeColor) {
          score += 60;
        }
        if (layer1Blockers.has(cat.id)) {
          score += 18;
        } else if (layer2Blockers.has(cat.id)) {
          score += 8;
        }

        // 结合剩余空猫垫数，评估提前垫下一箱/下下箱颜色的收益与风险
        if (knownColor && knownColor === nextColor) {
          score += slotsLeft >= 3 ? 11 : slotsLeft === 2 ? 7 : 2;
        } else if (knownColor && thirdColor && knownColor === thirdColor) {
          score += slotsLeft >= 4 ? 4 : -2;
        } else if (knownColor !== activeColor) {
          // 非近箱废色：剩余猫垫紧张时强力避让
          score -= slotsLeft <= 2 ? 12 : 3;
        }

        // 顺手唤醒邻格睡猫或掀开牛皮纸袋有额外信息收益
        const fromCells = getCatCells(cat);
        const pathKeys = new Set<string>(
          [...fromCells, ...rayCheck.rayCells].map((p) => `${p.x},${p.y}`)
        );
        const wakesActiveSleep = state.cats.some(
          (other) =>
            other.sleeping &&
            !other.paperBag &&
            other.color === activeColor &&
            getCatCells(other).some(
              (oc) =>
                pathKeys.has(`${oc.x + 1},${oc.y}`) ||
                pathKeys.has(`${oc.x - 1},${oc.y}`) ||
                pathKeys.has(`${oc.x},${oc.y + 1}`) ||
                pathKeys.has(`${oc.x},${oc.y - 1}`)
            )
        );
        if (wakesActiveSleep) score += 16;

        const revealsBag = state.cats.some((other) => {
          if (!other.paperBag) return false;
          const ch = checkForwardRayBlock(state, other);
          return ch.blockerCat?.id === cat.id;
        });
        if (revealsBag) score += 5;

        // 轻微人类直觉波动
        score += (rng.next() - 0.5) * 3.6;
        return { cat, score };
      });

      scored.sort((a, b) => b.score - a.score);
      // 84% 选最高分最优直觉，16% 选次优（模拟真实玩家非机器完美计算）
      const chosen =
        scored.length > 1 && rng.next() < 0.16 ? scored[1]!.cat : scored[0]!.cat;
      state = tapCat(state, chosen.id).state;
    }

    if (state.status === 'won') {
      wins += 1;
      winMovesSum += state.moveCount;
    } else {
      lossCount += 1;
      const remainingOnBoardAndTunnels =
        state.cats.length + state.tunnels.reduce((s, t) => s + t.queue.length, 0);
      const boardRemainingRatio =
        state.totalCatsCount > 0
          ? remainingOnBoardAndTunnels / state.totalCatsCount
          : 0;
      lossRemainingRatioSum += boardRemainingRatio;
      lossProgressSum += 1 - boardRemainingRatio;
    }
  }

  return {
    runs,
    wins,
    winRate: wins / runs,
    avgRemainingCatsRatioOnLoss: lossCount > 0 ? lossRemainingRatioSum / lossCount : 0,
    avgProgressOnLoss: lossCount > 0 ? lossProgressSum / lossCount : 1,
    avgMovesOnWin: wins > 0 ? winMovesSum / wins : 0,
  };
}
