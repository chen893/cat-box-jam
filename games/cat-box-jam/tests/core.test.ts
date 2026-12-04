import { describe, expect, it } from 'vitest';
import {
  applyExpandDockRevive,
  applyVerifiedExpandDockRevive,
  canExpandDock,
  CONTAINER_SKINS,
  createGameState,
  encodeChallengeToken,
  getAvailableReviveOptions,
  VERIFIED_DAILY_POOL,
  getDockInspectInfo,
  getMainLevel,
  isContainerUnlocked,
  isStateSolvableHonest,
  LEVEL_CHAPTERS,
  MAIN_LEVELS,
  openCandidateBox,
  parseChallengeToken,
  resolvePropAccessBadge,
  solveLevelHonest,
  solveStateHonest,
  tapCat,
  TelemetryRecorder,
  type LevelDefinition,
} from '@cat-box-jam/core';

function makeBaseTestLevel(): LevelDefinition {
  return {
    id: 'unit-base',
    levelNumber: 1,
    title: '单元测试基础盘',
    tier: 'breeze',
    cols: 6,
    rows: 6,
    cats: [
      { id: 'o-1', color: 'orange', head: { x: 0, y: 0 }, direction: 'left', length: 2 },
      { id: 'o-2', color: 'orange', head: { x: 5, y: 1 }, direction: 'right', length: 3 },
      { id: 'c-1', color: 'calico', head: { x: 0, y: 2 }, direction: 'left', length: 2 },
      { id: 'c-2', color: 'calico', head: { x: 0, y: 3 }, direction: 'left', length: 2 },
      { id: 's-1', color: 'siamese', head: { x: 5, y: 2 }, direction: 'right', length: 2 },
      { id: 's-2', color: 'siamese', head: { x: 5, y: 3 }, direction: 'right', length: 2 },
    ],
    boxes: [
      { id: 'b-1', color: 'orange', capacity: 2 },
      { id: 'b-2', color: 'calico', capacity: 2 },
      { id: 'b-3', color: 'siamese', capacity: 2 },
    ],
  };
}

