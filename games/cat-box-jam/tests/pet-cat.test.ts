import { describe, expect, it, vi } from 'vitest';
import {
  CONTAINER_SKINS,
  LOUNGE_CATS,
  MAIN_LEVELS,
  createGameState,
  evacuateTrayCats,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CAT_CARD_HEIGHT,
  CAT_CARD_WIDTH,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  drawCatContainerBox,
  drawCatExpressReceipt,
  drawCatPolaroidCard,
  PetCatRenderer,
  resolveContainerBreedRemark,
  type BoardCanvasHost,
  type CanvasLike,
} from '@cat-box-jam/render';

function createStubCanvas(): CanvasLike {
  const ctx = new Proxy(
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
  ) as unknown as CanvasRenderingContext2D;

  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
  };
}

function createStubHost(): BoardCanvasHost {
  let nowMs = 1000;
  return {
    getLogicalSize: () => ({ width: 390, height: 420 }),
    getDevicePixelRatio: () => 2,
    clientToCanvasLogical: (x, y) => ({ x, y }),
    createOffscreenCanvas: () => null,
    now: () => {
      nowMs += 16;
      return nowMs;
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    isHidden: () => false,
    onVisibilityChange: () => () => {},
  };
}

describe('独立无纸箱「大福猫横撸」弹簧物理与视觉不变量', () => {
  it('头顶压耳 → 脊背波浪 → 臀部翘高与问号尾 → 连撸满槽液化高潮 → 松手补蹭收敛', () => {
    const onFurBrush = vi.fn();
    const onPurrIntensity = vi.fn();
    const onBlissStep = vi.fn();
    const onClimaxMeow = vi.fn();
    const onNuzzle = vi.fn();

    const renderer = new PetCatRenderer(createStubCanvas(), createStubHost(), {
      onFurBrush,
      onPurrIntensity,
      onBlissStep,
      onClimaxMeow,
      onNuzzle,
    });

    // 1. 待机态：躯干长宽比严格 <= 1.5:1（绝无香肠拉长）
    renderer.renderFrame(1 / 60);
    const idleSnap = renderer.getStateSnapshot();
    expect(idleSnap.bodyAspectRatio).toBeLessThanOrEqual(1.5);
    expect(idleSnap.bliss01).toBe(0);
    expect(idleSnap.climaxActive).toBe(false);

    const zone = renderer.getStrokeZoneLogical();

    // 2. 摸头顶：双耳惬意后压
    renderer.handlePointerDown(zone.headX, zone.spineY);
    for (let i = 0; i < 12; i++) {
      renderer.handlePointerMove(zone.headX + i * 2, zone.spineY);
      renderer.renderFrame(1 / 60);
    }
    const headSnap = renderer.getStateSnapshot();
    expect(headSnap.earPress01).toBeGreaterThan(0.35);

    // 3. 横撸滑过脊背直达臀部：屁股弹性翘高 + 尾巴竖成问号 + 顺毛音效触发
    for (let step = 1; step <= 24; step++) {
      const t = step / 24;
      const x = zone.headX + (zone.rumpX - zone.headX) * t;
      renderer.handlePointerMove(x, zone.spineY);
      renderer.renderFrame(1 / 60);
    }
    const rumpSnap = renderer.getStateSnapshot();
    expect(rumpSnap.rumpLiftPx).toBeGreaterThan(3);
    expect(rumpSnap.tailAlert01).toBeGreaterThan(0.4);
    expect(rumpSnap.bliss01).toBeGreaterThan(0.25);
    expect(onFurBrush).toHaveBeenCalled();

    // 4. 继续左右往返顺毛至 ~2.5s：稳定触发满槽高潮 + 麻薯摊软液化 + 短喵
    for (let pass = 0; pass < 4; pass++) {
      const reverse = pass % 2 === 1;
      for (let step = 0; step <= 18; step++) {
        const t = reverse ? 1 - step / 18 : step / 18;
        const x = zone.headX + (zone.rumpX - zone.headX) * t;
        renderer.handlePointerMove(x, zone.spineY);
        renderer.renderFrame(1 / 30);
      }
    }
    const climaxSnap = renderer.getStateSnapshot();
    expect(climaxSnap.climaxActive).toBe(true);
    expect(climaxSnap.climaxCount).toBe(1);
    expect(climaxSnap.melt01).toBeGreaterThan(0.65);
    expect(onClimaxMeow).toHaveBeenCalledTimes(1);
    expect(onBlissStep).toHaveBeenCalled();
    expect(
      onPurrIntensity.mock.calls.some((call) => Number(call[0]) >= 0.65)
    ).toBe(true);

    // 5. 松手瞬间触发意犹未尽补蹭（含补蹭鼻息回调），并在 0.6s 后平滑收敛归零
    renderer.handlePointerUp();
    expect(renderer.getStateSnapshot().nuzzleActive).toBe(true);
    expect(onNuzzle).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 45; i++) {
      renderer.renderFrame(1 / 60);
    }
    const settledSnap = renderer.getStateSnapshot();
    expect(settledSnap.nuzzleActive).toBe(false);
    expect(settledSnap.earPress01).toBeLessThan(0.1);
    expect(settledSnap.rumpLiftPx).toBeLessThan(1.5);

    // 离开撸猫室（stop）时呼噜声必定归零防泄露
    renderer.stop();
    const lastPurrCall = onPurrIntensity.mock.calls[onPurrIntensity.mock.calls.length - 1];
    expect(lastPurrCall?.[0]).toBe(0);
  });

  it('全部 15 种花色（含招财锦鲤与蜜桃奶酥）渲染、投喂小鱼干高潮与极端 dt / NaN 触控输入下零崩溃', () => {
    const onClimaxMeow = vi.fn();
    const renderer = new PetCatRenderer(createStubCanvas(), createStubHost(), {
      onClimaxMeow,
    });

    expect(LOUNGE_CATS.length).toBe(15);
    for (const cat of LOUNGE_CATS) {
      renderer.setCat(cat.id);
      renderer.renderFrame(1 / 60);
      const snap = renderer.getStateSnapshot();
      expect(snap.catId).toBe(cat.id);
      expect(snap.bodyAspectRatio).toBeLessThanOrEqual(1.5);
    }

    // 切到限定「招财锦鲤」投喂小鱼干：瞬间满槽幸福麻薯态并触发短喵回调
    renderer.setCat('lucky_koi');
    renderer.feedFishTreat();
    const treatSnap = renderer.getStateSnapshot();
    expect(treatSnap.catId).toBe('lucky_koi');
    expect(treatSnap.bliss01).toBe(1);
    expect(treatSnap.climaxActive).toBe(true);
    expect(onClimaxMeow).toHaveBeenCalledTimes(1);

    // 注入非法坐标与超大/零/负 dt
    renderer.handlePointerDown(Number.NaN, Number.POSITIVE_INFINITY);
    renderer.handlePointerMove(Number.NaN, -10000);
    renderer.renderFrame(0);
    renderer.renderFrame(-0.5);
    renderer.renderFrame(10);
    renderer.handlePointerUp();

    const snap = renderer.getStateSnapshot();
    expect(Number.isFinite(snap.bliss01)).toBe(true);
    expect(Number.isFinite(snap.melt01)).toBe(true);
    expect(Number.isFinite(snap.earPress01)).toBe(true);
    expect(Number.isFinite(snap.rumpLiftPx)).toBe(true);
    expect(Number.isFinite(snap.tailAlert01)).toBe(true);
    expect(Number.isFinite(snap.bodyAspectRatio)).toBe(true);
  });

  it('注入厚涂毛绒分层位图后自动切换 28 条带弹簧形变模式并覆盖全 14 只花色', () => {
    const drawImageSpy = vi.fn();
    const ctx = new Proxy(
      {
        drawImage: drawImageSpy,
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
    ) as unknown as CanvasRenderingContext2D;

    const canvas: CanvasLike = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    };

    const host: BoardCanvasHost = {
      ...createStubHost(),
      createOffscreenCanvas: (w, h) => ({
        width: w,
        height: h,
        getContext: () => ctx,
      }),
    };

    const fakeImg = (w: number, h: number): CanvasImageSource =>
      ({ naturalWidth: w, naturalHeight: h, width: w, height: h, complete: true }) as unknown as CanvasImageSource;

    const renderer = new PetCatRenderer(canvas, host);
    expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(false);

    renderer.setAssets({
      bg: fakeImg(640, 853),
      hand: fakeImg(460, 482),
      cats: {
        orange_tabby: fakeImg(600, 600),
        cow_cat: fakeImg(600, 600),
        void_cat: fakeImg(600, 600),
        calico_cat: fakeImg(600, 600),
        siamese_cat: fakeImg(600, 600),
        ragdoll_cat: fakeImg(600, 600),
        lucky_koi: fakeImg(600, 600),
      },
    });

    const zone = renderer.getStrokeZoneLogical();
    renderer.handlePointerDown(zone.headX, zone.spineY);
    renderer.handlePointerMove(zone.rumpX, zone.spineY);
    renderer.renderFrame(1 / 60);

    expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(true);
    // 至少包含背景(1) + 28 条带猫咪网格(28) + 针织手掌(1) = 30 次 drawImage
    expect(drawImageSpy.mock.calls.length).toBeGreaterThanOrEqual(30);

    // 遍历全部 14 只花色（7 只直绘原生厚涂位图 + 7 只离屏色阶映射花色），全部命中厚涂模式且零异常
    for (const cat of LOUNGE_CATS) {
      renderer.setCat(cat.id);
      renderer.renderFrame(1 / 60);
      expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(true);
    }
  });

  it('15 只猫咪平滑覆盖全 6 章 60 关与 7 日签限定，且 3:4 拍立得/面单兼容印章、全 7 种容器与太阳码注入', () => {
    expect(LOUNGE_CATS.map((c) => c.unlockCompletedLevels)).toEqual([
      0, 0, 0, 1, 3, 6, 10, 15, 20, 25, 30, 38, 48, 60, 0,
    ]);

    const canvas = createStubCanvas();
    canvas.width = CAT_CARD_WIDTH;
    canvas.height = CAT_CARD_HEIGHT;
    const ctx = canvas.getContext('2d')!;
    const fakeCode = {
      naturalWidth: 256,
      naturalHeight: 256,
      width: 256,
      height: 256,
      complete: true,
    } as unknown as CanvasImageSource;

    for (const platform of ['web', 'xhs', 'wechat-game'] as const) {
      drawCatPolaroidCard(ctx, {
        catId: 'lucky_koi',
        stationRankTitle: '金牌装猫官',
        completedMainCount: 18,
        stationCode: 'MJ-H2P5-GL',
        dateText: '2026-11-30',
        platform,
        miniProgramCodeImage: platform === 'wechat-game' ? fakeCode : null,
      });
    }

    // 全部 7 种容器皮肤绘制与面单渲染（验证 featuredCatId/stampCatId 不再遮蔽 resolveContainerBreedRemark）
    expect(CONTAINER_SKINS.length).toBe(7);
    const drawnTextsBySkin: Record<string, string[]> = {};
    const lv1 = MAIN_LEVELS[0]!;
    for (const skin of CONTAINER_SKINS) {
      drawCatContainerBox(ctx, {
        x: 20,
        y: 20,
        w: 120,
        h: 96,
        skin: skin.id,
        color: 'orange',
        filled: 2,
        capacity: 3,
        isActive: true,
        sealProgress01: 0,
        timeSec: 1.2,
      });

      const texts: string[] = [];
      const receiptCtx = new Proxy(
        {
          fillText: (text: string) => {
            texts.push(String(text));
          },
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
      ) as unknown as CanvasRenderingContext2D;

      drawCatExpressReceipt(receiptCtx, {
        level: lv1,
        moveCount: 12,
        attemptCount: 1,
        revivesUsed: 0,
        containerSkin: skin.id,
        completedDateText: '2026-12-02',
        featuredCatId: 'peach_mochi',
        stampCatId: 'peach_mochi',
        stampMaxedHeart: true,
        platform: 'wechat-game',
        miniProgramCodeImage: fakeCode,
        winStreak: 5,
      });
      drawnTextsBySkin[skin.id] = texts;
      expect(resolveContainerBreedRemark(skin.id, 'orange', 1).length).toBeGreaterThan(4);
    }

    // 验证即使同时传入 featuredCatId，不同容器皮肤的面单备注依然命中对应皮肤的专属梗而不是被固定文案短路
    expect(drawnTextsBySkin.felt_nest).not.toEqual(drawnTextsBySkin.lucky_pouch);
    expect(
      drawnTextsBySkin.air_fryer?.some((t) => t.includes('180度') || t.includes('焦糖') || t.includes('内胆'))
    ).toBe(true);
    expect(RECEIPT_WIDTH).toBe(720);
    expect(RECEIPT_HEIGHT).toBe(960);
  });

  it('BoardRenderer 小屏像素预算（320x568 & 375x667 承载 8x9 盘面）与暂存位命中检测', () => {
    const lv60 = MAIN_LEVELS[MAIN_LEVELS.length - 1]!;
    expect(lv60.cols).toBe(8);
    expect(lv60.rows).toBe(9);

    const checkViewport = (width: number, height: number, minCell: number) => {
      const host: BoardCanvasHost = {
        ...createStubHost(),
        getLogicalSize: () => ({ width, height }),
      };
      const renderer = new BoardRenderer(createStubCanvas(), host);
      const state = createGameState(lv60);
      renderer.setState(state);
      const layout = renderer.getLayout()!;
      expect(layout.cellSize).toBeGreaterThanOrEqual(minCell);
      expect(layout.bufferRects.length).toBe(2);
      // 暂存位为空时命中检测返回 null
      const r0 = layout.bufferRects[0]!;
      expect(renderer.hitTestBufferSlot(r0.x + r0.w * 0.5, r0.y + r0.h * 0.5)).toBeNull();
      // 模拟移出 2 猫到暂存位后可精准命中
      const stateWithSlots = {
        ...state,
        slots: [
          { id: 'c1', color: 'orange' as const, length: 2 as const },
          { id: 'c2', color: 'void' as const, length: 2 as const },
        ],
      };
      const ev = evacuateTrayCats(stateWithSlots, 2);
      expect(ev.changed).toBe(true);
      expect(ev.state.bufferSlots.length).toBe(2);
      renderer.setState(ev.state);
      expect(renderer.hitTestBufferSlot(r0.x + r0.w * 0.5, r0.y + r0.h * 0.5)).toBe(0);
      const r1 = layout.bufferRects[1]!;
      expect(renderer.hitTestBufferSlot(r1.x + r1.w * 0.5, r1.y + r1.h * 0.5)).toBe(1);
      renderer.triggerVictoryCelebration(25);
      renderer.renderFrame(host.now());
      renderer.stopLoop();
    };

    checkViewport(375, 667, 34);
    checkViewport(320, 568, 28);
  });
});
