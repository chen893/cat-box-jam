import { describe, expect, it } from 'vitest';
import {
  generateStationCode,
  getDailyLevel,
  solveLevelAStar,
  VERIFIED_DAILY_POOL,
} from '@cat-box-jam/core';
import { resolveStampBadge } from '@cat-box-jam/render';
import {
  GameSessionController,
  MemoryStorageAdapter,
  WEB_PLATFORM_POLICY,
  XHS_PLATFORM_POLICY,
} from '@cat-box-jam/session';

describe('跨端 GameSessionController 无头状态机回归验证', () => {
  it('每日预验题池：任意日期 0ms 确定性出题且 100% 可解', () => {
    expect(VERIFIED_DAILY_POOL.length).toBeGreaterThanOrEqual(10);
    const t0 = performance.now();
    const lvA = getDailyLevel('2035-08-19');
    const lvB = getDailyLevel('2035-08-19');
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(lvA.id).toBe('daily-2035-08-19');
    expect(lvA.title).toBe('每日残局 · 2035-08-19');
    expect(lvA.cats.length).toBe(lvB.cats.length);
    expect(solveLevelAStar(lvA).solvable).toBe(true);
  });

  it('终局待办、换局防旧广告错发与小红书本地免费救场券扣减闭环', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: XHS_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 10, 27),
    });
    await session.init();

    expect(session.getLevel().levelNumber).toBe(1);
    expect(session.getDailyReviveQuotaRemaining()).toBe(3);

    // 0/5 常规态直接提交第 6 垫必须被核心拒绝且不扣救场券
    const rejectedSixth = session.commitDirectPlacement('preunlock_sixth_slot', 1000, true);
    expect(rejectedSixth.applied).toBe(false);
    expect(session.getDailyReviveQuotaRemaining()).toBe(3);
    expect(session.getState().maxSlots).toBe(5);

    // 模拟 Web 广告绑定 sessionId 后换关 -> 旧局领奖必须失效
    const webSession = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WEB_PLATFORM_POLICY,
    });
    await webSession.init();
    webSession.beginSimulatedAd('preunlock_sixth_slot', 3000);
    webSession.adGate.tick(3000);
    webSession.loadMainLevel(2); // 换局使旧广告自动中止并递增 sessionId
    const staleClaim = webSession.commitSimulatedAdClaim(5000);
    expect(staleClaim.applied).toBe(false);

    // 验证空点短路：点一个肯定空的格子应返回 ignored: true
    const st = session.getState();
    const occupied = new Set<string>();
    for (const c of st.cats) {
      occupied.add(`${c.head.x},${c.head.y}`);
    }
    let emptyCell: { x: number; y: number } | null = null;
    for (let y = 0; y < st.rows && !emptyCell; y++) {
      for (let x = 0; x < st.cols && !emptyCell; x++) {
        if (!occupied.has(`${x},${y}`)) {
          const out = session.tapGridCell(x, y, 2000);
          if (out.ignored) {
            emptyCell = { x, y };
          }
        }
      }
    }
    expect(emptyCell).not.toBeNull();
  });

  it('在 GameSessionController 中重放真实 Lv.10 通关：Combo 仅按真实入箱数计且存档异步持久化恢复', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();
    session.loadMainLevel(10);

    const moves = session.getWinningMoveCatIds();
    expect(moves.length).toBeGreaterThan(0);

    let lastOut = null;
    let nowMs = 10000;
    for (const catId of moves) {
      nowMs += 3000; // 故意间隔 > 2000ms，验证末步单次点击内 Combo 只按真实入箱数计
      lastOut = session.tapCatDirect(catId, nowMs);
      expect(lastOut.ignored).toBe(false);
    }

    expect(lastOut).not.toBeNull();
    expect(session.getState().status).toBe('won');
    expect(session.getPendingTerminalModal()?.kind).toBe('won');
    expect(lastOut!.victorySnapshot).not.toBeNull();

    // 确认 Combo 仅由 cat_entered_box 推动（绝不被 box_sealed 重复递增）
    const enteredCount = lastOut!.events.filter((e) => e.type === 'cat_entered_box').length;
    const sealedCount = lastOut!.events.filter((e) => e.type === 'box_sealed').length;
    expect(enteredCount).toBeGreaterThanOrEqual(1);
    expect(sealedCount).toBeGreaterThanOrEqual(1);
    expect(lastOut!.enteredPlops.length).toBe(enteredCount);
    expect(lastOut!.maxComboInBatch).toBe(enteredCount);

    const stamp = resolveStampBadge(lastOut!.victorySnapshot!.receipt);
    expect(stamp.title.length).toBeGreaterThan(0);

    // 验证异步持久化可正确恢复进度
    await session.flushPersist();
    const reloaded = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await reloaded.init();
    expect(reloaded.getCompletedMainCount()).toBe(1);
    expect(reloaded.getSave().completedLevelIds).toContain('lv-10');
  });

  it('启动读档发生异常时开启写保护，绝不将默认首关进度覆盖写回破坏既有存档', async () => {
    const existingPayload = JSON.stringify({
      completedLevelIds: [
        'lv-01',
        'lv-02',
        'lv-03',
        'lv-04',
        'lv-05',
        'lv-06',
        'lv-07',
        'lv-08',
        'lv-09',
        'lv-10',
        'lv-11',
      ],
      currentLevelNumber: 12,
      selectedContainer: 'air_fryer',
      muted: false,
      tutorialCompleted: true,
      notifiedUnlockedSkins: ['torn_shoebox', 'open_laptop', 'air_fryer'],
      seenUnlockedSkins: ['torn_shoebox', 'open_laptop', 'air_fryer'],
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

  it('V3 猫窝收集、隐形双态主页路由、本局双封箱口供与败局签锅便签闭环', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    // 新玩家（0 通关）绝不拦截进主页，直入 Lv.1；初始解锁 3 种经典花色
    expect(session.shouldStartAtHomeHub()).toBe(false);
    expect(session.getUnlockedLoungeCats().map((c) => c.id)).toEqual([
      'orange_tabby',
      'cow_cat',
      'void_cat',
    ]);

    // 通关 Lv.1：解锁第 4 种花色「三花」且复访路由切换为主页
    const lv1Moves = session.getWinningMoveCatIds();
    let lv1WinOut = null;
    for (let i = 0; i < lv1Moves.length; i++) {
      lv1WinOut = session.tapCatDirect(lv1Moves[i], 1000 + i * 300);
    }
    expect(lv1WinOut?.victorySnapshot?.newlyUnlockedCat?.id).toBe('calico_cat');
    expect(session.shouldStartAtHomeHub()).toBe(true);
    expect(session.setFeaturedCat('calico_cat')).toBe(true);
    session.setLoungeChonk('chonk');
    session.setLoungeNightMode(true);
    expect(session.recordCatPetCompletion('calico_cat')).toBe(1);

    // Lv.10 通关：真实机关交互应产出「本局猫的口供」并保留主角印章
    session.loadMainLevel(10);
    const lv10Moves = session.getWinningMoveCatIds();
    let lv10WinOut = null;
    for (let i = 0; i < lv10Moves.length; i++) {
      lv10WinOut = session.tapCatDirect(lv10Moves[i]!, 5000 + i * 300);
    }
    const conf = lv10WinOut?.victorySnapshot?.receipt.confession;
    expect(conf).not.toBeNull();
    expect(conf?.headline).toContain('站长口供');
    expect(lv10WinOut?.victorySnapshot?.receipt.featuredCatId).toBe('calico_cat');

    // 验证重启读档后老/新字段全部无损恢复
    await session.flushPersist();
    const reloaded = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await reloaded.init();
    expect(reloaded.shouldStartAtHomeHub()).toBe(true);
    expect(reloaded.getFeaturedCatId()).toBe('calico_cat');
    expect(reloaded.getLoungeChonk()).toBe('chonk');
    expect(reloaded.isLoungeNightMode()).toBe(true);
    expect(reloaded.getCatPetCount('calico_cat')).toBe(1);
  });

  it('败局签锅便签在同一关通关后自动翻面销条', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();
    const lv1Moves = session.getWinningMoveCatIds();
    for (let i = 0; i < lv1Moves.length; i++) {
      session.tapCatDirect(lv1Moves[i]!, 500 + i * 50);
    }
    session.loadMainLevel(4);

    expect(session.shouldStartAtHomeHub()).toBe(true);
    expect(session.getFeaturedCatId()).toBe('orange_tabby');
    expect(session.getUnlockedLoungeCats().length).toBe(4);

    // 故意在 Lv.4 触发一次死局以签下锅便签（优先点非匹配猫；5/5 满垫绝境下再消耗直进猫直到无直进猫判负）
    for (let step = 0; step < 40; step++) {
      const st = session.getState();
      if (st.status !== 'playing') break;
      const activeColor = st.boxes[st.activeBoxIndex]?.color;
      const ordered = [
        ...st.cats.filter((c) => !c.sleeping && !c.taped && c.color !== activeColor),
        ...st.cats.filter((c) => !c.sleeping && !c.taped && c.color === activeColor),
      ];
      let moved = false;
      for (const c of ordered) {
        const res = session.tapCatDirect(c.id, 1000 + step * 100);
        if (!res.ignored && res.events.some((e) => e.type === 'cat_slid_out')) {
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    // 若 Lv.4 因绝境反杀恰好顺带通关，切至 Lv.9 验证同样完整的败局签锅便签与翻面销条闭环
    if (session.getState().status !== 'lost') {
      session.loadMainLevel(9);
      for (let step = 0; step < 50; step++) {
        const st = session.getState();
        if (st.status !== 'playing') break;
        const activeColor = st.boxes[st.activeBoxIndex]?.color;
        const ordered = [
          ...st.cats.filter((c) => !c.sleeping && !c.taped && c.color !== activeColor),
          ...st.cats.filter((c) => !c.sleeping && !c.taped && c.color === activeColor),
        ];
        let moved = false;
        for (const c of ordered) {
          const res = session.tapCatDirect(c.id, 3000 + step * 100);
          if (!res.ignored && res.events.some((e) => e.type === 'cat_slid_out')) {
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
    }
    expect(session.getState().status).toBe('lost');
    expect(session.hasPendingBlameNoteForCurrentLevel()).toBe(true);

    // 重开 Lv.2 并通关 -> 便签翻面销条
    session.restartCurrentLevel();
    const winMoves = session.getWinningMoveCatIds();
    let winOut = null;
    for (let i = 0; i < winMoves.length; i++) {
      winOut = session.tapCatDirect(winMoves[i]!, 6000 + i * 100);
    }
    expect(winOut?.victorySnapshot?.receipt.blameNoteCleared).toBe(true);
    expect(session.hasPendingBlameNoteForCurrentLevel()).toBe(false);
  });

  it('无后端分享礼盒 3 档阶梯奖励（小鱼干/限定招财快递袋/招财锦鲤）与挑衅破关隔离赏金闭环', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    const initial = session.getShareGiftStatus();
    expect(initial.stationCode).toMatch(/^MJ-/);
    expect(initial.fishTreats).toBe(1);

    // 投喂初始 1 条小鱼干
    const feed1 = session.consumeFishTreat();
    expect(feed1).toEqual({ consumed: true, remaining: 0 });
    expect(session.consumeFishTreat().consumed).toBe(false);

    // 不能拆自己单号
    const selfFail = session.redeemFriendGiftCode(initial.stationCode);
    expect(selfFail.ok).toBe(false);

    // 连续拆 3 位不同好友单号 -> 依次解锁 1/2/3 档礼盒（第 2 档限定招财快递袋，绝不与 Lv.1 破角运动鞋盒撞车）
    const f1 = generateStationCode('friend-one-v2');
    const f2 = generateStationCode('friend-two-v2');
    const f3 = generateStationCode('friend-three-v2');

    const r1 = session.redeemFriendGiftCode(f1);
    expect(r1.ok).toBe(true);
    expect(r1.fishTreatsAdded).toBe(4);

    const r2 = session.redeemFriendGiftCode(f2);
    expect(r2.ok).toBe(true);
    expect(r2.unlockedSkin?.id).toBe('lucky_pouch');
    expect(session.getShareGiftStatus().bonusUnlockedSkins).toContain('lucky_pouch');

    const r3 = session.redeemFriendGiftCode(f3);
    expect(r3.ok).toBe(true);
    expect(r3.unlockedCat?.id).toBe('lucky_koi');
    expect(session.isLoungeCatUnlockedNow('lucky_koi')).toBe(true);
    expect(session.setFeaturedCat('lucky_koi')).toBe(true);

    // 好友挑衅直达 Lv.1 并过关 -> 发放赏金（每关限领 1 次），且严禁写入 completedLevelIds
    const started = session.startChallengeFromToken('L1-10');
    expect(started.ok).toBe(true);
    const moves = session.getWinningMoveCatIds();
    let out = null;
    for (let i = 0; i < moves.length; i++) {
      out = session.tapCatDirect(moves[i]!, 2000 + i * 200);
    }
    expect(out?.victorySnapshot?.challengeReward).toEqual({
      fishTreats: 2,
      beatTargetMoves: true,
    });
    expect(out?.victorySnapshot?.challengeVictorySummary).toContain('反超成功');
    expect(session.getSave().completedLevelIds).not.toContain('lv-01');
    expect(session.getCompletedMainCount()).toBe(0);
  });

  it('线性选关解锁、每局 1 次免费单步提示、对局刷新持久化、双标签拆礼合并与容器防重复弹窗', async () => {
    const storage = new MemoryStorageAdapter();
    const tab1 = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await tab1.init();

    // 1) 线性解锁：全新玩家仅解锁 Lv.1
    expect(tab1.getMaxUnlockedMainLevel()).toBe(1);
    expect(tab1.isMainLevelUnlocked(1)).toBe(true);
    expect(tab1.isMainLevelUnlocked(2)).toBe(false);
    expect(tab1.isMainLevelUnlocked(20)).toBe(false);

    // 2) 双标签页并发拆礼：Tab A 与 Tab B 在同一 storage 上分别拆不同好友单号，绝不互相覆盖！
    const tabA = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    const tabB = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await tabA.init();
    await tabB.init();

    const fA = generateStationCode('concurrent-friend-a');
    const fB = generateStationCode('concurrent-friend-b');
    expect(tabA.redeemFriendGiftCode(fA).ok).toBe(true);
    await tabA.flushPersist();
    expect(tabB.redeemFriendGiftCode(fB).ok).toBe(true);
    await tabB.flushPersist();

    const merged = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await merged.init();
    const giftStatus = merged.getShareGiftStatus();
    expect(giftStatus.claimedCodes.length).toBe(2);
    expect(giftStatus.claimedCount).toBe(2);
    // 2 档解锁限定招财快递袋（lucky_pouch），与 Lv.1 破角运动鞋盒互不撞车
    expect(giftStatus.bonusUnlockedSkins).toContain('lucky_pouch');

    // 通关 Lv.1 -> 线性解锁推进至 Lv.2，并正常解锁 Lv.1 的 torn_shoebox
    const lv1Moves = merged.getWinningMoveCatIds();
    let lv1Win = null;
    for (let i = 0; i < lv1Moves.length; i++) {
      lv1Win = merged.tapCatDirect(lv1Moves[i]!, 5000 + i * 100);
    }
    expect(lv1Win?.victorySnapshot).toBeTruthy();
    expect(lv1Win?.victorySnapshot?.newlyUnlockedSkin?.id).toBe('torn_shoebox');
    expect(merged.getMaxUnlockedMainLevel()).toBe(2);
    expect(merged.isMainLevelUnlocked(2)).toBe(true);
    expect(merged.isMainLevelUnlocked(3)).toBe(false);

    // 3) 进入 Lv.2 验证每局 1 次免费单步提示（绝不连续自动指路）
    merged.loadMainLevel(2);
    expect(merged.getRemainingFreeHints()).toBe(1);
    expect(merged.canUseFreeHint()).toBe(true);
    const hint1 = merged.requestFreeManualGuide();
    expect(hint1.granted).toBe(true);
    expect(hint1.guide?.catId).toBeTruthy();
    expect(merged.getRemainingFreeHints()).toBe(0);
    expect(merged.canUseFreeHint()).toBe(false);
    // 同局第二次免费提示必须被拒绝
    expect(merged.requestFreeManualGuide()).toEqual({
      granted: false,
      guide: null,
      reason: 'no_free_left',
    });

    // 执行提示的那 1 步后，单步引导立即清零（不自动续指下一步）
    merged.tapCatDirect(hint1.guide!.catId, 6200);
    expect(merged.computeTutorialGuide()).toBeNull();

    // 4) 对局刷新持久化：Lv.2 走完 1 步后刷新重进，应完整恢复残局与已用提示次数！
    const beforeReloadState = merged.getState();
    expect(beforeReloadState.moveCount).toBe(1);
    await merged.flushPersist();

    const reloadedRun = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await reloadedRun.init();
    expect(reloadedRun.getState().levelId).toBe(beforeReloadState.levelId);
    expect(reloadedRun.getState().moveCount).toBe(1);
    expect(reloadedRun.getState().cats.length).toBe(beforeReloadState.cats.length);
    expect(reloadedRun.getRemainingFreeHints()).toBe(0);

    // 通过 hint_step 激励位可额外获得 1 步单步提示
    reloadedRun.beginSimulatedAd('hint_step', 3000);
    reloadedRun.adGate.tick(3000);
    const hintAdDone = reloadedRun.commitSimulatedAdClaim(7000);
    expect(hintAdDone.applied).toBe(true);
    expect(reloadedRun.computeTutorialGuide()?.catId).toBeTruthy();
  });

  it('好友越级挑战不击穿主线线性解锁，且冷启动双标签“先通关 vs 先拆礼”无损合并', async () => {
    const storage = new MemoryStorageAdapter();
    const tabGift = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    const tabPlay = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await tabGift.init();
    await tabPlay.init();

    // Tab A 先拆 2 个好友单号落盘
    const c1 = generateStationCode('cold-start-gift-1');
    const c2 = generateStationCode('cold-start-gift-2');
    expect(tabGift.redeemFriendGiftCode(c1).ok).toBe(true);
    expect(tabGift.redeemFriendGiftCode(c2).ok).toBe(true);
    await tabGift.flushPersist();

    // Tab B（冷启动不同初始单号）打通 Lv.1 后落盘，不得覆盖丢失 Tab A 已拆的 2 个礼盒！
    const lv1Moves = tabPlay.getWinningMoveCatIds();
    for (let i = 0; i < lv1Moves.length; i++) {
      tabPlay.tapCatDirect(lv1Moves[i]!, 1000 + i * 100);
    }
    await tabPlay.flushPersist();

    const verified = new GameSessionController({ storage, policy: WEB_PLATFORM_POLICY });
    await verified.init();
    expect(verified.getShareGiftStatus().claimedCount).toBe(2);
    expect(verified.getMaxUnlockedMainLevel()).toBe(2);

    // 此时仅解锁到 Lv.2；通过好友深链挑战直入 Lv.25 并获胜，不得跳开中间 Lv.3..26 锁，且「下一关」回落至玩家自身解锁前沿 Lv.2
    verified.loadMainLevel(2);
    expect(verified.startChallengeFromToken('L25-30').ok).toBe(true);
    expect(verified.getSave().currentLevelNumber).toBe(2);
    const lv25Moves = verified.getWinningMoveCatIds();
    for (let i = 0; i < lv25Moves.length; i++) {
      verified.tapCatDirect(lv25Moves[i]!, 3000 + i * 100);
    }
    expect(verified.getMaxUnlockedMainLevel()).toBe(2);
    expect(verified.isMainLevelUnlocked(3)).toBe(false);
    expect(verified.isMainLevelUnlocked(26)).toBe(false);

    const returned = verified.advanceAfterVictory();
    expect(returned.levelNumber).toBe(2);
  });

  it('回归：并发双标签写前合并与扣款不复活、主线残局不被挑战冲掉、付费提示预验与档案续局', async () => {
    // 1) 两个标签页在任一异步落盘完成前各拆一份不同礼盒，且随后一页消费小鱼干、另一页切静音：不丢单且不复活已花余额
    const sharedStorage = new MemoryStorageAdapter();
    const t1 = new GameSessionController({ storage: sharedStorage, policy: WEB_PLATFORM_POLICY });
    const t2 = new GameSessionController({ storage: sharedStorage, policy: WEB_PLATFORM_POLICY });
    await t1.init();
    await t2.init();

    const g1 = generateStationCode('simultaneous-gift-1');
    const g2 = generateStationCode('simultaneous-gift-2');
    expect(t1.redeemFriendGiftCode(g1).ok).toBe(true);
    expect(t2.redeemFriendGiftCode(g2).ok).toBe(true);
    await Promise.all([t1.flushPersist(), t2.flushPersist()]);

    const checkMerged = new GameSessionController({
      storage: sharedStorage,
      policy: WEB_PLATFORM_POLICY,
    });
    await checkMerged.init();
    expect(checkMerged.getShareGiftStatus().claimedCount).toBe(2);
    const treatsBeforeSpend = checkMerged.getFishTreats();
    expect(checkMerged.consumeFishTreat().consumed).toBe(true);
    await checkMerged.flushPersist();

    // 旧实例 t1 仅改静音并保存，不得把已花掉的 1 条小鱼干恢复回来
    t1.setMuted(true);
    await t1.flushPersist();
    const afterMuteReload = new GameSessionController({
      storage: sharedStorage,
      policy: WEB_PLATFORM_POLICY,
    });
    await afterMuteReload.init();
    expect(afterMuteReload.getFishTreats()).toBe(treatsBeforeSpend - 1);

    // 2) 主线 Lv.1 走 1 步后打开好友挑战 L60-help：不冲掉 Lv.1 残局；越级赢 Lv.60 不盖 ALL CLEAR；回主线恢复 Lv.1 第 1 步且通关后档案计满 9 步
    const runStorage = new MemoryStorageAdapter();
    const player = new GameSessionController({
      storage: runStorage,
      policy: WEB_PLATFORM_POLICY,
    });
    await player.init();
    const firstMoveId = player.getWinningMoveCatIds()[0]!;
    player.tapCatDirect(firstMoveId, 1000);
    await player.flushPersist();
    expect(player.getState().moveCount).toBe(1);

    expect(player.startChallengeFromToken('L60-help').ok).toBe(true);
    const lv60Moves = player.getWinningMoveCatIds();
    let lv60Out = null;
    for (let i = 0; i < lv60Moves.length; i++) {
      lv60Out = player.tapCatDirect(lv60Moves[i]!, 2000 + i * 50);
    }
    expect(lv60Out?.victorySnapshot?.receipt.allMainCleared).toBe(false);

    // 从挑战返回主线，应无损恢复 Lv.1 已走 1 步的残局，再刷新后打完余下步数，档案累计步数完整包含全 9 步
    player.advanceAfterVictory();
    expect(player.getLevel().levelNumber).toBe(1);
    expect(player.getState().moveCount).toBe(1);
    await player.flushPersist();

    const reloadedMain = new GameSessionController({
      storage: runStorage,
      policy: WEB_PLATFORM_POLICY,
    });
    await reloadedMain.init();
    expect(reloadedMain.getState().moveCount).toBe(1);
    const restMoves = reloadedMain.getWinningMoveCatIds();
    for (let i = 0; i < restMoves.length; i++) {
      reloadedMain.tapCatDirect(restMoves[i]!, 4000 + i * 50);
    }
    expect(reloadedMain.getStationArchiveSummary().totalMoves).toBeGreaterThanOrEqual(
      9 + lv60Moves.length
    );

    // 4) 付费提示在有解盘面通过激励位买到后刷新仍保留该步指引，且广告观看期间若棋盘变动（stateVersion 变化）拒绝误兑现
    reloadedMain.loadMainLevel(2);
    expect(reloadedMain.requestFreeManualGuide().granted).toBe(true);
    // 先消耗免费提示那 1 步，再通过激励位兑换第 2 次提示并立即刷新，刷新后提示仍保留
    reloadedMain.tapCatDirect(reloadedMain.computeTutorialGuide()!.catId, 7000);
    expect(reloadedMain.computeTutorialGuide()).toBeNull();
    expect(reloadedMain.commitDirectPlacement('hint_step', 7100, false).applied).toBe(true);
    expect(reloadedMain.computeTutorialGuide()?.catId).toBeTruthy();
    await reloadedMain.flushPersist();

    const reloadedWithPaidHint = new GameSessionController({
      storage: runStorage,
      policy: WEB_PLATFORM_POLICY,
    });
    await reloadedWithPaidHint.init();
    expect(reloadedWithPaidHint.computeTutorialGuide()?.catId).toBeTruthy();

    reloadedWithPaidHint.beginSimulatedAd('hint_step', 3000);
    reloadedWithPaidHint.tapCatDirect(reloadedWithPaidHint.computeTutorialGuide()!.catId, 8000);
    reloadedWithPaidHint.adGate.tick(3000);
    expect(reloadedWithPaidHint.commitSimulatedAdClaim(11000).applied).toBe(false);
  });

  it('v3.0 主动道具闭环：纯内存撤回栈（防透视清空 + 不落盘）与移出 2 猫缓冲槽手动点按入箱', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: XHS_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await session.init();

    // Lv.1 先走 1 步，再撤回 1 步：验证内存撤回栈生效且 activeRun 不含 undoStack 字段
    const moves = session.getWinningMoveCatIds();
    expect(session.canUndoLastMove()).toBe(false);
    session.tapCatDirect(moves[0]!, 1000);
    expect(session.getState().moveCount).toBe(1);
    expect(session.canUndoLastMove()).toBe(true);
    await session.flushPersist();
    const rawSaved = await storage.getItem('cat-box-jam-v3');
    expect(rawSaved).toBeTruthy();
    expect(rawSaved).not.toContain('undoStack');

    const undoRes = session.commitDirectPlacement('undo_move', 1200, true);
    expect(undoRes.applied).toBe(true);
    expect(session.getState().moveCount).toBe(0);
    expect(session.getRemainingUndos()).toBe(1);

    // 切到 Lv.16 验证翻纸袋（paper_bag_revealed）立刻清空撤回栈防透视作弊
    session.loadMainLevel(16);
    const lv16Moves = session.getWinningMoveCatIds();
    let clearedByBag = false;
    for (let i = 0; i < lv16Moves.length; i++) {
      const out = session.tapCatDirect(lv16Moves[i]!, 2000 + i * 100);
      if (out.events.some((e) => e.type === 'paper_bag_revealed')) {
        expect(session.getUndoStackDepth()).toBe(0);
        expect(session.canUndoLastMove()).toBe(false);
        clearedByBag = true;
        break;
      }
    }
    expect(clearedByBag).toBe(true);

    // 验证「移出 2 猫」到 bufferSlots + 异色拒绝 + 同色手动点按入箱 + 清空撤回栈
    session.loadMainLevel(6);
    // 故意先塞 2 只异色猫进猫垫
    const st = session.getState();
    const activeColor = st.boxes[st.activeBoxIndex]!.color;
    let putInSlots = 0;
    for (let guard = 0; guard < 15 && putInSlots < 2; guard++) {
      const cur = session.getState();
      const nonMatch = cur.cats.find((c) => c.color !== activeColor && !c.sleeping && !c.taped);
      if (!nonMatch) break;
      const out = session.tapCatDirect(nonMatch.id, 4000 + guard * 100);
      if (!out.ignored && out.events.some((e) => e.type === 'cat_slid_out' && e.destination === 'slot')) {
        putInSlots += 1;
      }
    }
    if (session.getState().slots.length > 0) {
      const slotsBefore = session.getState().slots.length;
      const evac = session.commitDirectPlacement('evacuate_two', 6000, false);
      expect(evac.applied).toBe(true);
      expect(session.getState().bufferSlots.length).toBe(Math.min(2, slotsBefore));
      expect(session.getState().slots.length).toBe(slotsBefore - session.getState().bufferSlots.length);
      expect(session.canEvacuateTray()).toBe(false); // 非空且单局限 1 次，禁止叠加
      expect(session.getUndoStackDepth()).toBe(0); // 使用移出 2 猫后清空撤回栈

      // 异色点按缓冲槽应拒绝且不改状态
      const rejectOut = session.tapBufferCat(0, 6200);
      if (session.getState().bufferSlots[0]?.color !== session.getState().boxes[session.getState().activeBoxIndex]?.color) {
        expect(rejectOut.events.some((e) => e.type === 'buffer_cat_rejected')).toBe(true);
      }
    }
  });

  it('v3.0 运营四件套与无头经济模拟：单人 Lv.1-20 产出健康、连胜火焰 4 规则、每 5 关礼盒、7 日签防回拨与 3-5 爱心印章', async () => {
    let mockDay = 1;
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, mockDay),
    });
    await session.init();

    // 1) 7 日签与本地日期防回拨测试
    expect(session.getCheckInStatus().canClaimToday).toBe(true);
    expect(session.claimDailyCheckIn().ok).toBe(true); // Day 1: +2 小鱼干
    expect(session.claimDailyCheckIn().reason).toBe('already_claimed_today');

    // 系统时间回拨到前一天：严禁签到
    mockDay = 0;
    const rollbackRes = session.claimDailyCheckIn();
    expect(rollbackRes.ok).toBe(false);
    expect(rollbackRes.reason).toBe('clock_rollback');

    // 推进到 Day 2 & Day 3：第 3 天解锁限定容器 felt_nest（毛毡猫窝）
    mockDay = 2;
    expect(session.claimDailyCheckIn().ok).toBe(true);
    mockDay = 3;
    const day3 = session.claimDailyCheckIn();
    expect(day3.ok).toBe(true);
    expect(day3.unlockedSkin?.id).toBe('felt_nest');
    expect(session.isContainerSkinUnlocked('felt_nest')).toBe(true);

    // 推进至 Day 7：第 7 天解锁限定主子 peach_mochi（蜜桃奶酥）
    for (let d = 4; d <= 7; d++) {
      mockDay = d;
      const r = session.claimDailyCheckIn();
      expect(r.ok).toBe(true);
      if (d === 7) {
        expect(r.unlockedCat?.id).toBe('peach_mochi');
        expect(session.isLoungeCatUnlockedNow('peach_mochi')).toBe(true);
      }
    }

    // 2) 无头单人打通 Lv.1–10：验证连胜火焰、5连胜送额外免费提示、每5关礼盒、最佳步数与独立印章实时同步
    const soloStorage = new MemoryStorageAdapter();
    const solo = new GameSessionController({
      storage: soloStorage,
      policy: WEB_PLATFORM_POLICY,
      nowDate: () => new Date(2026, 11, 2),
    });
    await solo.init();

    let milestone5Claimed = false;
    let milestone10Claimed = false;
    for (let lv = 1; lv <= 10; lv++) {
      solo.loadMainLevel(lv, { preserveStreak: true });
      if (lv === 6) {
        // 5 连胜后应自动获得每局额外 1 次免费提示（共 2 次）
        expect(solo.getWinStreak()).toBe(5);
        expect(solo.getRemainingFreeHints()).toBe(2);
      }
      const winMoves = solo.getWinningMoveCatIds();
      let winOut = null;
      for (let i = 0; i < winMoves.length; i++) {
        const mv = winMoves[i]!;
        winOut = mv.startsWith('buffer:')
          ? solo.tapBufferCat(0, 10000 + lv * 1000 + i * 50)
          : solo.tapCatDirect(mv, 10000 + lv * 1000 + i * 50);
      }
      expect(solo.getState().status).toBe('won');
      expect(solo.getLevelBestMoves(lv)).toBe(winMoves.length);
      if (lv === 5 && winOut?.victorySnapshot?.claimedMilestoneChest?.levelMilestone === 5) {
        milestone5Claimed = true;
      }
      if (lv === 10 && winOut?.victorySnapshot?.claimedMilestoneChest?.levelMilestone === 10) {
        milestone10Claimed = true;
      }
    }

    expect(milestone5Claimed).toBe(true);
    expect(milestone10Claimed).toBe(true);
    expect(solo.getWinStreak()).toBe(10);
    expect(solo.getBestWinStreak()).toBe(10);
    // 经济健康度：单人无社交打通 Lv.1-10 获得小鱼干在合理区间（25~45 条，足够喂满几只猫但不会无限通胀）
    expect(solo.getFishTreats()).toBeGreaterThanOrEqual(24);
    expect(solo.getFishTreats()).toBeLessThanOrEqual(45);

    // 独立印章换用后实时更新当前结算面单
    expect(solo.setSelectedStampCatId('calico_cat')).toBe(true);
    expect(solo.getLastVictorySnapshot()?.receipt.stampCatId).toBe('calico_cat');

    // 规则 1：重刷老关 Lv.1 绝不涨连胜
    solo.loadMainLevel(1, { preserveStreak: true });
    const replayMoves = solo.getWinningMoveCatIds();
    for (let i = 0; i < replayMoves.length; i++) {
      solo.tapCatDirect(replayMoves[i]!, 50000 + i * 50);
    }
    expect(solo.getWinStreak()).toBe(10);

    // 规则 3：进入前沿关 Lv.11 走出有效步后主动重开 -> 警告且清零连胜
    solo.loadMainLevel(11, { preserveStreak: true });
    const lv11First = solo.getWinningMoveCatIds()[0]!;
    solo.tapCatDirect(lv11First, 60000);
    expect(solo.shouldWarnWinStreakBreak()).toBe(true);
    solo.restartCurrentLevel();
    expect(solo.getWinStreak()).toBe(0);

    // 3) 极轻 3–5 颗爱心撸猫：喂 3 条小鱼干填满大橘爱心 -> 解锁专属印章 + 触发 1 只满心里程碑 (+4 小鱼干)
    const treatsBeforeFeed = solo.getFishTreats();
    const f1 = solo.feedCatWithFishTreat('orange_tabby');
    expect(f1.consumed).toBe(true);
    expect(f1.heartStatus.current).toBe(1);
    expect(f1.justMaxedHeart).toBe(false);
    solo.feedCatWithFishTreat('orange_tabby');
    const f3 = solo.feedCatWithFishTreat('orange_tabby');
    expect(f3.heartStatus.maxed).toBe(true);
    expect(f3.justMaxedHeart).toBe(true);
    expect(f3.triggeredMilestone?.requiredMaxedCats).toBe(1);
    // 消费 3 条 + 里程碑奖励 4 条 = 净增 1 条
    expect(solo.getFishTreats()).toBe(treatsBeforeFeed - 3 + 4);
    expect(solo.getMaxedHeartCatsCount()).toBe(1);
  });

  it('一键直接分享礼盒：点击即按 1/3 -> 2/3 -> 3/3 依次领奖并持久化，满 3 次后幂等封顶', async () => {
    const storage = new MemoryStorageAdapter();
    const ctrl = new GameSessionController({ storage });
    await ctrl.init();

    const treatsStart = ctrl.getFishTreats();
    const r1 = ctrl.claimDirectShareGift();
    expect(r1.ok).toBe(true);
    expect(r1.claimedTier).toBe(1);
    expect(r1.fishTreatsAdded).toBe(4);
    expect(ctrl.getFishTreats()).toBe(treatsStart + 4);

    const r2 = ctrl.claimDirectShareGift();
    expect(r2.ok).toBe(true);
    expect(r2.claimedTier).toBe(2);
    expect(r2.unlockedSkin?.id).toBe('lucky_pouch');

    const r3 = ctrl.claimDirectShareGift();
    expect(r3.ok).toBe(true);
    expect(r3.claimedTier).toBe(3);
    expect(r3.unlockedCat?.id).toBe('lucky_koi');

    const r4 = ctrl.claimDirectShareGift();
    expect(r4.ok).toBe(false);
    expect(r4.alreadyMaxed).toBe(true);

    await ctrl.flushPersist();
    const reloaded = new GameSessionController({ storage });
    await reloaded.init();
    const status = reloaded.getShareGiftStatus();
    expect(status.claimedCount).toBe(3);
    expect(status.bonusUnlockedSkins).toContain('lucky_pouch');
    expect(status.bonusUnlockedCats).toContain('lucky_koi');
    expect(reloaded.getFishTreats()).toBe(treatsStart + 4 + 6 + 8);
  });
});