describe('2.0 核心玩法状态机（3 选 1 开箱 + 双打包台 + 零猫垫）', () => {
  it('严禁 1x1 猫；1x2 与 1x3 猫进箱统一占 1 座，开箱后点击同色无挡猫直飞入箱并自动封箱', () => {
    const invalidLevel = makeBaseTestLevel();
    (invalidLevel.cats[0] as { length: number }).length = 1;
    expect(() => createGameState(invalidLevel)).toThrow(/1x1 cats are forbidden/);

    let state = createGameState(makeBaseTestLevel());
    expect(state.docks.length).toBe(0);
    expect(state.maxDocks).toBe(2);
    expect(state.candidates.length).toBe(3);

    // 未开箱时点猫会触发 cat_need_box 且不改状态
    const noBoxTap = tapCat(state, 'o-1');
    expect(noBoxTap.changed).toBe(false);
    expect(noBoxTap.events[0]?.type).toBe('cat_need_box');

    // 从顶部候选架点开第 0 号橘猫箱
    const open0 = openCandidateBox(state, 0);
    expect(open0.changed).toBe(true);
    expect(open0.events.some((e) => e.type === 'box_opened')).toBe(true);
    state = open0.state;
    expect(state.docks.length).toBe(1);
    expect(state.docks[0]!.color).toBe('orange');

    // o-1 (1x2) 与 o-2 (1x3) 先后入箱 -> 均占 1 座 -> 装满 2 座自动封箱腾空打包台
    const r1 = tapCat(state, 'o-1');
    expect(r1.changed).toBe(true);
    expect(r1.state.docks[0]!.filled).toBe(1);
    expect(r1.events.some((e) => e.type === 'cat_entered_box')).toBe(true);

    const r2 = tapCat(r1.state, 'o-2');
    expect(r2.changed).toBe(true);
    expect(r2.events.some((e) => e.type === 'box_sealed')).toBe(true);
    expect(r2.state.docks.length).toBe(0);
    expect(r2.state.packedCatsCount).toBe(2);
    expect(r2.state.candidates.length).toBe(2);
  });

  it('双打包台占满且无同色无挡猫时立即判负；前方有挡撞臀回弹记录点不动坐标；点半满箱可精准反查缺猫与直接挡路猫', () => {
    // 构造需要解阻挡的双打包台盘面：
    // calico c-1 在 (1,1)-(0,1) 朝右，被 orange o-1 在 (2,1)-(2,2) 朝上挡住；
    // siamese s-1 在 (4,1)-(5,1) 朝左，被 orange o-2 在 (3,1)-(3,2) 朝上挡住。
    const lockLevel: LevelDefinition = {
      id: 'unit-lock',
      levelNumber: 2,
      title: '双箱卡死测试',
      tier: 'breeze',
      cols: 6,
      rows: 6,
      cats: [
        { id: 'c-1', color: 'calico', head: { x: 1, y: 1 }, direction: 'right', length: 2 },
        { id: 'c-2', color: 'calico', head: { x: 0, y: 4 }, direction: 'left', length: 2 },
        { id: 's-1', color: 'siamese', head: { x: 4, y: 2 }, direction: 'left', length: 2 },
        { id: 's-2', color: 'siamese', head: { x: 5, y: 4 }, direction: 'right', length: 2 },
        { id: 'o-1', color: 'orange', head: { x: 2, y: 1 }, direction: 'up', length: 2 },
        { id: 'o-2', color: 'orange', head: { x: 3, y: 1 }, direction: 'up', length: 2 },
      ],
      boxes: [
        { id: 'b-c', color: 'calico', capacity: 2 },
        { id: 'b-s', color: 'siamese', capacity: 2 },
        { id: 'b-o', color: 'orange', capacity: 2 },
      ],
    };

    let st = createGameState(lockLevel);
    // 先错开三花箱 (idx 0)
    st = openCandidateBox(st, 0).state;
    // 点 c-1：被 o-1 挡住 -> 撞臀回弹并发出事件
    const bump = tapCat(st, 'c-1');
    expect(bump.changed).toBe(false);
    expect(bump.events.some((e) => e.type === 'cat_blocked_bump')).toBe(true);
    expect(bump.events).toContainEqual(expect.objectContaining({ type: 'cat_blocked_bump' }));

    // 点走无挡的 c-2 让三花箱变为 1/2 半满，验证 getDockInspectInfo 精准找出缺猫 c-1 和直接挡路猫 o-1
    st = tapCat(st, 'c-2').state;
    const inspect = getDockInspectInfo(st, 0);
    expect(inspect).not.toBeNull();
    expect(inspect!.targetCatIds).toEqual(['c-1']);
    expect(inspect!.blockerCatIds).toContain('o-1');

    // 再错开暹罗箱 (现在在 idx 0) 并点走 s-2：双台全满且 c-1/s-1 均被挡住 -> 立即判负
    st = openCandidateBox(st, 0).state;
    expect(st.docks.length).toBe(2);
    // 台位已满时再点第 3 个候选箱被拒绝
    const fullReject = openCandidateBox(st, 0);
    expect(fullReject.changed).toBe(false);
    expect(fullReject.events[0]?.type).toBe('docks_full_rejected');

    const lossRes = tapCat(st, 's-2');
    expect(lossRes.state.status).toBe('lost');
    expect(lossRes.events.some((e) => e.type === 'game_lost')).toBe(true);

    // 死局下可加开第 3 打包台救场且通过诚实求解器验证必有解
    expect(canExpandDock(lossRes.state)).toBe(true);
    const opts = getAvailableReviveOptions(lossRes.state);
    expect(opts.map((o) => o.type)).toEqual(['expand_dock']);

    const rev = applyVerifiedExpandDockRevive(lossRes.state);
    expect(rev.changed).toBe(true);
    expect(rev.state.status).toBe('playing');
    expect(rev.state.maxDocks).toBe(3);
    expect(rev.state.revivesUsed).toBe(1);
    expect(isStateSolvableHonest(rev.state)).toBe(true);

    // 达到单关 1 次救场上限后不可再扩台
    expect(rev.state.maxRevives).toBe(1);
    expect(applyExpandDockRevive({ ...rev.state, status: 'lost' }).changed).toBe(false);
  });

  it('胆小闪电猫 (timid)：旁格有猫滑出路过时触发 180° 原地掉头，且不与自身原位置冲突', () => {
    const timidLevel: LevelDefinition = {
      id: 'unit-timid',
      levelNumber: 21,
      title: '胆小猫测试',
      tier: 'standard',
      cols: 6,
      rows: 6,
      cats: [
        // passer 在 (2, 1)-(2, 2) 朝上无挡滑出（路径 (2,1),(2,2),(2,0)）
        { id: 'passer', color: 'orange', head: { x: 2, y: 1 }, direction: 'up', length: 2 },
        { id: 'o-2', color: 'orange', head: { x: 5, y: 5 }, direction: 'right', length: 2 },
        // timid-cat 在 (3, 1)-(4, 1) 朝左（紧邻 passer 的 (2,1)），初始指向左被挡或待翻向
        {
          id: 'timid-cat',
          color: 'calico',
          head: { x: 3, y: 1 },
          direction: 'left',
          length: 2,
          timid: true,
        },
        { id: 'c-2', color: 'calico', head: { x: 0, y: 5 }, direction: 'left', length: 2 },
      ],
      boxes: [
        { id: 'b-1', color: 'orange', capacity: 2 },
        { id: 'b-2', color: 'calico', capacity: 2 },
      ],
    };

    let st = createGameState(timidLevel);
    st = openCandidateBox(st, 0).state; // open orange
    const passRes = tapCat(st, 'passer');
    expect(passRes.changed).toBe(true);
    const flipEv = passRes.events.find((e) => e.type === 'cat_startled_flip');
    expect(flipEv).toBeDefined();
    if (flipEv && flipEv.type === 'cat_startled_flip') {
      expect(flipEv.catId).toBe('timid-cat');
      expect(flipEv.newDirection).toBe('right');
      expect(flipEv.newHead).toEqual({ x: 4, y: 1 });
    }
    const flipped = passRes.state.cats.find((c) => c.id === 'timid-cat')!;
    expect(flipped.direction).toBe('right');
    expect(flipped.head).toEqual({ x: 4, y: 1 });
  });
});

