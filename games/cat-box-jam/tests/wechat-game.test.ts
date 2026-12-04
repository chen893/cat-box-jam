import { describe, expect, it, vi } from 'vitest';
import { MAIN_LEVELS, createGameState } from '@cat-box-jam/core';
import {
  BoardRenderer,
  PetCatRenderer,
  type BoardCanvasHost,
  type CanvasLike,
} from '@cat-box-jam/render';
import {
  GAME_COPY,
  GameSessionController,
  MemoryStorageAdapter,
  WECHAT_GAME_PLATFORM_POLICY,
  type ExecutableReviveChoice,
} from '@cat-box-jam/session';
import { bootstrapWechatGame } from '../apps/wechat-game/src/game.ts';
import {
  computeWxHomeHubLayout,
  WX_AGE_NOTICE_TITLE,
  WX_WRITE_LOCK_BADGE_TEXT,
} from '../apps/wechat-game/src/wx-home-hub.ts';
import { renderWxTopHud } from '../apps/wechat-game/src/wx-hud.ts';
import { renderWxDeadEndModal, renderWxVictoryModal } from '../apps/wechat-game/src/wx-modals.ts';
import {
  buildWechatSharePayload,
  CompositeFrameLoop,
  computeDeadEndModalLayout,
  computeWechatPropDockLayout,
  DEAD_END_MODAL_DELAY_MS,
  DeadEndReviveCache,
  filterWechatReviveChoices,
  formatWechatReviveChoice,
  InboundQueryTracker,
  parseWechatInboundQuery,
  TERMINAL_ANIM_SETTLE_PAD_MS,
  TerminalOverlayDelayController,
  VICTORY_MODAL_DELAY_MS,
  VICTORY_MODAL_MAX_DELAY_MS,
} from '../apps/wechat-game/src/wechat-runtime.ts';
import {
  createWxBoardHost,
  readWxHostMetrics,
  setupWxRuntimeGuards,
  setupWxShareMenu,
  shareOrSaveWxCatPolaroid,
  shareOrSaveWxReceipt,
  WxMediaAudioBridge,
  WxMinimalSoundBridge,
  WxRewardedVideoManager,
  WxStorageAdapter,
} from '../apps/wechat-game/src/wx-adapter.ts';
import type {
  WxGameGlobal,
  WxInnerAudioContext,
  WxRewardedVideoAd,
  WxShareAppMessagePayload,
  WxTouchEvent,
  WxWebAudioContext,
} from '../apps/wechat-game/src/wx-types.ts';

