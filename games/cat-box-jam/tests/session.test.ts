import { describe, expect, it, vi } from 'vitest';
import * as core from '@cat-box-jam/core';
import {
  getDailyLevel,
  solveLevelHonest,
  VERIFIED_DAILY_POOL,
  type SolverMove,
} from '@cat-box-jam/core';
import { resolveStampBadge } from '@cat-box-jam/render';
import { createXhsPlatformHost } from '../apps/h5/src/platform/xhs-host.ts';
import {
  DEFAULT_STORAGE_KEY,
  GameSessionController,
  MemoryStorageAdapter,
  WEB_PLATFORM_POLICY,
  WECHAT_GAME_PLATFORM_POLICY,
  XHS_PLATFORM_POLICY,
  type SessionTransitionOutput,
} from '@cat-box-jam/session';

function playMove(
  session: GameSessionController,
  move: SolverMove,
  nowMs: number
): SessionTransitionOutput {
  if (move.type === 'box') {
    return session.openCandidateBox(move.candidateIndex, nowMs);
  }
  return session.tapCatDirect(move.catId, nowMs);
}

function playToWin(
  session: GameSessionController,
  baseNowMs = 1000
): SessionTransitionOutput | null {
  const moves = session.getWinningMoves();
  let last: SessionTransitionOutput | null = null;
  for (let i = 0; i < moves.length; i++) {
    last = playMove(session, moves[i]!, baseNowMs + i * 80);
  }
  return last;
}

/**
 * 在 Lv.2/Lv.4 等双箱策略关上，故意专开当前解不开的组合制造真实堵死状态
 */