describe('三态求解器与全题库', () => {
  it('60 主线 + 6 章节 + 12 每日残局全部诚实可解，第 1 章 Lv.7 前置引入胆小猫', () => {
    expect(MAIN_LEVELS.length).toBe(60);
    expect(LEVEL_CHAPTERS.length).toBe(6);

    const lv7 = getMainLevel(7);
    expect(lv7.cats.some((c) => Boolean(c.timid))).toBe(true);
    const lv21 = getMainLevel(21);
    expect(lv21.cats.some((c) => Boolean(c.timid))).toBe(true);

    expect(VERIFIED_DAILY_POOL).toHaveLength(12);
    for (const level of [...MAIN_LEVELS, ...VERIFIED_DAILY_POOL]) {
      const result = solveLevelHonest(level);
      expect(result.verdict, level.id).toBe('solvable');
      expect(result.winningMoves.length).toBeGreaterThan(0);
    }
  });

  it('无 structuredClone 环境下诚实求解与埋点快照均正常运行', () => {
    const originalStructuredClone = globalThis.structuredClone;
    try {
      (globalThis as unknown as { structuredClone?: unknown }).structuredClone = undefined;
      const lv2 = getMainLevel(2);
      const solved = solveStateHonest(createGameState(lv2));
      expect(solved.verdict).toBe('solvable');

      const recorder = new TelemetryRecorder();
      recorder.startAttempt(lv2.id);
      recorder.recordMoveCount(solved.winningMoves.length);
      expect(new TelemetryRecorder(recorder.getData()).getAttemptCount(lv2.id)).toBe(1);
    } finally {
      (globalThis as unknown as { structuredClone: typeof structuredClone }).structuredClone =
        originalStructuredClone;
    }
  });
});