function createMockWxApi(overrides: Partial<WxGameGlobal> = {}): WxGameGlobal {
  const store = new Map<string, string>();
  return {
    createCanvas: () =>
      ({
        width: 0,
        height: 0,
        getContext: () => null,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>,
    getSystemInfoSync: () => ({
      windowWidth: 375,
      windowHeight: 667,
      pixelRatio: 2,
      statusBarHeight: 20,
    }),
    getStorage: ({ key, success, fail }) => {
      if (store.has(key)) {
        success?.({ data: store.get(key) });
      } else {
        fail?.({ errMsg: 'getStorage:fail data not found' });
      }
    },
    setStorage: ({ key, data, success }) => {
      store.set(key, data);
      success?.();
    },
    onTouchStart: () => {},
    ...overrides,
  };
}

function makeChoice(
  isFreeOnce: boolean
): ExecutableReviveChoice {
  return {
    type: 'expand_dock',
    label: '加开第 3 打包台',
    isFreeOnce,
    directFree: isFreeOnce,
    directBadgeText: isFreeOnce ? '限免' : '看视频',
  };
}

describe('微信小游戏运行时核心防线与交互逻辑', () => {
  it('P0-1: DeadEndReviveCache 按 sessionId + stateVersion 缓存，避免 60fps 重复求解', () => {
    const cache = new DeadEndReviveCache();
    const compute = vi.fn(() => [makeChoice(false)]);

    // 连续 60 帧仅计算 1 次
    for (let i = 0; i < 60; i++) {
      const res = cache.getChoices(1, 10, 'lost', compute);
      expect(res).toHaveLength(1);
    }
    expect(compute).toHaveBeenCalledTimes(1);

    // stateVersion 变更时重新计算
    cache.getChoices(1, 11, 'lost', compute);
    expect(compute).toHaveBeenCalledTimes(2);

    // sessionId 变更时重新计算
    cache.getChoices(2, 11, 'lost', compute);
    expect(compute).toHaveBeenCalledTimes(3);

    // 复活或离开 lost 状态时自动清空缓存，再次进入同键会重新计算
    const playingRes = cache.getChoices(2, 11, 'playing', compute);
    expect(playingRes).toHaveLength(0);
    cache.getChoices(2, 11, 'lost', compute);
    expect(compute).toHaveBeenCalledTimes(4);

    // 显式 clear() 后重新计算
    cache.clear();
    cache.getChoices(2, 11, 'lost', compute);
    expect(compute).toHaveBeenCalledTimes(5);
  });

  it('P0-2: 完整支持 2.0 救场选项展示、角标映射、无广告位合规降级与自适应弹窗高度', () => {
    const choices = [makeChoice(false)];

    // 配置广告位时保留救场项
    const withAd = filterWechatReviveChoices(choices, true);
    expect(withAd.map((c) => c.type)).toEqual(['expand_dock']);
    const vm0 = formatWechatReviveChoice(withAd[0]!);
    expect(vm0.title).toContain('第 3 打包台');
    expect(vm0.badgeText).toBe('看视频');

    expect(filterWechatReviveChoices(choices, false, 0)).toHaveLength(0);
    const fallback = filterWechatReviveChoices(choices, false, 2);
    expect(fallback).toHaveLength(1);
    const fishFallbackVm = formatWechatReviveChoice(fallback[0]!, false, 2);
    expect(fishFallbackVm.badgeText).toBe('1鱼干');
    expect(fishFallbackVm.usesFish).toBe(true);
    expect(fishFallbackVm.isFree).toBe(false);

    const freeChoices = [makeChoice(true)];
    const freeOnly = filterWechatReviveChoices(freeChoices, false, 0);
    expect(freeOnly).toHaveLength(1);
    expect(formatWechatReviveChoice(freeOnly[0]!, false, 0).badgeText).toBe('限免');

    // 弹窗高度随 0 / 1 / 2 选项及连胜警示条自适应递增且在 320x568 小屏不溢出
    const l0 = computeDeadEndModalLayout(320, 568, 64, 0, false);
    const l1 = computeDeadEndModalLayout(320, 568, 64, 1, false);
    const l2 = computeDeadEndModalLayout(320, 568, 64, 2, true);
    expect(l0.choiceRects).toHaveLength(0);
    expect(l0.emptyHintY).not.toBeNull();
    expect(l1.choiceRects).toHaveLength(1);
    expect(l2.choiceRects).toHaveLength(2);
    expect(l2.streakWarningRect).not.toBeNull();
    expect(l2.card.h).toBeGreaterThan(l1.card.h);
    expect(l1.card.h).toBeGreaterThan(l0.card.h);
    expect(l2.card.y).toBeGreaterThanOrEqual(64);
    expect(l2.card.y + l2.card.h).toBeLessThanOrEqual(568);
    expect(l2.choiceRects[0]!.y + l2.choiceRects[0]!.h).toBeLessThan(l2.choiceRects[1]!.y);
    expect(l2.choiceRects[1]!.y + l2.choiceRects[1]!.h).toBeLessThan(l2.retryBtn.y);
    expect(l2.helpBtn.x + l2.helpBtn.w).toBeLessThan(l2.retryBtn.x);
  });

  it('P0-3: WxRewardedVideoManager 防重入互斥、实例复用/预加载、严格 isEnded===true 且清理监听无泄漏', async () => {
    const closeListeners = new Set<(res?: { isEnded?: boolean }) => void>();
    const errorListeners = new Set<(err: unknown) => void>();
    let showShouldFailOnce = true;
    const loadSpy = vi.fn(() => Promise.resolve());
    const showSpy = vi.fn(() => {
      if (showShouldFailOnce) {
        showShouldFailOnce = false;
        return Promise.reject(new Error('not_ready'));
      }
      return Promise.resolve();
    });

    const mockAd: WxRewardedVideoAd = {
      load: loadSpy,
      show: showSpy,
      onClose: (cb) => {
        closeListeners.add(cb);
      },
      offClose: (cb) => {
        closeListeners.delete(cb);
      },
      onError: (cb) => {
        errorListeners.add(cb);
      },
      offError: (cb) => {
        errorListeners.delete(cb);
      },
    };
    const createAdSpy = vi.fn(() => mockAd);
    const api = createMockWxApi({ createRewardedVideoAd: createAdSpy });
    const manager = new WxRewardedVideoManager(api);

    // 预加载创建并缓存单例（重复 preload 不重复创建）
    expect(manager.preload('adunit-1')).toBe(true);
    expect(manager.preload('adunit-1')).toBe(true);
    expect(createAdSpy).toHaveBeenCalledTimes(1);
    expect(loadSpy).toHaveBeenCalledTimes(1);

    // 首次点击触发展示（自动回退 load -> show），期间并发二次点击必须被互斥拦截
    const firstPromise = manager.show('adunit-1');
    expect(manager.isInFlight()).toBe(true);
    const concurrentRes = await manager.show('adunit-1');
    expect(concurrentRes).toEqual({
      ended: false,
      busy: true,
      error: 'ad_in_flight',
    });

    // 等微任务完成 show reject -> load -> show
    await Promise.resolve();
    await Promise.resolve();
    expect(closeListeners.size).toBe(1);
    expect(errorListeners.size).toBe(1);

    // 中途关闭（isEnded: false）不得发奖，且必须释放锁并清理监听
    for (const cb of [...closeListeners]) cb({ isEnded: false });
    const firstRes = await firstPromise;
    expect(firstRes).toEqual({ ended: false });
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);

    // 再次点击复用同一单例，完整看完（isEnded: true）才发奖
    const secondPromise = manager.show('adunit-1');
    expect(createAdSpy).toHaveBeenCalledTimes(1);
    for (const cb of [...closeListeners]) cb({ isEnded: true });
    expect(await secondPromise).toEqual({ ended: true });
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);

    // 异常/错误分支同样必须释放互斥锁与监听
    const thirdPromise = manager.show('adunit-1');
    for (const cb of [...errorListeners]) cb({ errCode: 1004 });
    const thirdRes = await thirdPromise;
    expect(thirdRes.ended).toBe(false);
    expect(thirdRes.error).toBe('ad_load_or_show_failed');
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);
  });

  it('P0-4: CompositeFrameLoop 切后台彻底停 RAF，切回前台重置帧间隔恢复渲染', () => {
    let onHideCb: (() => void) | null = null;
    let onShowCb: (() => void) | null = null;
    const api = createMockWxApi({
      onHide: (cb) => {
        onHideCb = cb;
      },
      onShow: (cb) => {
        onShowCb = cb;
      },
    });
    const host = createWxBoardHost(
      api,
      { windowWidth: 375, windowHeight: 667, pixelRatio: 2, topSafePx: 48, bottomSafePx: 0 },
      98
    );

    let nowMs = 1000;
    let nextRafId = 1;
    const pendingCallbacks = new Map<number, (time: number) => void>();
    const cancelledIds: number[] = [];
    const frames: Array<{ nowMs: number; dtMs: number }> = [];

    const loop = new CompositeFrameLoop({
      requestAnimationFrame: (cb) => {
        const id = nextRafId++;
        pendingCallbacks.set(id, cb);
        return id;
      },
      cancelAnimationFrame: (id) => {
        cancelledIds.push(id);
        pendingCallbacks.delete(id);
      },
      now: () => nowMs,
      isHidden: () => host.isHidden(),
      onVisibilityChange: (cb) => host.onVisibilityChange(cb),
      onFrame: (t, dt) => frames.push({ nowMs: t, dtMs: dt }),
    });

    const flushNextFrame = () => {
      const first = pendingCallbacks.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      pendingCallbacks.delete(id);
      cb(nowMs);
      return true;
    };

    loop.start();
    expect(pendingCallbacks.size).toBe(1);

    // 前台正常运行两帧
    nowMs = 1016;
    expect(flushNextFrame()).toBe(true);
    nowMs = 1032;
    expect(flushNextFrame()).toBe(true);
    expect(frames).toEqual([
      { nowMs: 1016, dtMs: 0 },
      { nowMs: 1032, dtMs: 16 },
    ]);
    expect(pendingCallbacks.size).toBe(1);

    // 切后台：立刻取消待执行 RAF，队列归零且不再调度
    onHideCb!();
    expect(host.isHidden()).toBe(true);
    expect(pendingCallbacks.size).toBe(0);
    expect(cancelledIds.length).toBeGreaterThanOrEqual(1);
    expect(loop.isActive()).toBe(false);

    // 后台停留 60 秒后切回前台：恢复调度，且首帧 dtMs 必须重置为 0（不产生 60s 跳跃）
    nowMs = 61032;
    onShowCb!();
    expect(host.isHidden()).toBe(false);
    expect(pendingCallbacks.size).toBe(1);
    expect(flushNextFrame()).toBe(true);
    expect(frames[frames.length - 1]).toEqual({ nowMs: 61032, dtMs: 0 });

    loop.stop();
    expect(pendingCallbacks.size).toBe(0);
  });

  it('P0-5: setupWxShareMenu 启用好友与朋友圈转发菜单并注册合规无诱导文案，缺失 API 时静默降级', () => {
    let registeredShareFn: (() => WxShareAppMessagePayload) | null = null;
    let registeredTimelineFn: (() => WxShareAppMessagePayload) | null = null;
    const showShareMenuSpy = vi.fn();
    const api = createMockWxApi({
      showShareMenu: showShareMenuSpy,
      onShareAppMessage: (cb) => {
        registeredShareFn = cb;
      },
      onShareTimeline: (cb) => {
        registeredTimelineFn = cb;
      },
    });

    const res = setupWxShareMenu(api, () =>
      buildWechatSharePayload({
        gameTitle: '猫猫钻纸箱',
        isDaily: false,
        levelNumber: 3,
        completedMainCount: 2,
      })
    );
    expect(res).toEqual({
      menuEnabled: true,
      callbackRegistered: true,
      timelineRegistered: true,
    });
    expect(showShareMenuSpy).toHaveBeenCalledWith({
      withShareTicket: false,
      menus: ['shareAppMessage', 'shareTimeline'],
    });
    expect(registeredShareFn).not.toBeNull();
    expect(registeredTimelineFn).not.toBeNull();
    const payload = registeredShareFn!();
    const timelinePayload = registeredTimelineFn!();
    expect(payload.title).toContain('猫猫钻纸箱');
    expect(timelinePayload.title).toBe(payload.title);
    expect(payload.title).not.toMatch(/领奖|复活|免费送|帮我|助力|邀请.*解锁/);

    const dailyPayload = buildWechatSharePayload({
      gameTitle: '猫猫钻纸箱',
      isDaily: true,
      levelNumber: 0,
      completedMainCount: 0,
    });
    expect(dailyPayload.title).toContain('今日残局');

    const legacyApi = createMockWxApi();
    expect(
      setupWxShareMenu(legacyApi, () => ({ title: '猫猫钻纸箱' }))
    ).toEqual({
      menuEnabled: false,
      callbackRegistered: false,
      timelineRegistered: false,
    });
  });

  it('P1-6: 终局弹窗按死局 260ms / 胜利 1300ms 延迟展示，重玩或切关后清理状态', () => {
    const ctrl = new TerminalOverlayDelayController();
    expect(DEAD_END_MODAL_DELAY_MS).toBe(260);
    expect(VICTORY_MODAL_DELAY_MS).toBe(1300);

    // 死局延迟 260ms
    ctrl.schedule('lost', 5, 1000);
    expect(ctrl.isOverlayVisible(5, 'lost', 1000)).toBe(false);
    expect(ctrl.isOverlayVisible(5, 'lost', 1259)).toBe(false);
    expect(ctrl.isOverlayVisible(5, 'lost', 1260)).toBe(true);

    // 胜利延迟 1300ms（完整留出 1.2s 胶带拉封+盖章+撒花高潮演出）
    ctrl.schedule('won', 6, 2000);
    expect(ctrl.isOverlayVisible(6, 'won', 3299)).toBe(false);
    expect(ctrl.isOverlayVisible(6, 'won', 3300)).toBe(true);

    // 切关/重玩重置后回到 playing 状态不展示
    ctrl.reset();
    expect(ctrl.isOverlayVisible(7, 'playing', 3000)).toBe(false);
  });

  it('P1-8: 微信静音设置通过 WxStorageAdapter 持久化与重启恢复', async () => {
    const wxApi = createMockWxApi();
    const sessionA = new GameSessionController({
      storage: new WxStorageAdapter(wxApi),
      policy: WECHAT_GAME_PLATFORM_POLICY,
    });
    await sessionA.init();
    expect(sessionA.isMuted()).toBe(false);
    sessionA.setMuted(true);
    await sessionA.flushPersist();

    const sessionB = new GameSessionController({
      storage: new WxStorageAdapter(wxApi),
      policy: WECHAT_GAME_PLATFORM_POLICY,
    });
    await sessionB.init();
    expect(sessionB.isMuted()).toBe(true);
  });

  it('回归-1 (P1): 首次 show() 拒绝且重试 load() 或二次 show() 同步抛错时，必须清理监听并释放 adInFlight 锁', async () => {
    const closeListeners = new Set<(res?: { isEnded?: boolean }) => void>();
    const errorListeners = new Set<(err: unknown) => void>();
    let mode: 'sync_load_throw' | 'sync_second_show_throw' | 'ok' = 'sync_load_throw';
    let showAttempt = 0;

    const mockAd: WxRewardedVideoAd = {
      load: () => {
        if (mode === 'sync_load_throw') {
          throw new Error('wx_load_sync_boom');
        }
        return Promise.resolve();
      },
      show: () => {
        showAttempt += 1;
        if (mode === 'sync_load_throw') {
          return Promise.reject(new Error('not_ready'));
        }
        if (mode === 'sync_second_show_throw') {
          if (showAttempt === 1) return Promise.reject(new Error('not_ready'));
          throw new Error('wx_second_show_sync_boom');
        }
        return Promise.resolve();
      },
      onClose: (cb) => {
        closeListeners.add(cb);
      },
      offClose: (cb) => {
        closeListeners.delete(cb);
      },
      onError: (cb) => {
        errorListeners.add(cb);
      },
      offError: (cb) => {
        errorListeners.delete(cb);
      },
    };

    const api = createMockWxApi({ createRewardedVideoAd: () => mockAd });
    const manager = new WxRewardedVideoManager(api);

    // 场景 A: show() 异步拒绝 -> load() 同步抛错
    const resA = await manager.show('adunit-sync-throw');
    expect(resA).toEqual({ ended: false, error: 'ad_load_or_show_failed' });
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);

    // 场景 B: show() 异步拒绝 -> load() 成功 -> 二次 show() 同步抛错
    mode = 'sync_second_show_throw';
    showAttempt = 0;
    const resB = await manager.show('adunit-sync-throw');
    expect(resB).toEqual({ ended: false, error: 'ad_load_or_show_failed' });
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);

    // 场景 C: 后续重试不再返回 busy，且看完视频可正常领奖
    mode = 'ok';
    const retryPromise = manager.show('adunit-sync-throw');
    expect(manager.isInFlight()).toBe(true);
    for (const cb of [...closeListeners]) cb({ isEnded: true });
    expect(await retryPromise).toEqual({ ended: true });
    expect(manager.isInFlight()).toBe(false);
    expect(closeListeners.size).toBe(0);
    expect(errorListeners.size).toBe(0);
  });

  it('回归-2 (P2): 终局弹窗衔接 310ms 末猫飞行与连消封箱收尾动画，且胜利彩带可在弹窗上方继续绘制', () => {
    const ctrl = new TerminalOverlayDelayController();

    // 死局末猫飞行 310ms：260ms 与 310ms 均不应提前盖住，需等 310 + 24 = 334ms
    ctrl.schedule('lost', 10, 1000, 1310);
    expect(ctrl.isOverlayVisible(10, 'lost', 1260)).toBe(false);
    expect(ctrl.isOverlayVisible(10, 'lost', 1310)).toBe(false);
    expect(ctrl.isOverlayVisible(10, 'lost', 1310 + TERMINAL_ANIM_SETTLE_PAD_MS - 1)).toBe(
      false
    );
    expect(ctrl.isOverlayVisible(10, 'lost', 1310 + TERMINAL_ANIM_SETTLE_PAD_MS)).toBe(
      true
    );

    // 多箱连消胜利（例如封箱收尾至 +1420ms）需延后至收尾后并受最大上限保护
    ctrl.schedule('won', 11, 2000, 3420);
    expect(ctrl.isOverlayVisible(11, 'won', 3300)).toBe(false);
    expect(ctrl.isOverlayVisible(11, 'won', 3420 + TERMINAL_ANIM_SETTLE_PAD_MS)).toBe(true);

    ctrl.schedule('won', 12, 3000, 6000);
    expect(ctrl.isOverlayVisible(12, 'won', 3000 + VICTORY_MODAL_MAX_DELAY_MS)).toBe(true);

    // 验证 BoardRenderer.drawConfettiOverlay 在触发胜利彩带后会将彩带绘制到顶层目标画布
    const fillRectCalls: number[] = [];
    const makeStubCtx = (): CanvasRenderingContext2D =>
      ({
        save: () => {},
        restore: () => {},
        setTransform: () => {},
        clearRect: () => {},
        fillRect: (_x: number, _y: number, w: number) => {
          fillRectCalls.push(w);
        },
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        quadraticCurveTo: () => {},
        bezierCurveTo: () => {},
        ellipse: () => {},
        closePath: () => {},
        fill: () => {},
        stroke: () => {},
        clip: () => {},
        rect: () => {},
        translate: () => {},
        rotate: () => {},
        scale: () => {},
        setLineDash: () => {},
        fillText: () => {},
        strokeText: () => {},
        drawImage: () => {},
        measureText: () => ({ width: 40 }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      }) as unknown as CanvasRenderingContext2D;

    let nowMs = 5000;
    const stubCanvas: CanvasLike = {
      width: 0,
      height: 0,
      getContext: () => makeStubCtx(),
    };
    const host: BoardCanvasHost = {
      getLogicalSize: () => ({ width: 375, height: 560 }),
      getDevicePixelRatio: () => 2,
      clientToCanvasLogical: (x, y) => ({ x, y }),
      createOffscreenCanvas: () => null,
      now: () => nowMs,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      isHidden: () => false,
      onVisibilityChange: () => () => {},
    };

    const renderer = new BoardRenderer(stubCanvas, host);
    renderer.triggerVictoryConfetti();
    const beforeOverlayCount = fillRectCalls.length;
    renderer.drawConfettiOverlay(makeStubCtx(), nowMs + 16);
    expect(fillRectCalls.length - beforeOverlayCount).toBeGreaterThanOrEqual(20);
  });

  it('回归-3 (P2): 从微信入口 bootstrapWechatGame 实测切后台 60s 后恢复，棋盘时钟同步重置（粒子首帧按 ~16.7ms 而非 50ms 推进）', async () => {
    let fakeNow = 10000;
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const origRenderFrame = BoardRenderer.prototype.renderFrame;
    let observedPreResumeLastFrameMs: number | null = null;
    const seenRenderDts: number[] = [];
    const renderFrameSpy = vi
      .spyOn(BoardRenderer.prototype, 'renderFrame')
      .mockImplementation(function (this: BoardRenderer, nowMs: number) {
        const internal = this as unknown as { lastFrameTimeMs: number };
        const prevLast = internal.lastFrameTimeMs;
        if (nowMs >= 70000 && observedPreResumeLastFrameMs === null) {
          observedPreResumeLastFrameMs = prevLast;
        }
        const rawDtSec = prevLast > 0 ? (nowMs - prevLast) / 1000 : 1 / 60;
        seenRenderDts.push(Math.min(0.05, Math.max(0, rawDtSec)));
        return origRenderFrame.call(this, nowMs);
      });

    let onHideCb: (() => void) | null = null;
    let onShowCb: (() => void) | null = null;
    let onTouchStartCb:
      | ((e: { touches: Array<{ clientX: number; clientY: number }> }) => void)
      | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 40 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) {
                  return target[prop as keyof typeof target];
                }
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      onHide: (cb) => {
        onHideCb = cb;
      },
      onShow: (cb) => {
        onShowCb = cb;
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
    });

    const flushOneFrame = () => {
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(fakeNow);
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi);

      // 首帧直接绘制无开屏绘本主页，点按居中「开始游戏」主胶囊进入关卡主界面
      fakeNow = 10016;
      expect(flushOneFrame()).toBe(true);
      const homeMetrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(homeMetrics);
      onTouchStartCb!({
        touches: [{ clientX: Math.round(homeMetrics.windowWidth * 0.5), clientY: homeLayout.playY + 26 }],
      });

      // 关卡内正常运行两帧
      fakeNow = 10032;
      expect(flushOneFrame()).toBe(true);
      fakeNow = 10048;
      expect(flushOneFrame()).toBe(true);

      // 切后台：RAF 队列必须立刻清空
      onHideCb!();
      expect(rafQueue.size).toBe(0);

      // 模拟后台停留 60 秒后切回前台
      fakeNow = 70048;
      onShowCb!();
      expect(rafQueue.size).toBe(1);
      seenRenderDts.length = 0;

      expect(flushOneFrame()).toBe(true);
      // 棋盘渲染器的内部时钟必须在恢复首帧前被重置为 0，dtSec 应为 1/60s (~16.67ms) 而非 0.05s (50ms)
      expect(observedPreResumeLastFrameMs).toBe(0);
      expect(seenRenderDts[0]).toBeCloseTo(1 / 60, 4);
      expect(seenRenderDts[0]).toBeLessThan(0.02);

      handle.stop();
      expect(rafQueue.size).toBe(0);
    } finally {
      renderFrameSpy.mockRestore();
      dateNowSpy.mockRestore();
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('拍立得萌猫分享：支持 ?cat= 与太阳码 scene 解析、showShareImageMenu 带 entrancePath 直达及旧基础库回退 previewImage', async () => {
    expect(
      parseWechatInboundQuery({ cat: 'lucky_koi', challenge: 'L12-play' })
    ).toEqual({
      catId: 'lucky_koi',
      challenge: 'L12-play',
    });
    expect(
      parseWechatInboundQuery({ scene: encodeURIComponent('c=snow_oddeye') })
    ).toEqual({
      catId: 'snow_oddeye',
    });

    const catSharePayload = buildWechatSharePayload({
      gameTitle: '猫猫钻纸箱',
      isDaily: false,
      levelNumber: 5,
      completedMainCount: 4,
      previewCatId: 'lucky_koi',
      previewCatName: '招财锦鲤',
    });
    expect(catSharePayload.title).toContain('招财锦鲤');
    expect(catSharePayload.query).toBe('cat=lucky_koi');

    const makeExportableCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 64 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
        toTempFilePath: ({ success }: { success?: (r: { tempFilePath: string }) => void }) => {
          success?.({ tempFilePath: 'wxfile://tmp_polaroid.png' });
        },
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const showShareImageMenuSpy = vi.fn(({ success }) => success?.());
    const modernWx = createMockWxApi({
      createCanvas: makeExportableCanvas,
      showShareImageMenu: showShareImageMenuSpy,
    });
    const okModern = await shareOrSaveWxCatPolaroid(
      modernWx,
      {
        catId: 'lucky_koi',
        stationRankTitle: '打包新手',
        completedMainCount: 2,
        dateText: '2026-11-30',
        platform: 'wechat-game',
      },
      'cat=lucky_koi'
    );
    expect(okModern).toBe('shared');
    expect(showShareImageMenuSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'wxfile://tmp_polaroid.png',
        needShowEntrance: true,
        entrancePath: '?cat=lucky_koi',
      })
    );

    const previewImageSpy = vi.fn();
    const legacyWx = createMockWxApi({
      createCanvas: makeExportableCanvas,
      previewImage: previewImageSpy,
    });
    const okLegacy = await shareOrSaveWxCatPolaroid(legacyWx, {
      catId: 'orange_tabby',
      stationRankTitle: '打包新手',
      completedMainCount: 0,
      dateText: '2026-11-30',
      platform: 'wechat-game',
    });
    expect(okLegacy).toBe('previewed');
    expect(previewImageSpy).toHaveBeenCalledTimes(1);
    expect(previewImageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        urls: ['wxfile://tmp_polaroid.png'],
        current: 'wxfile://tmp_polaroid.png',
      })
    );

    const throwingShareWx = createMockWxApi({
      createCanvas: makeExportableCanvas,
      showShareImageMenu: () => {
        throw new Error('native_bridge_boom');
      },
      previewImage: previewImageSpy,
    });
    const okFallbackAfterThrow = await shareOrSaveWxCatPolaroid(throwingShareWx, {
      catId: 'calico_cat',
      stationRankTitle: '打包新手',
      completedMainCount: 1,
      dateText: '2026-11-30',
      platform: 'wechat-game',
    });
    expect(okFallbackAfterThrow).toBe('previewed');
    expect(previewImageSpy).toHaveBeenCalledTimes(2);
  });

  it('面单晒单与离屏画布复用：shareOrSaveWxReceipt 优先 showShareImageMenu，旧库回退 previewImage，多次分享复用同尺寸离屏画布', async () => {
    const lv1 = MAIN_LEVELS[0]!;
    const receiptInput = {
      level: lv1,
      revivesUsed: 0,
      isDaily: false,
      completedDateText: '2026-12-02',
      containerSkin: 'standard_carton' as const,
      completedMainCount: 1,
      platform: 'wechat-game' as const,
    };

    const makeReceiptCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 60 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
        toTempFilePath: ({ success }: { success?: (r: { tempFilePath: string }) => void }) => {
          success?.({ tempFilePath: 'wxfile://tmp_receipt.png' });
        },
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const createCanvasSpy = vi.fn(makeReceiptCanvas);
    const showShareImageMenuSpy = vi.fn(({ success }) => success?.());
    const modernWx = createMockWxApi({
      createCanvas: createCanvasSpy,
      showShareImageMenu: showShareImageMenuSpy,
    });
    const sharedRes = await shareOrSaveWxReceipt(
      modernWx,
      receiptInput,
      'challenge=cbj_test_token'
    );
    expect(sharedRes).toBe('shared');
    expect(showShareImageMenuSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'wxfile://tmp_receipt.png',
        needShowEntrance: true,
        entrancePath: '?challenge=cbj_test_token',
      })
    );
    await shareOrSaveWxReceipt(modernWx, receiptInput);
    await shareOrSaveWxCatPolaroid(modernWx, {
      catId: 'orange_tabby',
      stationRankTitle: '打包新手',
      completedMainCount: 1,
      dateText: '2026-12-02',
      platform: 'wechat-game',
    });
    expect(createCanvasSpy).toHaveBeenCalledTimes(1);

    const previewImageSpy = vi.fn();
    const cancelWx = createMockWxApi({
      createCanvas: makeReceiptCanvas,
      showShareImageMenu: ({ fail }) => fail?.({ errMsg: 'showShareImageMenu:fail cancel' }),
      previewImage: previewImageSpy,
    });
    const cancelledRes = await shareOrSaveWxReceipt(cancelWx, receiptInput);
    expect(cancelledRes).toBe('cancelled');
    expect(previewImageSpy).not.toHaveBeenCalled();

    const legacyWx = createMockWxApi({
      createCanvas: makeReceiptCanvas,
      previewImage: previewImageSpy,
    });
    const previewedRes = await shareOrSaveWxReceipt(legacyWx, receiptInput);
    expect(previewedRes).toBe('previewed');
    expect(previewImageSpy).toHaveBeenCalledTimes(1);
    expect(previewImageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        urls: ['wxfile://tmp_receipt.png'],
        current: 'wxfile://tmp_receipt.png',
      })
    );
  });

  it('v3.0 微信像素预算：readWxHostMetrics 正确读取 bottomSafePx，320x568 & 375x667 承载 8x9 盘面 + 静默底栏满足格距下限', () => {
    const notchApi = createMockWxApi({
      getWindowInfo: () => ({
        windowWidth: 390,
        windowHeight: 844,
        pixelRatio: 3,
        safeArea: { top: 47, bottom: 810 },
      }),
      getMenuButtonBoundingClientRect: () => ({
        top: 50,
        bottom: 82,
        left: 290,
        right: 377,
        height: 32,
      }),
    });
    const notchMetrics = readWxHostMetrics(notchApi);
    expect(notchMetrics.topSafePx).toBe(90);
    expect(notchMetrics.bottomSafePx).toBe(34);
    expect(notchMetrics.pixelRatio).toBe(2);

    const lv60 = MAIN_LEVELS[MAIN_LEVELS.length - 1]!;
    const checkWxViewport = (
      windowWidth: number,
      windowHeight: number,
      topSafePx: number,
      bottomSafePx: number,
      minCellPx: number
    ) => {
      const dock = computeWechatPropDockLayout(windowWidth, windowHeight, bottomSafePx);
      expect(Object.keys(dock).sort()).toEqual([
        'dockH',
        'dockY',
        'hintBtn',
        'reservedBottomPx',
        'undoBtn',
      ]);
      expect(dock.undoBtn.x).toBeGreaterThanOrEqual(16);
      expect(dock.undoBtn.w).toBe(dock.hintBtn.w);
      expect(dock.undoBtn.x + dock.undoBtn.w).toBeLessThan(dock.hintBtn.x);
      expect(dock.hintBtn.x + dock.hintBtn.w).toBeLessThanOrEqual(windowWidth - 16);
      expect(
        Math.abs(dock.undoBtn.x - (windowWidth - (dock.hintBtn.x + dock.hintBtn.w)))
      ).toBeLessThanOrEqual(1);
      expect(dock.dockY + dock.dockH).toBeLessThanOrEqual(windowHeight - bottomSafePx);

      const boardOffsetY = topSafePx + 44 + 4;
      const host = createWxBoardHost(
        createMockWxApi(),
        { windowWidth, windowHeight, pixelRatio: 2, topSafePx, bottomSafePx },
        boardOffsetY,
        undefined,
        dock.reservedBottomPx
      );
      const stubCanvas: CanvasLike = {
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 40 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      };
      const renderer = new BoardRenderer(stubCanvas, host);
      const state = createGameState(lv60);
      renderer.setState(state);
      const layout = renderer.getLayout()!;
      const boardHeight = host.getLogicalSize().height;
      expect(layout.height).toBe(boardHeight);
      expect(stubCanvas.height).toBe(boardHeight * 2);
      expect(layout.boardRect.y + layout.boardRect.h).toBeLessThanOrEqual(boardHeight);
      expect(layout.cellSize).toBeGreaterThanOrEqual(minCellPx);
      for (const y of [0, state.rows - 1]) {
        for (const x of [0, state.cols - 1]) {
          expect(renderer.hitTestGridCell(
            layout.gridOriginX + (x + 0.5) * layout.cellSize,
            boardOffsetY + layout.gridOriginY + (y + 0.5) * layout.cellSize
          )).toEqual({ x, y });
        }
      }
      renderer.stopLoop();
    };

    checkWxViewport(375, 667, 48, 0, 34);
    checkWxViewport(320, 568, 44, 0, 28);
    checkWxViewport(320, 568, 90, 34, 23);
  });

  it('音频稳定性门禁：快速连点不重复拉起 BGM/呼噜/音效，切后台、弹广告与退出销毁彻底停音且拒播', () => {
    let fakeNow = 20_000;
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    interface MockAudio extends WxInnerAudioContext {
      playCalls: number;
      pauseCalls: number;
      stopCalls: number;
      destroyCalls: number;
    }

    const createdAudios: MockAudio[] = [];
    const interruptionHooks: { begin?: () => void; end?: () => void } = {};

    const webAudioState = {
      suspendCalls: 0,
      closeCalls: 0,
      oscStartCalls: 0,
    };

    const api = createMockWxApi({
      createInnerAudioContext: () => {
        const audio: MockAudio = {
          src: '',
          loop: false,
          volume: 1,
          paused: true,
          playbackRate: 1,
          playCalls: 0,
          pauseCalls: 0,
          stopCalls: 0,
          destroyCalls: 0,
          play() {
            this.playCalls += 1;
            this.paused = false;
          },
          pause() {
            this.pauseCalls += 1;
            this.paused = true;
          },
          stop() {
            this.stopCalls += 1;
            this.paused = true;
          },
          destroy() {
            this.destroyCalls += 1;
            this.paused = true;
          },
        };
        createdAudios.push(audio);
        return audio;
      },
      createWebAudioContext: () =>
        ({
          state: 'running',
          currentTime: 0,
          sampleRate: 44100,
          destination: {},
          resume: async () => {},
          suspend: async () => {
            webAudioState.suspendCalls += 1;
          },
          close: async () => {
            webAudioState.closeCalls += 1;
          },
          createOscillator: () => ({
            type: 'triangle',
            frequency: {
              setValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
            start: () => {
              webAudioState.oscStartCalls += 1;
            },
            stop: () => {},
          }),
          createGain: () => ({
            gain: {
              value: 1,
              setValueAtTime: () => {},
              linearRampToValueAtTime: () => {},
              exponentialRampToValueAtTime: () => {},
            },
            connect: () => {},
          }),
        }) as unknown as WxWebAudioContext,
      onAudioInterruptionBegin: (cb) => {
        interruptionHooks.begin = cb;
      },
      onAudioInterruptionEnd: (cb) => {
        interruptionHooks.end = cb;
      },
    });

    try {
      const media = new WxMediaAudioBridge(api);
      const sound = new WxMinimalSoundBridge(api);

      // 1. 快速连点屏幕 10 次触发 unlock()，BGM 只应启动 1 次
      for (let i = 0; i < 10; i++) {
        media.unlock();
        sound.unlock();
      }
      const bgm = createdAudios.find((a) => a.src.includes('bgm_cat_cafe'))!;
      const purr = createdAudios.find((a) => a.src.includes('sfx_pet_purr_loop'))!;
      expect(bgm.playCalls).toBe(1);

      // 2. 撸猫室 60fps 连续调制呼噜音量，purr.play() 仅调用 1 次；离开撸猫室立刻停呼噜
      media.setPetRoomAmbience(true);
      for (let i = 0; i < 20; i++) {
        media.setPetPurrIntensity(0.75);
      }
      expect(purr.playCalls).toBe(1);
      media.setPetRoomAmbience(false);
      expect(purr.pauseCalls).toBe(1);

      // 3. 50ms 内连点封箱音效与合成提示音 5 次，受冷却节流均只播放 1 次
      for (let i = 0; i < 5; i++) {
        fakeNow += 10;
        expect(media.playBoxSeal('standard_carton')).toBe(true);
        sound.playTone(540, 620, 0.06, 0.09);
      }
      const sealAudio = createdAudios.find((a) => a.src.includes('sfx_seal_tape'))!;
      expect(sealAudio.playCalls).toBe(1);
      expect(webAudioState.oscStartCalls).toBe(1);

      // 4. 切后台 setHidden(true) 立刻暂停 BGM、停掉在播 SFX 并挂起 WebAudio，后台新播全部拦截
      media.setHidden(true);
      sound.setHidden(true);
      expect(bgm.pauseCalls).toBe(1);
      expect(sealAudio.stopCalls).toBe(1);
      expect(webAudioState.suspendCalls).toBe(1);

      fakeNow += 1000;
      expect(media.playBoxSeal('standard_carton')).toBe(false);
      expect(sealAudio.playCalls).toBe(1);
      sound.playTone(540, 620, 0.06, 0.09);
      expect(webAudioState.oscStartCalls).toBe(1);

      // 5. 回到前台恢复 BGM；弹激励视频与系统音频中断同样全停并阻断播放
      media.setHidden(false);
      sound.setHidden(false);
      expect(bgm.playCalls).toBe(2);

      media.setAdSuspended(true);
      expect(bgm.pauseCalls).toBe(2);
      expect(media.playVictoryChime()).toBe(false);
      media.setAdSuspended(false);
      expect(bgm.playCalls).toBe(3);

      interruptionHooks.begin?.();
      expect(bgm.pauseCalls).toBe(3);
      expect(media.playReceiptPrint()).toBe(false);
      interruptionHooks.end?.();
      expect(bgm.playCalls).toBe(4);

      // 6. 退出销毁：全部 InnerAudioContext 均被 stop + destroy，WebAudio 关闭，后续调用不再发声
      media.destroy();
      sound.destroy();
      expect(webAudioState.closeCalls).toBe(1);
      for (const a of createdAudios) {
        expect(a.destroyCalls).toBe(1);
      }
      fakeNow += 1000;
      media.unlock();
      expect(media.playBoxSeal('standard_carton')).toBe(false);
      expect(bgm.playCalls).toBe(4);
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('onShow 入站参数幂等防重放：冷启动 ?challenge= 切往残局后回前台不重置，仅新卡片触发切关', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    let onShowCb: ((res?: { query?: Record<string, string> }) => void) | null = null;
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;
    let shareCb: (() => WxShareAppMessagePayload) | null = null;
    const toasts: string[] = [];

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 40 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const unlockedDailyStore = new Map<string, string>([
      [
        'cat-box-jam-v5',
        JSON.stringify({
          completedLevelIds: ['lv-01', 'lv-02', 'lv-03', 'lv-04', 'lv-05'],
          currentLevelNumber: 6,
          tutorialCompleted: true,
        }),
      ],
    ]);
    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getStorage: ({ key, success, fail }) => {
        if (unlockedDailyStore.has(key)) {
          success?.({ data: unlockedDailyStore.get(key) });
        } else {
          fail?.({ errMsg: 'getStorage:fail data not found' });
        }
      },
      setStorage: ({ key, data, success }) => {
        unlockedDailyStore.set(key, data);
        success?.();
      },
      getLaunchOptionsSync: () => ({ query: { challenge: 'L3-play' } }),
      onShow: (cb) => {
        onShowCb = cb;
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
      onShareAppMessage: (cb) => {
        shareCb = cb;
      },
      showToast: ({ title }) => {
        toasts.push(title);
      },
    });

    const flushFrame = (now = 1000) => {
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(now);
      return true;
    };

    try {
      const tracker = new InboundQueryTracker();
      expect(tracker.consume({ challenge: 'L3-play' })).toEqual({ challenge: 'L3-play' });
      expect(tracker.consume({ challenge: 'l3-PLAY' })).toBeNull();
      expect(tracker.consume({})).toBeNull();
      expect(tracker.consume({ challenge: 'L4-play' })).toEqual({ challenge: 'L4-play' });

      const handle = await bootstrapWechatGame(wxApi);
      expect(toasts).toEqual(['收到好友同关挑战 · 试试几步通关']);
      expect(toasts[0]).not.toContain('送小鱼干');

      flushFrame(1016);
      onTouchStartCb!({ touches: [{ clientX: 33, clientY: 42 }] });
      flushFrame(1032);

      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      onTouchStartCb!({
        touches: [{ clientX: 148, clientY: homeLayout.navY + 24 }],
      });
      flushFrame(1048);
      expect(shareCb!().title).toContain('今日残局');

      onShowCb!({ query: { challenge: 'L3-play' } });
      onShowCb!({ query: { challenge: 'l3-play' } });
      flushFrame(1064);
      expect(shareCb!().title).toContain('今日残局');
      expect(toasts).toHaveLength(1);

      onShowCb!({ query: { challenge: 'L5-play' } });
      flushFrame(1080);
      expect(toasts).toHaveLength(2);
      expect(shareCb!().title).not.toContain('今日残局');

      handle.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('onShow 入站参数幂等防重放：冷启动 ?cat= 退出撸猫房后回前台保持关闭，点新猫卡片才切换', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    let onShowCb: ((res?: { query?: Record<string, string> }) => void) | null = null;
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;
    let shareCb: (() => WxShareAppMessagePayload) | null = null;
    const toasts: string[] = [];

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 40 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getLaunchOptionsSync: () => ({ query: { cat: 'orange_tabby' } }),
      onShow: (cb) => {
        onShowCb = cb;
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
      onShareAppMessage: (cb) => {
        shareCb = cb;
      },
      showToast: ({ title }) => {
        toasts.push(title);
      },
    });

    const flushFrame = (now = 2000) => {
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(now);
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi);
      expect(shareCb!().query).toBe('cat=orange_tabby');
      expect(toasts).toEqual(['已切换至「大橘」']);

      flushFrame(2016);
      onTouchStartCb!({ touches: [{ clientX: 33, clientY: 47 }] });
      flushFrame(2032);
      expect(shareCb!().query).toBeUndefined();

      onShowCb!({ query: { cat: 'orange_tabby' } });
      onShowCb!({ query: { scene: encodeURIComponent('c=orange_tabby') } });
      flushFrame(2048);
      expect(shareCb!().query).toBeUndefined();
      expect(toasts).toHaveLength(1);

      onShowCb!({ query: { cat: 'siamese_cat' } });
      flushFrame(2064);
      expect(shareCb!().query).toBe('cat=siamese_cat');
      expect(toasts[toasts.length - 1]).toContain('暹罗');

      handle.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('多指触控、首页只读保护警示与 8+ 适龄弹窗、激励视频换局提示及运行时守护完整闭环', async () => {
    let busy = true;
    let updateReadyCb: (() => void) | null = null;
    let errorCb: ((err: string | { message?: string; stack?: string }) => void) | null = null;
    let rejectionCb: ((res: { reason: unknown }) => void) | null = null;
    let memCb: (() => void) | null = null;
    const applyUpdateSpy = vi.fn();
    const logErrorSpy = vi.fn();
    const gcSpy = vi.fn();
    const modalSpy = vi.fn(({ success }) => success?.({ confirm: true }));

    const guardWx = createMockWxApi({
      getUpdateManager: () => ({
        onUpdateReady: (cb) => {
          updateReadyCb = cb;
        },
        applyUpdate: applyUpdateSpy,
      }),
      getRealtimeLogManager: () => ({
        error: logErrorSpy,
      }),
      onError: (cb) => {
        errorCb = cb;
      },
      onUnhandledRejection: (cb) => {
        rejectionCb = cb;
      },
      onMemoryWarning: (cb) => {
        memCb = cb;
      },
      triggerGC: gcSpy,
      showModal: modalSpy,
    });

    const guards = setupWxRuntimeGuards(guardWx, () => busy);
    updateReadyCb!();
    expect(modalSpy).not.toHaveBeenCalled();
    busy = false;
    guards.notifyIdle();
    expect(modalSpy).toHaveBeenCalledTimes(1);
    expect(applyUpdateSpy).toHaveBeenCalledTimes(1);

    errorCb!({ message: 'render_err', stack: 'at tick' });
    rejectionCb!({ reason: new Error('async_boom') });
    expect(logErrorSpy).toHaveBeenCalledTimes(2);
    memCb!();
    expect(gcSpy).toHaveBeenCalledTimes(1);
    guards.dispose();

    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const drawnTexts: string[] = [];
    const toasts: string[] = [];
    const modals: Array<{ title?: string; content: string }> = [];
    const closeListeners = new Set<(res?: { isEnded?: boolean }) => void>();
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;
    let onShowCb: ((res?: { query?: Record<string, string> }) => void) | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              fillText: (text: string) => {
                drawnTexts.push(text);
              },
              measureText: () => ({ width: 80 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getStorage: ({ fail }) => {
        fail?.({ errMsg: 'getStorage:fail i/o broken' });
      },
      createRewardedVideoAd: () => ({
        load: () => Promise.resolve(),
        show: () => Promise.resolve(),
        onClose: (cb) => {
          closeListeners.add(cb);
        },
        offClose: (cb) => {
          closeListeners.delete(cb);
        },
        onError: () => {},
        offError: () => {},
      }),
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
      onShow: (cb) => {
        onShowCb = cb;
      },
      showToast: ({ title }) => {
        toasts.push(title);
      },
      showModal: ({ title, content }) => {
        modals.push({ title, content });
      },
    });

    const flushFrame = (now = 3000) => {
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(now);
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi, { rewardedAdUnitId: 'adunit-test' });
      flushFrame(3016);
      expect(drawnTexts).toContain(WX_WRITE_LOCK_BADGE_TEXT);

      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      onTouchStartCb!({
        touches: [{ clientX: Math.round(metrics.windowWidth * 0.5), clientY: homeLayout.headerY + 62 }],
      });
      expect(toasts.some((t) => t.includes('只读保护'))).toBe(true);

      const ageBadgeX = Math.max(10, metrics.windowWidth * 0.5 - 154) + 10;
      onTouchStartCb!({
        touches: [{ clientX: ageBadgeX, clientY: homeLayout.footerY }],
      });
      expect(modals).toHaveLength(1);
      expect(modals[0]!.title).toBe(WX_AGE_NOTICE_TITLE);
      expect(modals[0]!.content).toContain('8 周岁');

      onTouchStartCb!({
        touches: [
          { clientX: 4, clientY: 4 },
          { clientX: Math.round(metrics.windowWidth * 0.5), clientY: homeLayout.playY + 26 },
        ],
        changedTouches: [
          { clientX: Math.round(metrics.windowWidth * 0.5), clientY: homeLayout.playY + 26 },
        ],
      });
      flushFrame(3032);

      const propDock = computeWechatPropDockLayout(
        metrics.windowWidth,
        metrics.windowHeight,
        metrics.bottomSafePx
      );
      const boardOffsetY = metrics.topSafePx + 44 + 4;
      const probeRenderer = new BoardRenderer(
        makeStubCanvas(),
        createWxBoardHost(
          createMockWxApi(),
          metrics,
          boardOffsetY,
          undefined,
          propDock.reservedBottomPx
        )
      );
      probeRenderer.setState(createGameState(MAIN_LEVELS[0]!));
      const candRect = probeRenderer.getCandidateSlotRect(0)!;
      probeRenderer.stopLoop();

      const hintX = propDock.hintBtn.x + propDock.hintBtn.w * 0.5;
      const hintY = propDock.hintBtn.y + propDock.hintBtn.h * 0.5;
      onTouchStartCb!({ touches: [{ clientX: hintX, clientY: hintY }] });
      onTouchStartCb!({
        touches: [
          {
            clientX: candRect.x + candRect.w * 0.5,
            clientY: boardOffsetY + candRect.y + candRect.h * 0.5,
          },
        ],
      });
      flushFrame(3048);
      onTouchStartCb!({ touches: [{ clientX: hintX, clientY: hintY }] });
      expect(closeListeners.size).toBe(1);

      onShowCb!({ query: { challenge: 'L2-play' } });
      for (const cb of [...closeListeners]) {
        cb({ isEnded: true });
      }
      await Promise.resolve();
      await Promise.resolve();
      expect(toasts).toContain('局面已变化，本次奖励未发放');

      handle.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('冷启动按需懒加载撸猫位图：启动仅预载太阳码，进入撸猫房时才解码 9 张撸猫图层', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const loadedSrcs: string[] = [];
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              measureText: () => ({ width: 40 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      createImage: () => {
        let currentSrc = '';
        return {
          width: 480,
          height: 480,
          get src() {
            return currentSrc;
          },
          set src(val: string) {
            currentSrc = val;
            loadedSrcs.push(val);
          },
        };
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
    });

    const flushFrame = (now = 4000) => {
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(now);
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi);
      flushFrame(4016);
      expect(loadedSrcs).toEqual(['media/wx_miniprogram_code.jpg']);

      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      const navSpan = Math.min(316, metrics.windowWidth - 28);
      const slotW = navSpan / 4;
      const navLeft = (metrics.windowWidth - navSpan) * 0.5;
      const petRoomCx = navLeft + slotW * 3.5;

      onTouchStartCb!({
        touches: [{ clientX: petRoomCx, clientY: homeLayout.navY + 24 }],
      });
      flushFrame(4032);
      expect(loadedSrcs.filter((s) => s.startsWith('media/pet_'))).toHaveLength(9);

      handle.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('主页主 CTA 防劫持与今日残局 Lv.5 门禁：未满 5 关拦截提示，满 5 关跨残局保留主线按钮与章节焦点', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const drawnTexts: string[] = [];
    const toasts: string[] = [];
    const store = new Map<string, string>();
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;
    let shareCb: (() => WxShareAppMessagePayload) | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              fillText: (text: string) => {
                drawnTexts.push(String(text));
              },
              measureText: (text: string) => ({ width: String(text).length * 10 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getStorage: ({ key, success, fail }) => {
        if (store.has(key)) success?.({ data: store.get(key) });
        else fail?.({ errMsg: 'getStorage:fail data not found' });
      },
      setStorage: ({ key, data, success }) => {
        store.set(key, data);
        success?.();
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
      onShareAppMessage: (cb) => {
        shareCb = cb;
      },
      showToast: ({ title }) => {
        toasts.push(title);
      },
    });

    const flushFrame = (now = 5000) => {
      drawnTexts.length = 0;
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(now);
      return true;
    };

    try {
      const handleA = await bootstrapWechatGame(wxApi);
      flushFrame(5016);
      expect(drawnTexts).toContain('开始游戏 Lv.1');
      expect(drawnTexts).toContain('Lv.5');

      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      const navSpan = Math.min(316, metrics.windowWidth - 28);
      const slotW = navSpan / 4;
      const navLeft = (metrics.windowWidth - navSpan) * 0.5;
      const levelsCx = navLeft + slotW * 0.5;
      const dailyCx = navLeft + slotW * 1.5;

      onTouchStartCb!({ touches: [{ clientX: dailyCx, clientY: homeLayout.navY + 24 }] });
      expect(toasts).toContain(GAME_COPY.toastDailyLocked);

      onTouchStartCb!({ touches: [{ clientX: levelsCx, clientY: homeLayout.navY + 24 }] });
      flushFrame(5032);
      expect(drawnTexts).toContain(`${GAME_COPY.dailyModeName} · 通第 5 关解锁`);
      expect(drawnTexts).toContain('Lv.5 解锁');
      handleA.stop();

      const cleared11Ids = Array.from({ length: 11 }, (_, i) =>
        `lv-${String(i + 1).padStart(2, '0')}`
      );
      const storeB = new Map<string, string>([
        [
          'cat-box-jam-v5',
          JSON.stringify({
            completedLevelIds: cleared11Ids,
            currentLevelNumber: 12,
            tutorialCompleted: true,
          }),
        ],
      ]);
      const wxApiB = createMockWxApi({
        createCanvas: makeStubCanvas,
        getStorage: ({ key, success, fail }) => {
          if (storeB.has(key)) success?.({ data: storeB.get(key) });
          else fail?.({ errMsg: 'getStorage:fail data not found' });
        },
        setStorage: ({ key, data, success }) => {
          storeB.set(key, data);
          success?.();
        },
        onTouchStart: (cb) => {
          onTouchStartCb = cb;
        },
        onShareAppMessage: (cb) => {
          shareCb = cb;
        },
        showToast: ({ title }) => {
          toasts.push(title);
        },
      });
      toasts.length = 0;

      const handleB = await bootstrapWechatGame(wxApiB);
      flushFrame(6016);
      expect(drawnTexts).toContain('开始游戏 Lv.12');
      expect(drawnTexts).not.toContain('Lv.5');

      onTouchStartCb!({ touches: [{ clientX: dailyCx, clientY: homeLayout.navY + 24 }] });
      flushFrame(6032);
      expect(shareCb!().title).toContain('今日残局');
      await new Promise((r) => setTimeout(r, 0));

      const boardOffsetY = metrics.topSafePx + 44 + 4;
      const propDock = computeWechatPropDockLayout(
        metrics.windowWidth,
        metrics.windowHeight,
        metrics.bottomSafePx
      );
      const probe = new BoardRenderer(
        makeStubCanvas(),
        createWxBoardHost(
          createMockWxApi(),
          metrics,
          boardOffsetY,
          undefined,
          propDock.reservedBottomPx
        )
      );
      const seedSession = new GameSessionController({
        storage: new WxStorageAdapter(wxApiB),
        policy: WECHAT_GAME_PLATFORM_POLICY,
      });
      await seedSession.init();
      probe.setState(seedSession.getState());
      const slot0 = probe.getCandidateSlotRect(0)!;
      probe.stopLoop();

      onTouchStartCb!({
        touches: [
          {
            clientX: slot0.x + slot0.w * 0.5,
            clientY: boardOffsetY + slot0.y + slot0.h * 0.5,
          },
        ],
      });
      await new Promise((r) => setTimeout(r, 0));

      onTouchStartCb!({ touches: [{ clientX: 33, clientY: metrics.topSafePx + 22 }] });
      flushFrame(6048);
      expect(drawnTexts).toContain('开始游戏 Lv.12');
      expect(drawnTexts).not.toContain('继续残局');
      expect(drawnTexts).toContain('残局·续');

      onTouchStartCb!({ touches: [{ clientX: levelsCx, clientY: homeLayout.navY + 24 }] });
      flushFrame(6064);
      expect(drawnTexts).toContain('12');

      const closeCardW = Math.min(346, metrics.windowWidth - 20);
      const closeCardH = Math.min(
        356,
        metrics.windowHeight - metrics.topSafePx - Math.max(16, metrics.bottomSafePx + 8) - 24
      );
      const closeCardX = Math.round((metrics.windowWidth - closeCardW) * 0.5);
      const closeCardY = Math.max(
        metrics.topSafePx + 22,
        Math.round((metrics.windowHeight - closeCardH) * 0.5)
      );
      onTouchStartCb!({
        touches: [{ clientX: closeCardX + closeCardW - 8, clientY: closeCardY + 2 }],
      });
      flushFrame(6080);

      onTouchStartCb!({
        touches: [
          { clientX: Math.round(metrics.windowWidth * 0.5), clientY: homeLayout.playY + 26 },
        ],
      });
      flushFrame(6096);
      expect(drawnTexts).toContain('Lv.12');
      expect(shareCb!().title).not.toContain('今日残局');

      handleB.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('无广告单机双键道具栏与鱼干抵扣：撤回/提示按 1 次免费、1 小鱼干与鱼干不足递进，死局弹窗保留退回选箱前与鱼干扩台', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const drawnTexts: string[] = [];
    const store = new Map<string, string>();
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              fillText: (text: string) => {
                drawnTexts.push(String(text));
              },
              measureText: (text: string) => ({ width: String(text).length * 10 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const prepSession = new GameSessionController({
      storage: {
        getItem: async (k) => store.get(k) ?? null,
        setItem: async (k, v) => {
          store.set(k, v);
        },
      },
      policy: {
        ...WECHAT_GAME_PLATFORM_POLICY,
        reviveGateMode: 'fish_only',
      },
    });
    await prepSession.init();
    for (const move of prepSession.getWinningMoves()) {
      if (move.type === 'box') prepSession.openCandidateBox(move.candidateIndex, 100);
      else prepSession.tapCatDirect(move.catId, 100);
    }
    await prepSession.feedCatWithFishTreat('orange_tabby');
    prepSession.advanceAfterVictory();
    await prepSession.flushPersist();

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getStorage: ({ key, success, fail }) => {
        if (store.has(key)) success?.({ data: store.get(key) });
        else fail?.({ errMsg: 'getStorage:fail data not found' });
      },
      setStorage: ({ key, data, success }) => {
        store.set(key, data);
        success?.();
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
    });

    const flushFrame = (now = 7000) => {
      drawnTexts.length = 0;
      const batch = [...rafQueue.entries()];
      if (batch.length === 0) return false;
      for (const [id, cb] of batch) {
        rafQueue.delete(id);
        cb(now);
      }
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi);
      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      flushFrame(7016);

      onTouchStartCb!({
        touches: [
          { clientX: Math.round(metrics.windowWidth * 0.5), clientY: homeLayout.playY + 26 },
        ],
      });
      flushFrame(7032);
      expect(drawnTexts).toContain(GAME_COPY.propUndo);
      expect(drawnTexts).toContain(GAME_COPY.propHint);
      expect(drawnTexts).not.toContain('退回换箱');
      expect(drawnTexts).not.toContain('换箱');
      expect(drawnTexts).toContain('免1');
      expect(drawnTexts).toContain('×1');

      const dock = computeWechatPropDockLayout(
        metrics.windowWidth,
        metrics.windowHeight,
        metrics.bottomSafePx
      );
      const boardOffsetY = metrics.topSafePx + 44 + 4;
      const probe = new BoardRenderer(
        makeStubCanvas(),
        createWxBoardHost(
          createMockWxApi(),
          metrics,
          boardOffsetY,
          undefined,
          dock.reservedBottomPx
        )
      );
      probe.setState(createGameState(MAIN_LEVELS[1]!));
      const candRect = probe.getCandidateSlotRect(0)!;
      probe.stopLoop();

      const tapCand = () => {
        onTouchStartCb!({
          touches: [
            {
              clientX: candRect.x + candRect.w * 0.5,
              clientY: boardOffsetY + candRect.y + candRect.h * 0.5,
            },
          ],
        });
      };
      const tapUndo = () => {
        onTouchStartCb!({
          touches: [
            {
              clientX: dock.undoBtn.x + dock.undoBtn.w * 0.5,
              clientY: dock.undoBtn.y + dock.undoBtn.h * 0.5,
            },
          ],
        });
      };
      const tapHint = () => {
        onTouchStartCb!({
          touches: [
            {
              clientX: dock.hintBtn.x + dock.hintBtn.w * 0.5,
              clientY: dock.hintBtn.y + dock.hintBtn.h * 0.5,
            },
          ],
        });
      };

      tapHint();
      await new Promise((r) => setTimeout(r, 0));
      tapCand();
      tapUndo();
      await new Promise((r) => setTimeout(r, 0));
      flushFrame(7080);
      expect(drawnTexts.filter((t) => t === '1鱼干').length).toBe(2);

      tapHint();
      await new Promise((r) => setTimeout(r, 0));
      tapCand();
      flushFrame(7096);
      expect(drawnTexts).toContain('×0');
      expect(drawnTexts).toContain('鱼干不足');
      expect(drawnTexts).not.toContain('已满');

      const paidChoices = [makeChoice(false)];
      expect(filterWechatReviveChoices(paidChoices, false, 2)).toHaveLength(1);
      const fishVm = formatWechatReviveChoice(paidChoices[0]!, false, 2);
      expect(fishVm.badgeText).toBe('1鱼干');
      expect(fishVm.usesFish).toBe(true);
      expect(fishVm.isFree).toBe(false);

      const lostSession = new GameSessionController({
        storage: new MemoryStorageAdapter(),
        policy: {
          ...WECHAT_GAME_PLATFORM_POLICY,
          reviveGateMode: 'fish_only',
        },
      });
      await lostSession.init();
      expect(lostSession.getFishTreats()).toBe(1);
      lostSession.loadMainLevel(5);
      for (let step = 0; step < 30 && lostSession.getState().status === 'playing'; step++) {
        const st = lostSession.getState();
        if (st.docks.length < st.maxDocks && st.candidates.length > 0) {
          lostSession.openCandidateBox(st.candidates.length - 1, 20 + step);
          continue;
        }
        const enterable = st.cats.find((c) => {
          const r = lostSession.tapCatDirect(c.id, 20 + step);
          return !r.ignored && r.events.some((e) => e.type === 'cat_entered_box');
        });
        if (!enterable) break;
      }
      expect(lostSession.getState().status).toBe('lost');
      const resolved = lostSession.getExecutableReviveOptions();
      expect(resolved).toHaveLength(1);
      expect(resolved[0]!.usesFish).toBe(true);
      expect(resolved[0]!.directBadgeText).toBe('1鱼干');

      drawnTexts.length = 0;
      renderWxDeadEndModal(
        {
          ctx: makeStubCanvas().getContext('2d')!,
          metrics,
          session: lostSession,
          allChoices: resolved,
          hasRewardedAdUnit: false,
          adBusy: false,
          retryArmed: false,
          onRewindBox: () => {},
          onSelectRevive: () => {},
          onShareHelp: () => {},
          onRetryTap: () => {},
        },
        []
      );
      expect(drawnTexts).toContain(GAME_COPY.deadEndRewindBox);
      expect(drawnTexts).toContain('免费');
      expect(drawnTexts).toContain('加开第 3 打包台');
      expect(drawnTexts).toContain('1鱼干');

      const revOut = await lostSession.usePropWithAllowanceOrCost('revive', 500);
      expect(revOut.applied).toBe(true);
      expect(revOut.costKind).toBe('fish');
      expect(lostSession.getFishTreats()).toBe(0);

      handle.stop();
    } finally {
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('加急关 +1鱼干 顶栏徽章、结算评价（一气呵成/稳扎稳打/顺利封箱）、Lv.5 礼盒 +3鱼干+1提示 与加急赏金完整对齐', async () => {
    const drawnTexts: string[] = [];
    const stubCtx = new Proxy(
      {
        fillText: (text: string) => {
          drawnTexts.push(String(text));
        },
        measureText: (text: string) => ({ width: String(text).length * 10 }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      },
      {
        get(target, prop) {
          if (prop in target) return target[prop as keyof typeof target];
          return () => {};
        },
      }
    ) as unknown as CanvasRenderingContext2D;

    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: {
        ...WECHAT_GAME_PLATFORM_POLICY,
        reviveGateMode: 'fish_only',
      },
    });
    await session.init();

    for (const move of session.getWinningMoves()) {
      if (move.type === 'box') session.openCandidateBox(move.candidateIndex, 800);
      else session.tapCatDirect(move.catId, 800);
    }

    const cruxLevel = MAIN_LEVELS.find((lv) => lv.tier === 'crux')!;
    session.loadMainLevel(cruxLevel.levelNumber, { preserveStreak: true });
    const metrics = {
      windowWidth: 375,
      windowHeight: 667,
      pixelRatio: 2,
      topSafePx: 48,
      bottomSafePx: 0,
    };

    drawnTexts.length = 0;
    renderWxTopHud(
      {
        ctx: stubCtx,
        metrics,
        hudBarH: 44,
        session,
        loungeOpen: false,
        restartArmed: false,
        restartWarnStreak: false,
        hasRewardedAdUnit: false,
        nowMs: 1000,
        onToggleMute: () => {},
        onOpenHome: () => {},
        onRestartTap: () => {},
        onUndoTap: () => {},
        onHintTap: () => {},
      },
      []
    );
    expect(drawnTexts).toContain('+1鱼干');
    expect(drawnTexts).toContain(GAME_COPY.levelCruxBadge);

    let cruxOut = null;
    for (const move of session.getWinningMoves()) {
      cruxOut =
        move.type === 'box'
          ? session.openCandidateBox(move.candidateIndex, 1200)
          : session.tapCatDirect(move.catId, 1200);
    }
    const cruxSnap = cruxOut!.victorySnapshot!;
    expect(cruxSnap.cruxBonusEarned).toBe(1);
    expect(cruxSnap.ratingTitle).toBe('一气呵成');

    drawnTexts.length = 0;
    renderWxVictoryModal(
      {
        ctx: stubCtx,
        metrics,
        snapshot: cruxSnap,
        activeStampCatId: 'orange_tabby',
        onEquipSkin: () => {},
        onEquipStampCat: () => {},
        onShareReceipt: () => {},
        onNextLevel: () => {},
      },
      []
    );
    expect(drawnTexts).toContain('一气呵成');
    expect(drawnTexts.some((t) => t.includes('加急赏金 +1'))).toBe(true);
    expect(drawnTexts).toContain('加急零救场赏金：小鱼干 +1');

    session.loadMainLevel(cruxLevel.levelNumber);
    drawnTexts.length = 0;
    renderWxTopHud(
      {
        ctx: stubCtx,
        metrics,
        hudBarH: 44,
        session,
        loungeOpen: false,
        restartArmed: false,
        restartWarnStreak: false,
        hasRewardedAdUnit: false,
        nowMs: 2000,
        onToggleMute: () => {},
        onOpenHome: () => {},
        onRestartTap: () => {},
        onUndoTap: () => {},
        onHintTap: () => {},
      },
      []
    );
    expect(drawnTexts).not.toContain('+1鱼干');

    const chestSession = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: WECHAT_GAME_PLATFORM_POLICY,
    });
    await chestSession.init();
    let lv5Snap = null;
    for (let lv = 1; lv <= 5; lv++) {
      chestSession.loadMainLevel(lv, { preserveStreak: true });
      if (lv === 2) {
        chestSession.requestFreeManualGuide();
      }
      let out = null;
      for (const move of chestSession.getWinningMoves()) {
        out =
          move.type === 'box'
            ? chestSession.openCandidateBox(move.candidateIndex, lv * 500)
            : chestSession.tapCatDirect(move.catId, lv * 500);
      }
      if (lv === 2) {
        drawnTexts.length = 0;
        renderWxVictoryModal(
          {
            ctx: stubCtx,
            metrics,
            snapshot: out!.victorySnapshot!,
            activeStampCatId: 'orange_tabby',
            onEquipSkin: () => {},
            onEquipStampCat: () => {},
            onShareReceipt: () => {},
            onNextLevel: () => {},
          },
          []
        );
        expect(drawnTexts).toContain('稳扎稳打');
        expect(drawnTexts.some((t) => t.includes('鱼干 ×3 · 提示 +1'))).toBe(true);
      }
      if (lv === 5) {
        lv5Snap = out!.victorySnapshot!;
      }
    }
    expect(lv5Snap?.claimedMilestoneChest?.fishTreats).toBe(3);
    expect(lv5Snap?.claimedMilestoneChest?.bonusHints).toBe(1);
    expect(chestSession.getOwnedHintCount()).toBe(1);

    drawnTexts.length = 0;
    renderWxVictoryModal(
      {
        ctx: stubCtx,
        metrics,
        snapshot: lv5Snap,
        activeStampCatId: 'orange_tabby',
        onEquipSkin: () => {},
        onEquipStampCat: () => {},
        onShareReceipt: () => {},
        onNextLevel: () => {},
      },
      []
    );
    expect(drawnTexts).toContain('Lv.5 礼盒已拆开');
    expect(drawnTexts).toContain('鱼干 +3 · 提示 +1');

    drawnTexts.length = 0;
    renderWxVictoryModal(
      {
        ctx: stubCtx,
        metrics,
        snapshot: { ...lv5Snap!, newlyUnlockedSkin: null, newlyUnlockedCat: null },
        activeStampCatId: 'orange_tabby',
        onEquipSkin: () => {},
        onEquipStampCat: () => {},
        onShareReceipt: () => {},
        onNextLevel: () => {},
      },
      []
    );
    expect(drawnTexts).toContain('开 Lv.5 礼盒：鱼干 +3 · 提示 +1');
  });

  it('撸猫房 3 次顺毛高潮攒心与好感提示：实测触控顺毛满 3 次升 1 颗心并落盘，访客试撸不记好感', async () => {
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancelRaf = globalThis.cancelAnimationFrame;
    let rafSeq = 1;
    const rafQueue = new Map<number, (time: number) => void>();
    globalThis.requestAnimationFrame = ((cb: (time: number) => void) => {
      const id = rafSeq++;
      rafQueue.set(id, cb);
      return id;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      rafQueue.delete(id);
    }) as typeof globalThis.cancelAnimationFrame;

    const drawnTexts: string[] = [];
    const toasts: string[] = [];
    const store = new Map<string, string>();
    let onTouchStartCb: ((e: WxTouchEvent) => void) | null = null;
    let onTouchMoveCb: ((e: WxTouchEvent) => void) | null = null;
    let onTouchEndCb: ((e: WxTouchEvent) => void) | null = null;

    const makeStubCanvas = () =>
      ({
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              fillText: (text: string) => {
                drawnTexts.push(String(text));
              },
              measureText: (text: string) => ({ width: String(text).length * 10 }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop as keyof typeof target];
                return () => {};
              },
            }
          ) as unknown as CanvasRenderingContext2D,
      }) as unknown as ReturnType<WxGameGlobal['createCanvas']>;

    const wxApi = createMockWxApi({
      createCanvas: makeStubCanvas,
      getStorage: ({ key, success, fail }) => {
        if (store.has(key)) success?.({ data: store.get(key) });
        else fail?.({ errMsg: 'getStorage:fail data not found' });
      },
      setStorage: ({ key, data, success }) => {
        store.set(key, data);
        success?.();
      },
      onTouchStart: (cb) => {
        onTouchStartCb = cb;
      },
      onTouchMove: (cb) => {
        onTouchMoveCb = cb;
      },
      onTouchEnd: (cb) => {
        onTouchEndCb = cb;
      },
      showToast: ({ title }) => {
        toasts.push(title);
      },
    });

    let nowClock = 9000;
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowClock);

    const flushFrame = (dtMs = 32) => {
      nowClock += dtMs;
      drawnTexts.length = 0;
      const first = rafQueue.entries().next().value;
      if (!first) return false;
      const [id, cb] = first;
      rafQueue.delete(id);
      cb(nowClock);
      return true;
    };

    try {
      const handle = await bootstrapWechatGame(wxApi);
      flushFrame(16);

      const metrics = readWxHostMetrics(wxApi);
      const homeLayout = computeWxHomeHubLayout(metrics);
      const navSpan = Math.min(316, metrics.windowWidth - 28);
      const slotW = navSpan / 4;
      const navLeft = (metrics.windowWidth - navSpan) * 0.5;
      const petRoomCx = navLeft + slotW * 3.5;

      onTouchStartCb!({ touches: [{ clientX: petRoomCx, clientY: homeLayout.navY + 24 }] });
      flushFrame(16);
      expect(drawnTexts).toContain('顺毛攒心 0/3 · 喂小鱼干升满心解锁印章');

      const probePet = new PetCatRenderer(makeStubCanvas(), {
        getLogicalSize: () => ({ width: metrics.windowWidth, height: metrics.windowHeight }),
        getDevicePixelRatio: () => metrics.pixelRatio,
        clientToCanvasLogical: (x, y) => ({ x, y }),
        createOffscreenCanvas: () => null,
        now: () => nowClock,
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        isHidden: () => false,
        onVisibilityChange: () => () => {},
      });
      const zone = probePet.getStrokeZoneLogical();

      const performClimaxStroke = () => {
        onTouchStartCb!({ touches: [{ clientX: zone.headX, clientY: zone.spineY }] });
        for (let pass = 0; pass < 6; pass++) {
          const reverse = pass % 2 === 1;
          for (let step = 0; step <= 18; step++) {
            const t = reverse ? 1 - step / 18 : step / 18;
            const x = zone.headX + (zone.rumpX - zone.headX) * t;
            onTouchMoveCb!({ touches: [{ clientX: x, clientY: zone.spineY }] });
            flushFrame(34);
          }
        }
        onTouchEndCb!({ touches: [] });
        for (let settle = 0; settle < 35; settle++) {
          flushFrame(34);
        }
      };

      performClimaxStroke();
      expect(toasts).toContain('顺毛好感 1/3 · 再撸升 1 颗心');
      expect(drawnTexts).toContain('顺毛攒心 1/3 · 喂小鱼干升满心解锁印章');

      performClimaxStroke();
      expect(toasts).toContain('顺毛好感 2/3 · 再撸升 1 颗心');
      expect(drawnTexts).toContain('顺毛攒心 2/3 · 喂小鱼干升满心解锁印章');

      performClimaxStroke();
      expect(toasts).toContain('「大橘」顺毛超舒服！亲密爱心 +1');
      expect(drawnTexts).toContain('顺毛逗猫解压 · 喂小鱼干升满心解锁印章');

      await new Promise((r) => setTimeout(r, 0));
      const checkSession = new GameSessionController({
        storage: new WxStorageAdapter(wxApi),
        policy: WECHAT_GAME_PLATFORM_POLICY,
      });
      await checkSession.init();
      const heart = checkSession.getCatHeartStatus('orange_tabby');
      expect(heart.strokeBondEarned).toBe(true);
      expect(heart.current).toBe(1);
      handle.stop();

      const guestStore = new Map<string, string>();
      const guestWx = createMockWxApi({
        createCanvas: makeStubCanvas,
        getLaunchOptionsSync: () => ({ query: { cat: 'siamese_cat' } }),
        getStorage: ({ key, success, fail }) => {
          if (guestStore.has(key)) success?.({ data: guestStore.get(key) });
          else fail?.({ errMsg: 'getStorage:fail data not found' });
        },
        setStorage: ({ key, data, success }) => {
          guestStore.set(key, data);
          success?.();
        },
        onTouchStart: (cb) => {
          onTouchStartCb = cb;
        },
        onTouchMove: (cb) => {
          onTouchMoveCb = cb;
        },
        onTouchEnd: (cb) => {
          onTouchEndCb = cb;
        },
      });
      const guestHandle = await bootstrapWechatGame(guestWx);
      flushFrame(16);
      expect(drawnTexts).toContain('闯关领养后可顺毛攒心与喂小鱼干');
      performClimaxStroke();
      await new Promise((r) => setTimeout(r, 0));
      const guestCheck = new GameSessionController({
        storage: new WxStorageAdapter(guestWx),
        policy: WECHAT_GAME_PLATFORM_POLICY,
      });
      await guestCheck.init();
      const guestHeart = guestCheck.getCatHeartStatus('siamese_cat');
      expect(guestHeart.strokeCount).toBe(0);
      expect(guestHeart.strokeBondEarned).toBe(false);
      expect(guestHeart.current).toBe(0);
      guestHandle.stop();
    } finally {
      dateSpy.mockRestore();
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });

  it('局内顶栏实时展示小鱼干余额（含抵扣后 ×0），且在 320/375/390 窄屏不越界不重叠', async () => {
    const drawnTexts: Array<{ text: string; x: number; y: number }> = [];
    const strokedRects: Array<{ minX: number; maxX: number; h: number }> = [];
    let currentFontSize = 14;
    let currentAlign: CanvasTextAlign = 'left';
    let tx = 0;
    let ty = 0;
    let sx = 1;
    let sy = 1;
    const stack: Array<{ tx: number; ty: number; sx: number; sy: number }> = [];
    let lastRoundRect: { minX: number; maxX: number; h: number } | null = null;

    const stubCtx = new Proxy(
      {
        save: () => {
          stack.push({ tx, ty, sx, sy });
        },
        restore: () => {
          const prev = stack.pop();
          if (prev) {
            tx = prev.tx;
            ty = prev.ty;
            sx = prev.sx;
            sy = prev.sy;
          }
        },
        translate: (dx: number, dy: number) => {
          tx += dx * sx;
          ty += dy * sy;
        },
        scale: (kx: number, ky: number) => {
          sx *= kx;
          sy *= ky;
        },
        beginPath: () => {
          lastRoundRect = null;
        },
        roundRect: (x: number, _y: number, w: number, h: number) => {
          const x1 = tx + x * sx;
          const x2 = tx + (x + w) * sx;
          lastRoundRect = {
            minX: Math.min(x1, x2),
            maxX: Math.max(x1, x2),
            h: Math.abs(h * sy),
          };
        },
        stroke: () => {
          if (lastRoundRect && lastRoundRect.h >= 24) {
            strokedRects.push(lastRoundRect);
          }
        },
        fillText: (text: string, x: number, y: number) => {
          drawnTexts.push({ text: String(text), x: tx + x * sx, y: ty + y * sy });
        },
        measureText: (text: string) => ({
          width: String(text).length * currentFontSize * 0.68,
        }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      },
      {
        set(_target, prop, value) {
          if (prop === 'font' && typeof value === 'string') {
            const match = /(\d+(?:\.\d+)?)px/.exec(value);
            if (match) currentFontSize = Number(match[1]);
          } else if (prop === 'textAlign') {
            currentAlign = value as CanvasTextAlign;
          }
          return true;
        },
        get(target, prop) {
          if (prop === 'textAlign') return currentAlign;
          if (prop in target) return target[prop as keyof typeof target];
          return () => {};
        },
      }
    ) as unknown as CanvasRenderingContext2D;

    const session = new GameSessionController({
      storage: new MemoryStorageAdapter(),
      policy: {
        ...WECHAT_GAME_PLATFORM_POLICY,
        reviveGateMode: 'fish_only',
      },
    });
    await session.init();
    expect(session.getFishTreats()).toBe(1);

    const renderTop = (windowWidth: number, windowHeight: number) => {
      drawnTexts.length = 0;
      strokedRects.length = 0;
      const buttons: Array<{ x: number; y: number; w: number; h: number; action: () => void }> = [];
      renderWxTopHud(
        {
          ctx: stubCtx,
          metrics: {
            windowWidth,
            windowHeight,
            pixelRatio: 2,
            topSafePx: 44,
            bottomSafePx: 0,
          },
          hudBarH: 44,
          session,
          loungeOpen: false,
          restartArmed: false,
          restartWarnStreak: false,
          hasRewardedAdUnit: false,
          nowMs: 1000,
          onToggleMute: () => {},
          onOpenHome: () => {},
          onRestartTap: () => {},
          onUndoTap: () => {},
          onHintTap: () => {},
        },
        buttons
      );
      return {
        texts: drawnTexts.map((d) => d.text),
        buttons,
        pills: [...strokedRects],
      };
    };

    expect(renderTop(375, 667).texts).toContain('×1');

    session.loadMainLevel(2);
    session.openCandidateBox(0, 100);
    const freeUndo = await session.usePropWithAllowanceOrCost('undo', 120);
    expect(freeUndo.costKind).toBe('free');
    session.openCandidateBox(0, 140);
    const paidUndo = await session.usePropWithAllowanceOrCost('undo', 160);
    expect(paidUndo.applied).toBe(true);
    expect(paidUndo.costKind).toBe('fish');
    expect(session.getFishTreats()).toBe(0);
    expect(renderTop(375, 667).texts).toContain('×0');

    for (let lv = 1; lv <= 3; lv++) {
      session.loadMainLevel(lv, { preserveStreak: true });
      for (const mv of session.getWinningMoves()) {
        if (mv.type === 'box') session.openCandidateBox(mv.candidateIndex, lv * 300);
        else session.tapCatDirect(mv.catId, lv * 300);
      }
    }
    const cruxLv = MAIN_LEVELS.find((lv) => lv.tier === 'crux')!;
    session.loadMainLevel(cruxLv.levelNumber, { preserveStreak: true });
    expect(session.getFishTreats()).toBeGreaterThanOrEqual(2);
    expect(session.getWinStreak()).toBeGreaterThanOrEqual(3);

    for (const [vw, vh] of [
      [320, 568],
      [375, 667],
      [390, 844],
    ] as const) {
      const snap = renderTop(vw, vh);
      expect(snap.texts).toContain(`×${session.getFishTreats()}`);
      expect(snap.buttons).toHaveLength(3);
      expect(snap.pills.length).toBeGreaterThanOrEqual(2);

      const [homeBtn, restartBtn, soundBtn] = snap.buttons;
      const sortedPills = snap.pills.slice().sort((a, b) => a.minX - b.minX);
      const fishPill = sortedPills[0]!;
      const levelPlaque = sortedPills[sortedPills.length - 1]!;

      expect(homeBtn!.x).toBeGreaterThanOrEqual(0);
      expect(soundBtn!.x + soundBtn!.w).toBeLessThanOrEqual(vw);
      expect(fishPill.minX).toBeGreaterThanOrEqual(homeBtn!.x + homeBtn!.w + 3);
      expect(levelPlaque.minX).toBeGreaterThanOrEqual(fishPill.maxX + 4);
      expect(levelPlaque.maxX).toBeLessThanOrEqual(restartBtn!.x - 4);
    }
  });
});
