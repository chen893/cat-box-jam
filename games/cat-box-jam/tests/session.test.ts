import { describe, expect, it } from 'vitest';
import { getDailyLevel, solveLevelAStar, VERIFIED_DAILY_POOL } from '@cat-box-jam/core';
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

  it('在 GameSessionController 中重放真实 Lv.10 通关：末步连锁 4 入箱 2 封箱 + 正确触发极限卡点王且 Combo 不虚增', async () => {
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
    expect(lastOut!.victorySnapshot!.receipt.clutchEscape).toBe(true);

    // 确认 Combo 仅由 cat_entered_box 推动（绝不被 box_sealed 重复递增）
    const enteredCount = lastOut!.events.filter((e) => e.type === 'cat_entered_box').length;
    const sealedCount = lastOut!.events.filter((e) => e.type === 'box_sealed').length;
    expect(enteredCount).toBeGreaterThanOrEqual(2);
    expect(sealedCount).toBeGreaterThanOrEqual(2);
    expect(lastOut!.enteredPlops.length).toBe(enteredCount);
    expect(lastOut!.maxComboInBatch).toBe(enteredCount);

    const stamp = resolveStampBadge(lastOut!.victorySnapshot!.receipt);
    expect(stamp.title).toBe('极限卡点王');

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

    // Lv.10 通关：真实单步双封箱应产出「本局猫的口供」
    session.loadMainLevel(10);
    const lv10Moves = session.getWinningMoveCatIds();
    let lv10WinOut = null;
    for (let i = 0; i < lv10Moves.length; i++) {
      lv10WinOut = session.tapCatDirect(lv10Moves[i], 5000 + i * 300);
    }
    const conf = lv10WinOut?.victorySnapshot?.receipt.confession;
    expect(conf).not.toBeNull();
    expect(conf?.kind).toBe('double_seal');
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

  it('旧存档缺少 V3 字段时无缝迁移，且败局签锅便签在同一关通关后自动翻面销条', async () => {
    const legacySave = JSON.stringify({
      completedLevelIds: ['lv-01'],
      currentLevelNumber: 2,
      selectedContainer: 'torn_shoebox',
      muted: false,
      tutorialCompleted: true,
      notifiedUnlockedSkins: ['torn_shoebox'],
      seenUnlockedSkins: ['torn_shoebox'],
    });
    const storage = new MemoryStorageAdapter();
    await storage.setItem('cat-box-jam-web-mvp-v1', legacySave);

    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    expect(session.shouldStartAtHomeHub()).toBe(true);
    expect(session.getFeaturedCatId()).toBe('orange_tabby');
    expect(session.getUnlockedLoungeCats().length).toBe(4);

    // 故意在 Lv.2 触发一次死局以签下锅便签（优先点可滑出的非匹配猫）
    for (let step = 0; step < 30; step++) {
      const st = session.getState();
      if (st.status !== 'playing') break;
      const activeColor = st.boxes[st.activeBoxIndex]?.color;
      const ordered = [
        ...st.cats.filter((c) => !c.sleeping && c.color !== activeColor),
        ...st.cats.filter((c) => !c.sleeping && c.color === activeColor),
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
    expect(session.getState().status).toBe('lost');
    expect(session.hasPendingBlameNoteForCurrentLevel()).toBe(true);

    // 重开 Lv.2 并通关 -> 便签翻面销条
    session.restartCurrentLevel();
    const winMoves = session.getWinningMoveCatIds();
    let winOut = null;
    for (let i = 0; i < winMoves.length; i++) {
      winOut = session.tapCatDirect(winMoves[i], 6000 + i * 100);
    }
    expect(winOut?.victorySnapshot?.receipt.blameNoteCleared).toBe(true);
    expect(session.hasPendingBlameNoteForCurrentLevel()).toBe(false);
  });
});