describe('广告门控、同盘面挑战码、容器解锁与诊断埋点', () => {
  it('同盘面挑战码编解码与非法日历拒绝', () => {
    const t1 = encodeChallengeToken({ kind: 'main', levelNumber: 26, mode: 'versus' });
    expect(t1).toBe('L26-play');
    expect(parseChallengeToken(t1)).toEqual({
      kind: 'main',
      levelNumber: 26,
      mode: 'versus',
    });
    expect(parseChallengeToken('L14-help')).toEqual({
      kind: 'main',
      levelNumber: 14,
      mode: 'help',
    });
    expect(parseChallengeToken('D20261130-play')).toEqual({
      kind: 'daily',
      dateSeed: '2026-11-30',
      mode: 'versus',
    });
    expect(parseChallengeToken('D20261301-help')).toBeNull();
    expect(parseChallengeToken('D20260230-help')).toBeNull();

    expect(
      resolvePropAccessBadge({
        kind: 'undo',
        freeLevelCount: 1,
        gateMode: 'fish_only',
        fishTreats: 1,
      })
    ).toEqual({ kind: 'free_level', count: 1, text: '免1' });
    expect(
      resolvePropAccessBadge({
        kind: 'undo',
        freeLevelCount: 0,
        gateMode: 'fish_only',
        fishTreats: 1,
      })
    ).toEqual({ kind: 'fish', cost: 1, text: '1鱼干' });
    expect(
      resolvePropAccessBadge({
        kind: 'undo',
        freeLevelCount: 0,
        gateMode: 'fish_only',
        fishTreats: 0,
      })
    ).toEqual({ kind: 'insufficient_fish', text: '鱼干不足' });
    expect(
      resolvePropAccessBadge({
        kind: 'hint',
        freeLevelCount: 0,
        ownedCount: 2,
        gateMode: 'rewarded_video',
        fishTreats: 0,
      })
    ).toEqual({ kind: 'owned', count: 2, text: '×2' });
    expect(
      resolvePropAccessBadge({
        kind: 'hint',
        freeLevelCount: 0,
        ownedCount: 0,
        gateMode: 'rewarded_video',
        fishTreats: 3,
      })
    ).toEqual({ kind: 'video', text: '看视频' });
  });

  it('容器皮肤解锁曲线与埋点导出', () => {
    expect(CONTAINER_SKINS.length).toBe(7);
    expect(isContainerUnlocked('standard_carton', 0)).toBe(true);
    expect(isContainerUnlocked('torn_shoebox', 0)).toBe(false);
    expect(isContainerUnlocked('torn_shoebox', 1)).toBe(true);
    expect(isContainerUnlocked('supermarket_bag', 10)).toBe(false);
    expect(isContainerUnlocked('supermarket_bag', 25)).toBe(true);
    expect(isContainerUnlocked('air_fryer', 0, ['air_fryer'])).toBe(true);

    const recorder = new TelemetryRecorder();
    recorder.startAttempt('lv-04');
    recorder.recordBlockedTap({ x: 2, y: 3 });
    recorder.recordDeadEnd(['box:0', 'box:1']);
    recorder.recordAdAbort();
    recorder.recordRevive('expand_dock');
    recorder.finishAttempt('won', 12);

    const parsed = JSON.parse(recorder.exportJson());
    expect(parsed.attemptsByLevel['lv-04']).toBe(1);
    expect(parsed.records[0].blockedTapCoords).toEqual([{ x: 2, y: 3 }]);
    expect(parsed.records[0].adAbortsCount).toBe(1);
    expect(parsed.records[0].outcome).toBe('won');
  });

  it('200 局重度游玩后埋点快照体积稳定小于 4 KB 且保留累计尝试次数', () => {
    const recorder = new TelemetryRecorder();
    const longSeq = Array.from({ length: 30 }, (_, idx) => `cat:c-${idx + 1}`);
    for (let run = 0; run < 200; run++) {
      const levelId = `lv-${String((run % 60) + 1).padStart(2, '0')}`;
      recorder.startAttempt(levelId, '2026-12-03T12:00:00.000Z');
      for (let tap = 0; tap < 24; tap++) {
        recorder.recordBlockedTap({ x: tap % 7, y: Math.floor(tap / 7) });
      }
      for (let dead = 0; dead < 4; dead++) {
        recorder.recordDeadEnd(longSeq);
      }
      recorder.finishAttempt(run % 3 === 0 ? 'lost' : 'won', 26, '2026-12-03T12:02:00.000Z');
    }

    const data = recorder.getData();
    const serialized = JSON.stringify(data);
    expect(data.records.length).toBeLessThanOrEqual(5);
    expect(serialized.length).toBeLessThan(4096);
    expect(recorder.getAttemptCount('lv-01')).toBe(4);
  });
});