function forceDeadEnd(session: GameSessionController, baseNowMs = 5000): boolean {
  for (let step = 0; step < 30; step++) {
    const st = session.getState();
    if (st.status === 'lost') return true;
    if (st.status !== 'playing') return false;

    // 尝试打开候选箱直到台满；若台未满，优先开和盘面自由猫不匹配的箱子
    if (st.docks.length < st.maxDocks && st.candidates.length > 0) {
      let opened = false;
      for (let idx = st.candidates.length - 1; idx >= 0; idx--) {
        const res = session.openCandidateBox(idx, baseNowMs + step * 50);
        if (!res.ignored) {
          opened = true;
          break;
        }
      }
      if (opened) continue;
    }

    // 尝试点击一只可进箱的猫
    let moved = false;
    for (const c of st.cats) {
      const res = session.tapCatDirect(c.id, baseNowMs + step * 50);
      if (!res.ignored && res.events.some((e) => e.type === 'cat_entered_box')) {
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  return session.getState().status === 'lost';
}

describe('跨端 GameSessionController 2.0 无头状态机回归验证', () => {
  it('每日预验题池：任意日期 0ms 确定性出题且 100% 诚实可解', () => {
    expect(VERIFIED_DAILY_POOL.length).toBeGreaterThanOrEqual(10);
    const t0 = performance.now();
    const lvA = getDailyLevel('2035-08-19');
    const lvB = getDailyLevel('2035-08-19');
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(lvA.id).toBe('daily-2035-08-19');
    expect(lvA.title).toBe('今日残局 · 2035-08-19');
    expect(lvA.cats.length).toBe(lvB.cats.length);
    expect(solveLevelHonest(lvA).verdict).toBe('solvable');
  });

  it('2.0 免费撤回、免费一键退回选箱前（含死局直接退回）与无效救场拒绝', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: XHS_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await session.init();

    // Lv.1 开箱 + 进 1 猫 -> 验证免费单步撤回与免费一键退回选箱前
    expect(session.getLevel().levelNumber).toBe(1);
    const guide0 = session.computeTutorialGuide();
    expect(guide0?.moveType).toBe('box');

    const lv1Moves = session.getWinningMoves();
    expect(lv1Moves[0]?.type).toBe('box');
    playMove(session, lv1Moves[0]!, 1000);
    expect(session.getState().docks.length).toBe(1);
    expect(session.canUndoLastMove()).toBe(true);
    expect(session.canUndoToBeforeLastBox()).toBe(true);

    // 验证落盘键为 cat-box-jam-v5 并包含可恢复的撤回记录
    await session.flushPersist();
    const rawSaved = await storage.getItem(DEFAULT_STORAGE_KEY);
    expect(DEFAULT_STORAGE_KEY).toBe('cat-box-jam-v5');
    expect(rawSaved).toBeTruthy();
    expect(rawSaved).toContain('undoStack');

    // 再点 1 只猫进箱，然后一键「退回选箱前」应直接退回到未开该箱之前（moveCount === 0）
    playMove(session, lv1Moves[1]!, 1100);
    expect(session.getState().moveCount).toBe(2);
    const rewind = session.undoToBeforeLastBox(1200);
    expect(rewind.ignored).toBe(false);
    expect(session.getState().moveCount).toBe(0);
    expect(session.getState().docks.length).toBe(0);

    expect(session.getFishTreats()).toBe(1);
    const rejectedExpand = await session.commitDirectPlacement('revive_expand_dock', 1300);
    expect(rejectedExpand.applied).toBe(false);
    const rejectedPropRevive = await session.usePropWithAllowanceOrCost('revive', 1350);
    expect(rejectedPropRevive.applied).toBe(false);
    expect(session.getFishTreats()).toBe(1);
  });

  it('在真实死局中支持退回选箱前复活，并按 fish_only / rewarded_video 区分限免、1鱼干与看视频扩台', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();
    playToWin(session, 1000);

    session.loadMainLevel(2);
    expect(session.getActiveMechanicHint()?.kind).toBe('two_docks');

    session.loadMainLevel(5);
    expect(forceDeadEnd(session, 3000)).toBe(true);
    expect(session.getState().status).toBe('lost');
    expect(session.canUndoToBeforeLastBox()).toBe(true);

    const paidReviveChoices = session.getExecutableReviveOptions();
    expect(paidReviveChoices).toHaveLength(1);
    expect(paidReviveChoices[0]).toMatchObject({
      type: 'expand_dock',
      directFree: true,
      directBadgeText: '1鱼干',
      usesFish: true,
    });

    const freeBack = await session.usePropWithAllowanceOrCost('swap', 7000);
    expect(freeBack.applied).toBe(true);
    expect(freeBack.costKind).toBe('free');
    expect(session.getState().status).toBe('playing');

    expect(forceDeadEnd(session, 8000)).toBe(true);
    expect(session.getPropAccessBadge('swap').text).toBe('1鱼干');
    const paidBack = await session.usePropWithAllowanceOrCost('swap', 8200);
    expect(paidBack.applied).toBe(true);
    expect(paidBack.costKind).toBe('fish');
    expect(session.getFishTreats()).toBe(1);

    await session.feedCatWithFishTreat('orange_tabby');
    expect(session.getFishTreats()).toBe(0);
    expect(forceDeadEnd(session, 8500)).toBe(true);
    expect(session.getExecutableReviveOptions()).toEqual([]);
    const emptySwap = await session.usePropWithAllowanceOrCost('swap', 8600);
    expect(emptySwap.applied).toBe(false);
    expect(emptySwap.reason).toBe('no_treats');

    session.loadMainLevel(4);
    expect(forceDeadEnd(session, 8800)).toBe(true);
    const freeOnceChoices = session.getExecutableReviveOptions();
    expect(freeOnceChoices).toHaveLength(1);
    expect(freeOnceChoices[0]).toMatchObject({
      type: 'expand_dock',
      directFree: true,
      directBadgeText: '限免',
    });
    const expandRes = await session.usePropWithAllowanceOrCost('revive', 9000);
    expect(expandRes.applied).toBe(true);
    expect(expandRes.costKind).toBe('free');
    expect(session.getState().status).toBe('playing');
    expect(session.getState().maxDocks).toBe(3);

    const wxSession = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WECHAT_GAME_PLATFORM_POLICY,
    });
    await wxSession.init();
    wxSession.loadMainLevel(5);
    expect(forceDeadEnd(wxSession, 9200)).toBe(true);
    expect(wxSession.getExecutableReviveOptions()[0]).toMatchObject({
      type: 'expand_dock',
      directFree: false,
      directBadgeText: '看视频',
    });
    wxSession.loadMainLevel(4);
    expect(forceDeadEnd(wxSession, 9500)).toBe(true);
    expect(wxSession.getExecutableReviveOptions()[0]).toMatchObject({
      type: 'expand_dock',
      directFree: true,
      directBadgeText: '限免',
    });
  });

  it('在 GameSessionController 中重放真实 Lv.10 通关并持久化恢复', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();
    session.loadMainLevel(10);

    const lastOut = playToWin(session, 10000);
    expect(lastOut).not.toBeNull();
    expect(session.getState().status).toBe('won');
    expect(session.getPendingTerminalModal()?.kind).toBe('won');
    expect(lastOut!.victorySnapshot).not.toBeNull();

    const stamp = resolveStampBadge(lastOut!.victorySnapshot!.receipt);
    expect(stamp.title.length).toBeGreaterThan(0);

    await session.flushPersist();
    const reloaded = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await reloaded.init();
    expect(reloaded.getCompletedMainCount()).toBe(1);
    expect(reloaded.getSave().completedLevelIds).toContain('lv-10');
    expect(reloaded.getState().status).toBe('won');
    expect(reloaded.getPendingTerminalModal()?.kind).toBe('won');
    expect(reloaded.getLastVictorySnapshot()).toEqual(lastOut!.victorySnapshot);
    expect(reloaded.getFishTreats()).toBe(session.getFishTreats());
  });

  it('启动读档发生异常时开启写保护，绝不将默认进度覆盖写回破坏既有存档', async () => {
    const existingPayload = JSON.stringify({
      completedLevelIds: ['lv-01', 'lv-02', 'lv-03'],
      currentLevelNumber: 4,
      selectedContainer: 'air_fryer',
      muted: false,
      tutorialCompleted: true,
    });
    let persistedValue = existingPayload;
    let setCalls = 0;

    const flakyStorage = {
      async getItem(): Promise<string | null> {
        throw new Error('container_io_busy');
      },
      async setItem(_key: string, value: string): Promise<void> {
        setCalls += 1;
        persistedValue = value;
      },
    };

    const session = new GameSessionController({
      storage: flakyStorage,
      policy: XHS_PLATFORM_POLICY,
    });
    await session.init();

    expect(session.isStorageWriteLocked()).toBe(true);
    session.setMuted(true);
    session.loadMainLevel(2);
    await session.flushPersist();

    expect(setCalls).toBe(0);
    expect(persistedValue).toBe(existingPayload);
  });

  it('猫窝收集、主页路由、好友挑战隔离赏金与单步提示闭环', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    expect(session.shouldStartAtHomeHub()).toBe(false);
    expect(session.getMaxUnlockedMainLevel()).toBe(1);

    // 好友越级挑战直达 Lv.25 并过关：发放赏金但绝不写入主线 completedLevelIds
    expect(session.startChallengeFromToken('L25-play').ok).toBe(true);
    const chOut = playToWin(session, 2000);
    expect(chOut?.victorySnapshot?.challengeReward).toEqual({ fishTreats: 1 });
    expect(session.getCompletedMainCount()).toBe(0);
    expect(session.getMaxUnlockedMainLevel()).toBe(1);

    // 回到主线 Lv.1 通关 -> 解锁三花、破角鞋盒并解锁 Lv.2
    session.advanceAfterVictory();
    const lv1Win = playToWin(session, 5000);
    expect(lv1Win?.victorySnapshot?.newlyUnlockedCat?.id).toBe('calico_cat');
    expect(lv1Win?.victorySnapshot?.newlyUnlockedSkin?.id).toBe('torn_shoebox');
    expect(session.shouldStartAtHomeHub()).toBe(true);
    expect(session.getMaxUnlockedMainLevel()).toBe(2);

    // Lv.2 每局 1 次免费单步提示 + 刷新持久化
    session.loadMainLevel(2);
    expect(session.getRemainingFreeHints()).toBe(1);
    const hint1 = session.requestFreeManualGuide();
    expect(hint1.granted).toBe(true);
    expect(hint1.guide).not.toBeNull();
    expect(session.getRemainingFreeHints()).toBe(0);

    // 走完指引那 1 步后，单步引导清零
    if (hint1.guide!.moveType === 'box') {
      session.openCandidateBox(hint1.guide!.candidateIndex!, 7000);
    } else {
      session.tapCatDirect(hint1.guide!.catId!, 7000);
    }
    expect(session.computeTutorialGuide()).toBeNull();
    expect(session.getState().moveCount).toBe(1);

    await session.flushPersist();
    const reloaded = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await reloaded.init();
    expect(reloaded.getState().levelId).toBe('lv-02');
    expect(reloaded.getState().moveCount).toBe(1);
    expect(reloaded.getRemainingFreeHints()).toBe(0);
    expect(reloaded.getActiveMechanicHint()?.kind).toBe('two_docks_last_slot');
    expect(reloaded.canUndoToBeforeLastBox()).toBe(true);
    reloaded.undoToBeforeLastBox(8000);
    expect(reloaded.getState().moveCount).toBe(0);
    expect(reloaded.getActiveMechanicHint()?.kind).toBe('two_docks');
  });

  it('合并读档失败时保留另一会话的结算，下次成功读取后可以保存静音', async () => {
    const storage = new MemoryStorageAdapter();
    let failRead = false;
    let writes = 0;
    const adapter = {
      async getItem(key: string) {
        if (failRead) throw new Error('read failed');
        return storage.getItem(key);
      },
      async setItem(key: string, value: string) {
        writes += 1;
        await storage.setItem(key, value);
      },
    };
    const stale = new GameSessionController({ storage: adapter });
    const winner = new GameSessionController({ storage: adapter });
    await stale.init();
    await stale.flushPersist();
    await winner.init();
    playToWin(winner);
    await winner.flushPersist();
    const settled = await storage.getItem(DEFAULT_STORAGE_KEY);
    const previousWrites = writes;

    failRead = true;
    stale.setMuted(true);
    await stale.flushPersist();
    expect(writes).toBe(previousWrites);
    expect(await storage.getItem(DEFAULT_STORAGE_KEY)).toBe(settled);

    failRead = false;
    stale.setMuted(true);
    await stale.flushPersist();
    const resumed = new GameSessionController({ storage: adapter });
    await resumed.init();
    expect(resumed.isMuted()).toBe(true);
    expect(resumed.getState().status).toBe('won');
    expect(resumed.getCompletedMainCount()).toBe(1);
  });

  it('两个会话分别修改音效和音乐设置后，两项设置均能恢复', async () => {
    const storage = new MemoryStorageAdapter();
    const sound = new GameSessionController({ storage });
    const music = new GameSessionController({ storage });
    await sound.init();
    await sound.flushPersist();
    await music.init();

    sound.setMuted(true);
    await sound.flushPersist();
    music.setBgmMuted(true);
    await music.flushPersist();

    const resumed = new GameSessionController({ storage });
    await resumed.init();
    expect(resumed.isMuted()).toBe(true);
    expect(resumed.isBgmMuted()).toBe(true);
  });

  it('小红书桥接晚到时先恢复容器存档，写入失败可重试', async () => {
    const old = new GameSessionController();
    await old.init();
    const move = old.getWinningMoves()[0]!;
    playMove(old, move, 100);
    old.setMuted(true);
    await old.flushPersist();

    let payload = JSON.stringify(old.getSave());
    let writes = 0;
    let failWrite = true;
    const hostWindow: Window['xhs'] = {};
    vi.stubGlobal('window', { xhs: hostWindow });
    try {
      const { storage, policy } = createXhsPlatformHost();
      const session = new GameSessionController({ storage, policy });
      const pendingStart = session.init();
      expect(writes).toBe(0);
      hostWindow.miniTool = {
        getStorage: ({ success }) => success?.({ data: payload }),
        setStorage: ({ data, success, fail }) => {
          writes += 1;
          if (failWrite) {
            fail?.({ errMsg: 'permission denied' });
          } else {
            payload = data;
            success?.();
          }
        },
      };
      await pendingStart;
      expect(writes).toBe(0);
      expect(session.isMuted()).toBe(true);
      expect(session.getState().moveCount).toBe(1);
      const before = payload;
      session.setMuted(false);
      await session.flushPersist();
      expect(payload).toBe(before);

      failWrite = false;
      session.setMuted(false);
      await session.flushPersist();
      await expect(storage.getItem(DEFAULT_STORAGE_KEY)).resolves.toContain('"muted":false');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['budget_exceeded', 'budget_exceeded'],
    ['unsolvable', 'no_move'],
  ] as const)('同盘提示求解一次，免费次数用完后保留 %s 并且不扣额度', async (verdict, reason) => {
    const session = new GameSessionController({ storage: new MemoryStorageAdapter() });
    await session.init();
    const solve = vi.spyOn(core, 'solveStateHonest');
    try {
      const { guide } = session.requestFreeManualGuide();
      expect(guide?.moveType).toBe('box');
      expect(session.computeTutorialGuide()).toEqual(guide);
      expect(session.requestFreeManualGuide().guide).toEqual(guide);
      expect(session.canExecutePlacement('hint_step')).toBe(true);
      expect(solve).toHaveBeenCalledTimes(1);
      session.openCandidateBox(guide!.candidateIndex!, 0);
      expect(session.getRemainingFreeHints()).toBe(0);
      const treats = session.getFishTreats();
      solve.mockReturnValue({ verdict, solvable: false, nextMove: null, winningMoves: [], expandedStates: 1 });
      expect(session.requestFreeManualGuide()).toMatchObject({ granted: false, reason });
      expect(session.canExecutePlacement('hint_step')).toBe(false);
      expect((await session.commitDirectPlacement('hint_step', 1)).applied).toBe(false);
      expect(await session.usePropWithAllowanceOrCost('hint', 2)).toMatchObject({
        applied: false,
        reason,
      });
      expect(session.getFishTreats()).toBe(treats);
      expect(solve).toHaveBeenCalledTimes(2);
    } finally {
      solve.mockRestore();
    }
  });

  it('同一存档并行喂食、签到和鱼干提示消费时只兑现实际可用次数', async () => {
    const storage = new MemoryStorageAdapter();
    const nowDate = () => new Date(2026, 11, 2);
    const left = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY, nowDate });
    const right = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY, nowDate });
    await Promise.all([left.init(), right.init()]);
    await Promise.all([left.flushPersist(), right.flushPersist()]);

    const feeds = await Promise.all([
      left.feedCatWithFishTreat('orange_tabby'),
      right.feedCatWithFishTreat('orange_tabby'),
    ]);
    expect(feeds.filter((result) => result.consumed)).toHaveLength(1);
    expect(feeds.find((result) => !result.consumed)?.reason).toBe('no_treats');

    const checkIns = await Promise.all([left.claimDailyCheckIn(), right.claimDailyCheckIn()]);
    expect(checkIns.filter((result) => result.ok)).toHaveLength(1);

    for (const actor of [left, right]) {
      const freeHint = actor.requestFreeManualGuide();
      expect(freeHint.granted).toBe(true);
      actor.openCandidateBox(freeHint.guide!.candidateIndex!, 50);
    }
    await Promise.all([left.flushPersist(), right.flushPersist()]);

    const hints = await Promise.all([
      left.usePropWithAllowanceOrCost('hint', 100),
      right.usePropWithAllowanceOrCost('hint', 100),
    ]);
    expect(hints.filter((result) => result.applied)).toHaveLength(1);
    expect(hints.find((result) => result.applied)?.costKind).toBe('fish');
    expect(hints.find((result) => !result.applied)?.reason).toBe('no_treats');
    const winner = [left, right][hints.findIndex((result) => result.applied)]!;
    expect((await winner.usePropWithAllowanceOrCost('hint', 101)).applied).toBe(true);

    const resumed = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY, nowDate });
    await resumed.init();
    expect(resumed.getFishTreats()).toBe(0);
    expect(resumed.getCatHeartStatus('orange_tabby').current).toBe(1);
    expect(resumed.computeTutorialGuide()?.source).toBe('manual_hint');
  });

  it('领奖写入失败不发鱼干提示也不扣鱼干', async () => {
    const storage = new MemoryStorageAdapter();
    let rejectWrites = false;
    const session = new GameSessionController({
      storage: {
        getItem: (key) => storage.getItem(key),
        async setItem(key, value) {
          if (rejectWrites) throw new Error('write failed');
          await storage.setItem(key, value);
        },
      },
    });
    await session.init();
    session.loadMainLevel(2);
    const freeHint = session.requestFreeManualGuide();
    expect(freeHint.granted).toBe(true);
    session.openCandidateBox(freeHint.guide!.candidateIndex!, 10);
    await session.flushPersist();

    rejectWrites = true;
    expect((await session.feedCatWithFishTreat('orange_tabby')).reason).toBe('storage_unavailable');
    expect((await session.usePropWithAllowanceOrCost('hint', 20)).reason).toBe('storage_unavailable');
    expect(session.computeTutorialGuide()).toBeNull();
    expect(session.getCatHeartStatus('orange_tabby').current).toBe(0);
    expect(session.getFishTreats()).toBe(1);
  });

  it('好友 Lv.1 同盘通关后自己的首次教学仍在', async () => {
    const session = new GameSessionController();
    await session.init();
    expect(session.startChallengeFromToken('L1-help').ok).toBe(true);
    playToWin(session);
    expect(session.getCompletedMainCount()).toBe(0);
    session.advanceAfterVictory();
    expect(session.computeTutorialGuide()?.source).toBe('lv1_onboarding');
  });

  it('并发双标签 G-Set 账本无损合并（签到、过关、喂鱼干不丢失）与运营四件套闭环', async () => {
    const sharedStorage = new MemoryStorageAdapter();
    const t1 = new GameSessionController({
      storage: sharedStorage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    const t2 = new GameSessionController({
      storage: sharedStorage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await t1.init();
    await t2.init();

    // t1 签到，t2 打通 Lv.1 + 喂大橘 1 条鱼干
    expect((await t1.claimDailyCheckIn()).ok).toBe(true);
    await t1.flushPersist();

    playToWin(t2, 1000);
    expect((await t2.feedCatWithFishTreat('orange_tabby')).consumed).toBe(true);
    await t2.flushPersist();

    // t1 仅切换静音后保存，绝不覆盖 t2 的通关与消费
    t1.setMuted(true);
    await t1.flushPersist();

    const verified = new GameSessionController({
      storage: sharedStorage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await verified.init();
    expect(verified.getCheckInStatus().claimedDays).toContain(1);
    expect(verified.getMaxUnlockedMainLevel()).toBe(2);
    expect(verified.getCatHeartStatus('orange_tabby').current).toBe(1);

    // 单人连续打通 Lv.1-10 验证连胜火焰、5连胜双免费提示与 5/10 关礼盒
    const solo = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await solo.init();
    let chest5 = false;
    let chest10 = false;
    for (let lv = 1; lv <= 10; lv++) {
      solo.loadMainLevel(lv, { preserveStreak: true });
      if (lv === 6) {
        expect(solo.getWinStreak()).toBe(5);
        expect(solo.getRemainingFreeHints()).toBe(2);
      }
      const out = playToWin(solo, 10000 + lv * 2000);
      expect(solo.getState().status).toBe('won');
      if (lv === 5 && out?.victorySnapshot?.claimedMilestoneChest?.levelMilestone === 5) {
        chest5 = true;
      }
      if (lv === 10 && out?.victorySnapshot?.claimedMilestoneChest?.levelMilestone === 10) {
        chest10 = true;
      }
    }
    expect(chest5).toBe(true);
    expect(chest10).toBe(true);
    expect(solo.getWinStreak()).toBe(10);
    expect(solo.getOwnedHintCount()).toBe(2);
    expect(solo.getFishTreats()).toBe(18);
  });

  it('提示与撤回两档额度清晰扣费：每局各 1 次免费，耗尽后直扣 1 小鱼干，零鱼干时拒绝且撤回不复活免费提示', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await session.init();

    expect(session.getFishTreats()).toBe(1);
    expect(session.getPropAccessBadge('undo').text).toBe('免1');
    expect(session.getPropAccessBadge('hint').text).toBe('×1');
    expect(session.getPropAccessBadge('swap').text).toBe('免1');

    playMove(session, session.getWinningMoves()[0]!, 1000);
    const u1 = await session.usePropWithAllowanceOrCost('undo', 1100);
    expect(u1.applied).toBe(true);
    expect(u1.costKind).toBe('free');
    expect(session.getPropAccessBadge('undo').text).toBe('1鱼干');

    playMove(session, session.getWinningMoves()[0]!, 1200);
    const u2 = await session.usePropWithAllowanceOrCost('undo', 1300);
    expect(u2.applied).toBe(true);
    expect(u2.costKind).toBe('fish');
    expect(session.getFishTreats()).toBe(0);
    expect(session.getPropAccessBadge('undo').text).toBe('鱼干不足');

    playMove(session, session.getWinningMoves()[0]!, 1400);
    const u3 = await session.usePropWithAllowanceOrCost('undo', 1500);
    expect(u3.applied).toBe(false);
    expect(u3.reason).toBe('no_treats');

    playToWin(session, 1600);
    expect(session.getFishTreats()).toBe(1);

    session.loadMainLevel(2, { preserveStreak: true });
    expect(session.getPropAccessBadge('hint').text).toBe('×1');
    expect(session.getPropAccessBadge('undo').text).toBe('免1');

    const h1 = await session.usePropWithAllowanceOrCost('hint', 2000);
    expect(h1.applied).toBe(true);
    expect(h1.costKind).toBe('free');
    playMove(session, session.getWinningMoves()[0]!, 2100);
    expect(session.computeTutorialGuide()).toBeNull();
    expect(session.getPropAccessBadge('hint').text).toBe('1鱼干');

    const uLv2 = await session.usePropWithAllowanceOrCost('undo', 2200);
    expect(uLv2.applied).toBe(true);
    expect(uLv2.costKind).toBe('free');
    expect(session.getPropAccessBadge('undo').text).toBe('1鱼干');
    expect(session.computeTutorialGuide()).toBeNull();
    expect(session.getPropAccessBadge('hint').text).toBe('1鱼干');

    const h2 = await session.usePropWithAllowanceOrCost('hint', 2700);
    expect(h2.applied).toBe(true);
    expect(h2.costKind).toBe('fish');
    expect(session.getFishTreats()).toBe(0);
    playMove(session, session.getWinningMoves()[0]!, 2800);
    expect(session.getPropAccessBadge('hint').text).toBe('鱼干不足');
    expect(session.getPropAccessBadge('undo').text).toBe('鱼干不足');

    const h3 = await session.usePropWithAllowanceOrCost('hint', 2900);
    expect(h3.applied).toBe(false);
    expect(h3.reason).toBe('no_treats');
    expect(session.computeTutorialGuide()).toBeNull();
  });

  it('诚实通关评价：零辅助「一气呵成」、1-2 次辅助「稳扎稳打」、>=3 次辅助或死局退回「顺利封箱」', async () => {
    const session = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    const cleanWin = playToWin(session, 1000)!;
    expect(cleanWin.victorySnapshot?.ratingTitle).toBe('一气呵成');
    expect(resolveStampBadge(cleanWin.victorySnapshot!.receipt).title).toBe('一气呵成');

    session.loadMainLevel(2, { preserveStreak: true });
    expect(session.requestFreeManualGuide().granted).toBe(true);
    playMove(session, session.getWinningMoves()[0]!, 2000);
    session.undoLastStep(2050);
    const twoHelpsWin = playToWin(session, 2100)!;
    expect(twoHelpsWin.victorySnapshot?.ratingTitle).toBe('稳扎稳打');
    expect(resolveStampBadge(twoHelpsWin.victorySnapshot!.receipt).title).toBe('稳扎稳打');

    session.loadMainLevel(3, { preserveStreak: true });
    expect(session.requestFreeManualGuide().granted).toBe(true);
    playMove(session, session.getWinningMoves()[0]!, 3000);
    session.undoLastStep(3050);
    playMove(session, session.getWinningMoves()[0]!, 3100);
    session.undoToBeforeLastBox(3150);
    const threeHelpsWin = playToWin(session, 3200)!;
    expect(threeHelpsWin.victorySnapshot?.ratingTitle).toBe('顺利封箱');
    expect(resolveStampBadge(threeHelpsWin.victorySnapshot!.receipt).title).toBe('顺利封箱');

    session.loadMainLevel(4);
    expect(forceDeadEnd(session, 4000)).toBe(true);
    session.undoToBeforeLastBox(4500);
    const deadlockRewindWin = playToWin(session, 4600)!;
    expect(deadlockRewindWin.victorySnapshot?.ratingTitle).toBe('顺利封箱');
    expect(resolveStampBadge(deadlockRewindWin.victorySnapshot!.receipt).title).toBe('顺利封箱');
  });

  it('主页主按钮永不被残局或挑战劫持，今日残局满 5 关解锁且跨模式保留进度', async () => {
    const session = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 3),
    });
    await session.init();

    expect(session.isDailyUnlocked()).toBe(false);
    expect(session.getHomePrimaryCtaLabel()).toBe('开始游戏 Lv.1');

    playToWin(session, 1000);
    expect(session.getCompletedMainCount()).toBe(1);
    expect(session.isDailyUnlocked()).toBe(false);
    expect(session.getHomePrimaryCtaLabel()).toBe('开始游戏 Lv.2');

    session.advanceAfterVictory();
    playMove(session, session.getWinningMoves()[0]!, 1500);
    expect(session.getState().moveCount).toBe(1);
    expect(session.getHomePrimaryCtaLabel()).toBe('继续第 2 关');

    session.loadDailyEndgame('2026-12-03');
    expect(session.isDaily()).toBe(true);
    expect(session.getHomeMainLevelNumber()).toBe(2);
    expect(core.getLevelChapter(session.getHomeMainLevelNumber()).id).toBe(1);
    expect(session.getHomePrimaryCtaLabel()).toBe('继续第 2 关');

    const challengeParsed = session.startChallengeFromToken('L25-play');
    expect(challengeParsed.ok).toBe(true);
    expect(session.getHomeMainLevelNumber()).toBe(2);
    expect(core.getLevelChapter(session.getHomeMainLevelNumber()).id).toBe(1);
    expect(session.getHomePrimaryCtaLabel()).toBe('继续第 2 关');

    const resumedLv = session.resumeOrStartMainCampaign();
    expect(resumedLv.levelNumber).toBe(2);
    expect(session.isDaily()).toBe(false);
    expect(session.getActiveChallenge()).toBeNull();
    expect(session.getState().moveCount).toBe(1);

    playToWin(session, 2000);
    for (const lvNum of [3, 4]) {
      session.loadMainLevel(lvNum, { preserveStreak: true });
      playToWin(session, lvNum * 1000);
      expect(session.isDailyUnlocked()).toBe(false);
    }

    session.loadMainLevel(5, { preserveStreak: true });
    playToWin(session, 5000);
    expect(session.getCompletedMainCount()).toBe(5);
    expect(session.isDailyUnlocked()).toBe(true);
    expect(session.getHomePrimaryCtaLabel()).toBe('开始游戏 Lv.6');

    session.loadDailyEndgame('2026-12-03');
    playMove(session, session.getWinningMoves()[0]!, 6000);
    expect(session.getState().moveCount).toBe(1);
    expect(session.getDailyHubStatus('2026-12-03').inProgressToday).toBe(true);
    expect(session.getHomePrimaryCtaLabel()).toBe('开始游戏 Lv.6');

    session.resumeOrStartMainCampaign();
    expect(session.getLevel().levelNumber).toBe(6);
    expect(session.getDailyHubStatus('2026-12-03').inProgressToday).toBe(true);

    session.loadDailyEndgame('2026-12-03');
    expect(session.isDaily()).toBe(true);
    expect(session.getState().moveCount).toBe(1);
  });

  it('第 1 章 Lv.7 首遇掉头提示、加急关零救场赏金、5 关礼盒 3 鱼干+提示与撸猫顺毛 3 次升 1 心', async () => {
    const session = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 3),
    });
    await session.init();

    session.loadMainLevel(7);
    expect(session.getLevel().cats.some((c) => Boolean(c.timid))).toBe(true);
    expect(session.getActiveMechanicHint()).toEqual({
      kind: 'timid',
      text: '有猫路过会掉头',
    });

    session.loadMainLevel(4);
    expect(session.getActiveMechanicHint()).toEqual({
      kind: 'crux',
      text: '加急单 · 零救场通关额外 +1 鱼干',
    });
    expect(forceDeadEnd(session, 1000)).toBe(true);
    session.undoToBeforeLastBox(1100);
    const rescuedCruxWin = playToWin(session, 1200)!;
    expect(rescuedCruxWin.victorySnapshot?.cruxBonusEarned).toBe(0);
    expect(rescuedCruxWin.victorySnapshot?.fishTreatsEarned).toBe(1);

    session.loadMainLevel(4, { preserveStreak: true });
    const cleanCruxReplay = playToWin(session, 2000)!;
    expect(cleanCruxReplay.victorySnapshot?.cruxBonusEarned).toBe(1);
    expect(cleanCruxReplay.victorySnapshot?.fishTreatsEarned).toBe(1);

    for (const lvNum of [1, 2, 3, 5]) {
      session.loadMainLevel(lvNum, { preserveStreak: true });
      const winOut = playToWin(session, 3000 + lvNum * 500)!;
      if (lvNum === 5) {
        expect(winOut.victorySnapshot?.claimedMilestoneChest?.fishTreats).toBe(3);
        expect(winOut.victorySnapshot?.claimedMilestoneChest?.bonusHints).toBe(1);
      }
    }
    expect(session.getOwnedHintCount()).toBe(1);

    const s1 = session.recordCatStrokeClimax('orange_tabby');
    expect(s1.recorded).toBe(true);
    expect(s1.heartGranted).toBe(false);
    expect(s1.heartStatus.strokeCount).toBe(1);
    expect(s1.heartStatus.current).toBe(0);

    const s2 = session.recordCatStrokeClimax('orange_tabby');
    expect(s2.heartStatus.strokeCount).toBe(2);
    expect(s2.heartStatus.current).toBe(0);

    const s3 = session.recordCatStrokeClimax('orange_tabby');
    expect(s3.heartGranted).toBe(true);
    expect(s3.heartStatus.strokeBondEarned).toBe(true);
    expect(s3.heartStatus.current).toBe(1);

    const s4 = session.recordCatStrokeClimax('orange_tabby');
    expect(s4.recorded).toBe(false);
    expect(s4.heartStatus.current).toBe(1);

    expect((await session.feedCatWithFishTreat('orange_tabby')).consumed).toBe(true);
    const maxFeed = await session.feedCatWithFishTreat('orange_tabby');
    expect(maxFeed.consumed).toBe(true);
    expect(maxFeed.justMaxedHeart).toBe(true);
    expect(maxFeed.heartStatus.maxed).toBe(true);

    const overFeed = await session.feedCatWithFishTreat('orange_tabby');
    expect(overFeed.consumed).toBe(false);
    expect(overFeed.reason).toBe('already_maxed');
  });
});
